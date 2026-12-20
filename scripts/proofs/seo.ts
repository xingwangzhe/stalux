import { deepStrictEqual, strictEqual } from "node:assert/strict";
import { $ } from "bun";
import { authorSchema, siteSchema } from "../../src/schemas/config.ts";
import { getRouteKind, type RouteKind } from "../../src/utils/public-routes.ts";

// Load through Bun's project alias resolution. The Astro module's extensionless
// imports are not NodeNext modules; only consume its observable data here.
interface SeoDocument {
    noindex: boolean;
    nofollow: boolean;
    canonical: string;
    title: string;
    meta: { name?: string }[];
    links: { type?: string; href: string }[];
    openGraph: { url: string; type: string };
    twitter: { card: string };
    schema: Record<string, unknown>;
}
const {
    buildSeoDocument,
    serializeSeoSchema,
}: {
    buildSeoDocument(input: Record<string, unknown>): SeoDocument;
    serializeSeoSchema(schema: SeoDocument["schema"]): string;
} = await import(new URL("../../src/utils/seo-document.ts", import.meta.url).href);

// Independent policy table. One public path per kind; Bun runs without the
// trailing-slash define first, then with it enabled. Excludes arbitrary slugs,
// dates, URL parsers, HTML rendering and crawler behavior.
const routes = {
    home: ["/", "/index.md", "open"],
    archive: ["/archives", "/archives.md", "open"],
    links: ["/links", "/links.md", "open"],
    words: ["/words", "/words.md", "open"],
    about: ["/about", "/about.md", "open"],
    "tags-index": ["/tags", "/tags/index.md", "hidden"],
    "tags-detail": ["/tags/node.js", "/tags/node.js.md", "hidden"],
    "categories-index": ["/categories", "/categories/index.md", "hidden"],
    "categories-detail": ["/categories/dev", "/categories/dev.md", "hidden"],
    article: ["/posts/a", "/posts/a.md", "open"],
    "not-found": ["/404", null, "blocked"],
    other: ["/custom", null, "open"],
} satisfies Record<RouteKind, [string, string | null, "open" | "hidden" | "blocked"]>;

const site = siteSchema.parse({
    id: "site",
    title: "Site",
    seoTitle: "Home",
    description: "Example",
    url: "https://example.org/",
    favicon: "/favicon.ico",
    lang: "zh-CN",
});
const author = authorSchema.parse({
    id: "author",
    name: "Author",
    avatar: "/avatar.png",
    bio: "Bio",
});

function observe(doc: SeoDocument) {
    const serialized = serializeSeoSchema(doc.schema);
    strictEqual(serialized.includes("<"), false);
    deepStrictEqual(JSON.parse(serialized), doc.schema);
    const graph = doc.schema["@graph"];
    if (!Array.isArray(graph)) throw new Error("Missing JSON-LD graph");
    return {
        noindex: doc.noindex,
        nofollow: doc.nofollow,
        googlebot: doc.meta.filter((tag) => tag.name === "googlebot").length,
        markdown: doc.links
            .filter((link) => link.type === "text/markdown")
            .map((link) => link.href),
        canonical: doc.canonical,
        ogUrl: doc.openGraph.url,
        title: doc.title,
        card: doc.twitter.card,
        type: doc.openGraph.type,
        postings: graph.filter((node) => node["@type"] === "BlogPosting").map((node) => node.url),
    };
}

const slash = Bun.argv[2] === "--slash";
let cases = 0;
let detected = 0;
// Six independent binary choices, including article metadata on non-post routes.
for (const [kind, [path, markdown, policy]] of Object.entries(routes)) {
    for (let mask = 0; mask < 64; mask++) {
        const noindex = Boolean(mask & 1);
        const nofollow = Boolean(mask & 2);
        const pageHidden = Boolean(mask & 4);
        const exportMarkdown = Boolean(mask & 8);
        const isArticle = Boolean(mask & 16);
        const image = Boolean(mask & 32);
        const pathname = path + "?from=proof#anchor";
        strictEqual(getRouteKind(pathname), kind);
        const doc = buildSeoDocument({
            site: { ...site, noindex, nofollow },
            author,
            pathname,
            exportMarkdown,
            mediaLinks: [],
            version: "1.0.0",
            page: {
                title: "Page",
                description: "</script><!--",
                noindex: pageHidden,
                isArticle,
                ...(image ? { socialImage: { url: "/preview.png" } } : {}),
            },
        });
        const indexable = policy === "open" && !pageHidden && !noindex;
        const canonical =
            "https://example.org" +
            path +
            (slash && kind !== "home" && kind !== "not-found" ? "/" : "");
        const expected = {
            noindex: !indexable,
            nofollow: policy === "blocked" || nofollow,
            googlebot: Number(indexable),
            markdown: exportMarkdown && markdown ? [markdown] : [],
            canonical,
            ogUrl: canonical,
            title: kind === "home" ? "Home" : "Page",
            card: image ? "summary_large_image" : "summary",
            type: isArticle ? "article" : "website",
            postings: isArticle ? [canonical] : [],
        };
        deepStrictEqual(observe(doc), expected, JSON.stringify({ kind, mask }));
        // Negative control: a generator that silently ignores taxonomy exclusions.
        const mutant = observe({ ...doc, noindex: noindex || pageHidden || kind === "not-found" });
        if (mutant.noindex !== expected.noindex) detected++;
        cases++;
    }
}
strictEqual(cases, 12 * 64);
strictEqual(detected, 4 * 16);
console.log(`SEO: ${cases} finite cases passed; taxonomy mutant rejected in ${detected} cases.`);
if (!slash)
    await $`${process.execPath} --define __STALUX_TRAILING_SLASH__:true ${import.meta.path} --slash`;
