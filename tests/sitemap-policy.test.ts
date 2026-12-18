import { expect, it } from "vitest";
import { hasNoindex, isSitemapPage, sitemapPath } from "../src/internal/sitemap-policy";

it("reads robots metadata independently of attribute order, ignoring examples", () => {
    expect(hasNoindex('<head><meta content="follow, NOINDEX" name="robots"></head>')).toBe(true);
    expect(hasNoindex('<head><meta name="robots" content="none"></head>')).toBe(true);
    expect(
        hasNoindex(
            '<head><meta name="robots" content="index,follow"></head><body><meta name="robots" content="noindex">',
        ),
    ).toBe(false);
    expect(hasNoindex('<head><meta name="description" content="noindex"></head>')).toBe(false);
});

it("filters noindex output across file formats, Unicode and slash variants", () => {
    const excluded = new Set(
        ["index.html", "tags/测试/index.html", "tags/AI.html"].map(sitemapPath),
    );
    const include = (path: string) =>
        isSitemapPage(new URL(path, "https://example.org").href, excluded);
    expect(include("/")).toBe(false);
    expect(include("/tags/测试/")).toBe(false);
    expect(include("/tags/AI")).toBe(false);
    expect(isSitemapPage("https://example.org/blog/tags/AI/", excluded, "/blog/")).toBe(false);
    expect(include("/posts/news.md")).toBe(false);
    expect(include("/posts/news/")).toBe(true);
    expect(include("/tags/node.js/")).toBe(true);
});
