import { load } from "@orama/orama";
import {
    type OramaArtifact,
    type OramaLoadMode,
    type OramaSnapshot,
    oramaArtifactName,
    oramaArtifactVersion,
    oramaSnapshotName,
} from "../utils/orama-artifact";
import { createSearchIndex, indexSearchDocuments, searchDocuments } from "../utils/orama-search";
import { searchInput } from "../utils/search-input";
import { sitePath } from "../utils/site-path";

export type OramaFetch = (url: string) => Promise<Response>;

export async function loadOramaIndex(
    base: string,
    request: OramaFetch = fetch,
    mode: OramaLoadMode = "corpus",
) {
    const name = mode === "snapshot" ? oramaSnapshotName : oramaArtifactName;
    const response = await request(sitePath(`orama/${name}.bin`, base));
    if (!(response.ok && response.body)) throw new Error(`Orama index HTTP ${response.status}`);
    const inflated = response.body.pipeThrough(new DecompressionStream("gzip"));
    const json = await new Response(inflated).json();
    if (mode === "snapshot") {
        const artifact: Partial<OramaSnapshot> | null = json;
        if (
            typeof artifact?.cjk !== "boolean" ||
            !artifact.data ||
            !Number.isSafeInteger(artifact.count)
        )
            throw new Error("Incomplete Orama index snapshot");
        const database = createSearchIndex(artifact.cjk);
        load(database, artifact.data);
        return { database, cjk: artifact.cjk, count: artifact.count! };
    }
    const artifact: Partial<OramaArtifact> | null = json;
    if (
        artifact?.version !== oramaArtifactVersion ||
        typeof artifact.cjk !== "boolean" ||
        !Array.isArray(artifact.documents)
    )
        throw new Error("Incomplete or incompatible Orama corpus");
    const { documents, cjk } = artifact;
    return { cjk, count: documents.length, database: indexSearchDocuments(documents, cjk) };
}

export type OramaHit = Awaited<ReturnType<typeof searchDocuments>>[number];

function excerpt(content: string, description: string, terms: string[]): string {
    const normalized = content.toLowerCase();
    let position = Number.POSITIVE_INFINITY;
    for (const term of terms) {
        const match = normalized.indexOf(term);
        if (match >= 0 && match < position) position = match;
    }
    if (!Number.isFinite(position)) return description || content.slice(0, 200);
    const start = Math.max(0, position - 45);
    const end = Math.min(content.length, start + 200);
    return `${start ? "…" : ""}${content.slice(start, end)}${end < content.length ? "…" : ""}`;
}

export function mapOramaPreview(hits: OramaHit[], query: string) {
    const { terms } = searchInput(query);
    return hits.map(({ id, score, document }) => {
        const { url, title, publishedDate, category, tags, content, description } = document;
        return {
            id,
            score,
            document: {
                url,
                title,
                publishedDate,
                category,
                tags,
                excerpt: excerpt(content, description, terms),
            },
        };
    });
}

export type OramaPreviewHit = ReturnType<typeof mapOramaPreview>[number];

export function createOramaEngine(base: string, request?: OramaFetch, mode?: OramaLoadMode) {
    let pending: ReturnType<typeof loadOramaIndex> | undefined;
    function index() {
        pending ??= loadOramaIndex(base, request, mode).catch((error: unknown) => {
            pending = undefined;
            throw error;
        });
        return pending;
    }
    async function search(query: string, language: string, post?: string): Promise<OramaHit[]> {
        const { cjk, count, database } = await index();
        return searchDocuments(database, query, {
            cjk,
            language,
            limit: count,
            ...(post ? { post } : {}),
        });
    }
    return {
        async ready() {
            await index();
        },
        search,
        async searchPreview(query: string, language: string): Promise<OramaPreviewHit[]> {
            return mapOramaPreview(await search(query, language), query);
        },
    };
}
