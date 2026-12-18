import { describe, expect, it } from "vitest";

import { authorSchema, siteSchema } from "../src/schemas/config";
import {
    buildSeoDocument,
    type SeoDocumentInput,
    serializeSeoSchema,
} from "../src/utils/seo-document";

const site = siteSchema.parse({
    id: "site",
    title: "Stalux",
    seoTitle: "Stalux SEO Title",
    url: "https://example.com/",
    description: "A tested site",
    lang: "zh-CN",
    favicon: "/favicon.ico",
});
const author = authorSchema.parse({
    id: "author",
    name: "Tester",
    avatar: "/avatar.png",
    bio: "Writes tests",
    jobTitle: "Engineer",
});

function input(overrides: Partial<SeoDocumentInput> = {}): SeoDocumentInput {
    return {
        site,
        author,
        mediaLinks: ["https://github.com/example", "mailto:test@example.com"],
        page: { title: "Page", description: "Page description" },
        pathname: "/",
        exportMarkdown: true,
        version: "9.8.7",
        ...overrides,
    };
}

describe("SEO document", () => {
    it.each(["/tags", "/tags/AI/", "/categories/", "/categories/技术"])(
        "keeps %s crawlable but out of search results",
        (pathname) => {
            const document = buildSeoDocument(input({ pathname }));
            expect(document.noindex).toBe(true);
            expect(document.nofollow).toBe(false);
        },
    );

    it("builds home metadata from validated config", () => {
        const document = buildSeoDocument(input());
        expect(document.title).toBe("Stalux SEO Title");
        expect(document.canonical).toBe("https://example.com/");
        expect(document.noindex).toBe(false);
        expect(document.nofollow).toBe(false);
        expect(document.meta).toContainEqual({ name: "generator", content: "Stalux" });
        expect(document.meta).toContainEqual({ name: "stalux-version", content: "9.8.7" });
        expect(document.links).toContainEqual({
            rel: "alternate",
            type: "text/markdown",
            title: "Markdown source",
            href: "/index.md",
        });
        expect(document.schema["@context"]).toBe("https://schema.org");
    });

    it("uses real taxonomy index Markdown routes", () => {
        const tags = buildSeoDocument(input({ pathname: "/tags/" }));
        const categories = buildSeoDocument(input({ pathname: "/categories/" }));
        expect(tags.links).toContainEqual(expect.objectContaining({ href: "/tags/index.md" }));
        expect(categories.links).toContainEqual(
            expect.objectContaining({ href: "/categories/index.md" }),
        );
    });

    it("builds article Open Graph and BlogPosting data", () => {
        const document = buildSeoDocument(
            input({
                pathname: "/posts/test/",
                page: {
                    title: "Article | Stalux",
                    description: "Article description",
                    cover: "/cover.webp",
                    isArticle: true,
                    date: "2026-01-01T00:00:00+08:00",
                    updated: "2026-01-02T00:00:00+08:00",
                    tags: ["Astro", "SEO"],
                    categories: ["Engineering"],
                    author: "Tester",
                },
            }),
        );
        expect(document.openGraph).toMatchObject({
            title: "Article",
            type: "article",
            images: [expect.objectContaining({ url: "https://example.com/avatar.png" })],
        });
        expect(document.twitter).toMatchObject({
            card: "summary",
            image: "https://example.com/avatar.png",
        });
        const graph = document.schema["@graph"] as Array<Record<string, unknown>>;
        expect(graph).toContainEqual(
            expect.objectContaining({
                "@type": "BlogPosting",
                image: "https://example.com/cover.webp",
                dateModified: "2026-01-02T00:00:00+08:00",
                keywords: "Astro, SEO",
            }),
        );
    });

    it("forces 404 pages to noindex and nofollow", () => {
        const document = buildSeoDocument(input({ pathname: "/404/" }));
        expect(document.noindex).toBe(true);
        expect(document.nofollow).toBe(true);
        expect(document.meta.some((item) => item.name === "googlebot")).toBe(false);
        expect(document.links.some((item) => item.type === "text/markdown")).toBe(false);
    });

    it("honors canonical domains and protocol-relative images", () => {
        const canonicalSite = siteSchema.parse({
            ...site,
            canonical: "https://canonical.example/",
        });
        const document = buildSeoDocument(
            input({
                site: canonicalSite,
                pathname: "/about/",
                page: {
                    title: "About",
                    description: "About page",
                    socialImage: { url: "//cdn.example/a.webp" },
                },
            }),
        );
        expect(document.canonical).toBe("https://canonical.example/about/");
        expect(document.openGraph.images?.[0]?.url).toBe("https://cdn.example/a.webp");
        expect(document.twitter).toMatchObject({
            card: "summary_large_image",
            image: "https://cdn.example/a.webp",
        });
        const graph = document.schema["@graph"] as Array<Record<string, unknown>>;
        expect(graph).toContainEqual(expect.objectContaining({ "@type": "AboutPage" }));
    });

    it("normalizes query, hash, trailing slash, and Unicode canonical input", () => {
        const document = buildSeoDocument(
            input({ pathname: "/tags/%E6%B5%8B%E8%AF%95/?from=nav#top" }),
        );
        expect(document.canonical).toBe("https://example.com/tags/%E6%B5%8B%E8%AF%95/");
        expect(document.schema["@graph"]).toEqual(
            expect.arrayContaining([expect.objectContaining({ "@type": "CollectionPage" })]),
        );
    });

    it("uses site and page robots flags without inventing googlebot directives", () => {
        const restrictedSite = siteSchema.parse({
            ...site,
            noindex: true,
            nofollow: true,
            twitterSite: "@stalux",
        });
        const document = buildSeoDocument(
            input({ site: restrictedSite, page: { ...input().page, noindex: true } }),
        );
        expect(document.noindex).toBe(true);
        expect(document.nofollow).toBe(true);
        expect(document.twitter.site).toBe("@stalux");
        expect(document.meta.some((item) => item.name === "googlebot")).toBe(false);
    });

    it("omits optional article fields instead of serializing empty values", () => {
        const document = buildSeoDocument(
            input({
                pathname: "/posts/minimal/",
                page: {
                    title: "Minimal",
                    description: "No invented dates or taxonomy",
                    isArticle: true,
                },
            }),
        );
        expect(document.openGraph.article).toEqual({});
        const graph = document.schema["@graph"] as Array<Record<string, unknown>>;
        const article = graph.find((entity) => entity["@type"] === "BlogPosting");
        expect(article).not.toHaveProperty("datePublished");
        expect(article).not.toHaveProperty("dateModified");
        expect(article).not.toHaveProperty("keywords");
        expect(article).not.toHaveProperty("articleSection");
    });

    it("uses publication date as the modified-date fallback", () => {
        const document = buildSeoDocument(
            input({
                pathname: "/posts/dated/",
                page: {
                    title: "Dated",
                    description: "Published but not updated",
                    isArticle: true,
                    date: "2026-02-03T04:05:06.000Z",
                    categories: ["Astro"],
                },
            }),
        );
        const graph = document.schema["@graph"] as Array<Record<string, unknown>>;
        expect(graph).toContainEqual(
            expect.objectContaining({
                "@type": "BlogPosting",
                datePublished: "2026-02-03T04:05:06.000Z",
                dateModified: "2026-02-03T04:05:06.000Z",
            }),
        );
        const breadcrumb = graph.find((entity) => entity["@type"] === "BreadcrumbList");
        expect(breadcrumb?.itemListElement).toHaveLength(3);
    });

    it("does not emit Markdown alternates when exporting is disabled", () => {
        const document = buildSeoDocument(input({ exportMarkdown: false, pathname: "/about/" }));
        expect(document.links.some((item) => item.type === "text/markdown")).toBe(false);
        expect(document.schema["@graph"]).toEqual(
            expect.arrayContaining([expect.objectContaining({ "@type": "AboutPage" })]),
        );
    });

    it("emits page routes with one trailing slash and preserves the root slash", () => {
        const document = buildSeoDocument(
            input({
                pathname: "/posts/example/",
                page: {
                    title: "Example",
                    description: "Example article",
                    isArticle: true,
                    date: "2026-02-03T04:05:06.000Z",
                    categories: ["Astro"],
                },
            }),
        );
        const urls: string[] = [];
        const collect = (value: unknown): void => {
            if (typeof value === "string") {
                if (/^https?:\/\//u.test(value)) urls.push(value);
                return;
            }
            if (Array.isArray(value)) {
                for (const item of value) collect(item);
                return;
            }
            if (value && typeof value === "object") {
                for (const item of Object.values(value)) collect(item);
            }
        };
        collect(document.schema);
        expect(urls.length).toBeGreaterThan(3);
        // The site root stays bare; every other page route ends with one slash.
        expect(urls).toContain("https://example.com/");
        expect(urls).toContain("https://example.com/about/");
        expect(urls).toContain("https://example.com/categories/Astro/");
    });

    it("uses the avatar and a compact Twitter card when no cover exists", () => {
        const document = buildSeoDocument(input({ pathname: "/archives/" }));
        expect(document.openGraph.images?.[0]?.url).toBe("https://example.com/avatar.png");
        expect(document.twitter.card).toBe("summary");
        expect(document.schema["@graph"]).toEqual(
            expect.arrayContaining([expect.objectContaining({ "@type": "CollectionPage" })]),
        );
    });
});

it("keeps HTML comment and script tokens out of inline JSON-LD", () => {
    const schema = { headline: "<!--<script></script><img> & 测试" };
    const json = serializeSeoSchema(schema);
    expect(json).not.toContain("<");
    expect(JSON.parse(json)).toEqual(schema);
});

it("connects article, canonical page, breadcrumbs and author profile", () => {
    const doc = buildSeoDocument(
        input({
            pathname: "/posts/example/",
            page: { ...input().page, author: author.name, isArticle: true },
        }),
    );
    expect(doc.openGraph.article?.authors).toEqual(["https://example.com/about/"]);
    expect(doc.schema["@graph"]).toContainEqual(
        expect.objectContaining({
            "@type": "WebPage",
            "@id": doc.canonical,
            mainEntity: { "@id": doc.canonical + "#article" },
            breadcrumb: { "@id": doc.canonical + "#breadcrumb" },
        }),
    );
});

it("does not attribute guest posts to the site owner's profile", () => {
    const doc = buildSeoDocument(
        input({
            pathname: "/posts/guest/",
            page: { ...input().page, author: "Guest", isArticle: true },
        }),
    );
    expect(doc.openGraph.article?.authors).toBeUndefined();
    expect(doc.schema["@graph"]).toContainEqual(
        expect.objectContaining({
            "@type": "BlogPosting",
            author: { "@type": "Person", name: "Guest" },
        }),
    );
});
