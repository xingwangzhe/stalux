import { getCollection } from "astro:content";
import type { APIRoute, GetStaticPaths } from "astro";
import { getSiteData } from "../utils/config-utils";
import { toTimestamp } from "../utils/dayjs";
import { createTranslator } from "../utils/i18n";
import { oramaArtifactName, oramaSnapshotName } from "../utils/orama-artifact";
import type { SearchDocument } from "../utils/orama-search";
import { toRoutePath } from "../utils/public-routes";
import { toMachineDateTime } from "../utils/semantic-time";
import { sitePath } from "../utils/site-path";
import { createOramaIndex, createOramaSnapshot, searchablePostBody } from "./orama-search-index";

declare const __STALUX_SEARCH_CJK__: boolean;

export const prerender = true;

async function getIndexContent() {
    const [posts, config, aboutPages, words] = await Promise.all([
        getCollection("posts", ({ data }) => !data.draft),
        getCollection("config"),
        getCollection("about"),
        getCollection("words", ({ data }) => !data.draft),
    ]);
    return { posts, about: aboutPages[0], words, site: getSiteData(config) };
}

export const getStaticPaths = (async () => {
    const paths = [oramaArtifactName, oramaSnapshotName].map((artifact) => ({
        params: { artifact },
    }));
    if (import.meta.env.DEV) return paths;

    const { posts, about, words, site } = await getIndexContent();
    const hash = new Bun.CryptoHasher("sha256");
    hash.update(
        JSON.stringify([
            site.lang,
            site.timezone,
            sitePath(toRoutePath("/posts")),
            __STALUX_SEARCH_CJK__,
        ]),
    );
    // Astro also hashes this route's module graph. This key covers its data inputs.
    for (const collection of [posts, about ? [about] : [], words]) {
        hash.update(JSON.stringify(collection.length));
        for (const { id, digest, rendered, body, data } of collection)
            hash.update(JSON.stringify([id, data, rendered?.html ?? digest ?? body]));
    }
    const contentKey = hash.digest("hex");
    return paths.map(({ params }) => ({ params, cacheKey: `${params.artifact}:${contentKey}` }));
}) satisfies GetStaticPaths;

async function getDocuments() {
    const { posts, about, words, site } = await getIndexContent();
    const { lang, timezone } = site;
    const locale = lang || "zh-CN";
    const language = locale.toLowerCase();
    const documents: SearchDocument[] = posts.map(({ data, rendered, body }) => {
        const post = String(data.abbrlink);
        return {
            url: sitePath(toRoutePath(`/posts/${post}`)),
            post,
            language,
            title: data.title,
            description: data.desc ?? "",
            keywords: [
                ...(data.tags ?? []),
                ...(data.categories ?? []),
                ...(data.searchKeywords ?? []),
            ].join(" "),
            content: searchablePostBody(rendered?.html, body),
            published: toTimestamp(data.date, timezone),
            publishedDate: toMachineDateTime(data.date, timezone),
            category: data.categories?.[0] ?? "",
            tags: data.tags ?? [],
        };
    });
    const pageDefaults = {
        post: "",
        language,
        keywords: "",
        published: Number.MIN_SAFE_INTEGER,
    };
    if (about) {
        documents.push({
            ...pageDefaults,
            url: sitePath(toRoutePath("/about")),
            title: about.data.title,
            description: about.data.description,
            content: searchablePostBody(about.rendered?.html, about.body),
        });
    }
    if (words.length > 0) {
        const { t } = createTranslator(locale);
        documents.push({
            ...pageDefaults,
            url: sitePath(toRoutePath("/words")),
            title: t("words.title"),
            description: t("words.description"),
            content: words
                .map(({ rendered, body }) => searchablePostBody(rendered?.html, body))
                .join(" "),
        });
    }
    return documents;
}

// Share corpus extraction if the prerender worker serves both artifacts, but never cache dev content.
let prerenderDocuments: ReturnType<typeof getDocuments> | undefined;
function getRouteDocuments() {
    if (import.meta.env.DEV) return getDocuments();
    prerenderDocuments ??= getDocuments();
    return prerenderDocuments;
}

export const GET: APIRoute = async ({ params }) => {
    const documents = await getRouteDocuments();
    const artifact = params.artifact === oramaSnapshotName ? createOramaSnapshot : createOramaIndex;
    return new Response(artifact(documents, __STALUX_SEARCH_CJK__), {
        headers: {
            "Content-Type": "application/octet-stream",
            ...(import.meta.env.DEV ? { "Cache-Control": "no-store" } : {}),
        },
    });
};
