import { insert } from "@orama/orama";
import {
    type OramaArtifact,
    oramaArtifactName,
    oramaArtifactVersion,
} from "../utils/orama-artifact";
import { createSearchIndex, searchDocuments, searchVector } from "../utils/orama-search";
import { sitePath } from "../utils/site-path";

export type OramaFetch = (url: string) => Promise<Response>;

export async function loadOramaIndex(base: string, request: OramaFetch = fetch) {
    const response = await request(sitePath(`orama/${oramaArtifactName}.bin`, base));
    if (!(response.ok && response.body)) throw new Error(`Orama index HTTP ${response.status}`);
    const inflated = response.body.pipeThrough(new DecompressionStream("gzip"));
    const artifact: Partial<OramaArtifact> | null = await new Response(inflated).json();
    if (
        artifact?.version !== oramaArtifactVersion ||
        typeof artifact.cjk !== "boolean" ||
        !Array.isArray(artifact.documents)
    )
        throw new Error("Incomplete or incompatible Orama corpus");
    const { documents, cjk } = artifact;
    const database = createSearchIndex(cjk);
    for (const document of documents) {
        insert(database, {
            ...document,
            id: document.url,
            embedding: searchVector(
                `${document.title} ${document.description} ${document.keywords} ${document.content}`,
                cjk,
            ),
        });
    }
    return { cjk, count: documents.length, database };
}

export type OramaHit = Awaited<ReturnType<typeof searchDocuments>>[number];

export function createOramaEngine(base: string, request?: OramaFetch) {
    let pending: ReturnType<typeof loadOramaIndex> | undefined;
    function index() {
        pending ??= loadOramaIndex(base, request).catch((error: unknown) => {
            pending = undefined;
            throw error;
        });
        return pending;
    }
    return {
        async ready() {
            await index();
        },
        async search(query: string, language: string, post?: string): Promise<OramaHit[]> {
            const { cjk, count, database } = await index();
            return searchDocuments(database, query, {
                cjk,
                language,
                limit: count,
                ...(post ? { post } : {}),
            });
        },
    };
}
