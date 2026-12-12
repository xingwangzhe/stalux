import { describe, expect, it, vi } from "vitest";

const installed = vi.hoisted(() => ({ version: "7.4.0" }));
vi.mock("astro/package.json", () => ({ default: installed }));

import { markdownPropagationPlugin } from "../src/internal/markdown-propagation";

describe("Markdown propagation compatibility gate", () => {
    it.each([
        ["7.4.0", "build", true],
        ["7.4.0", "serve", false],
        ["7.3.8", "build", false],
        ["7.4.1", "build", false],
        ["7.4.13", "build", true],
        ["7.4.13", "serve", false],
        ["7.4.14", "build", true],
        ["7.4.14", "serve", false],
        ["7.4.15", "build", false],
        ["7.5.0", "build", true],
        ["7.5.0", "serve", false],
        ["7.5.1", "build", true],
        ["7.5.1", "serve", false],
        ["7.5.2", "build", false],
        ["8.0.0", "build", false],
    ] as const)(
        "selects the fast path for verified Astro builds: %s %s",
        (version, command, enabled) => {
            installed.version = version;
            const { apply } = markdownPropagationPlugin();
            if (typeof apply !== "function") throw new Error("Missing compatibility gate");
            expect(apply({}, { command, mode: "production" })).toBe(enabled);
        },
    );
});

describe("Markdown propagation load filter", () => {
    it.each([
        ["/posts/post.md?astroPropagatedAssets", true],
        ["/posts/post.markdown?astroPropagatedAssets", true],
        ["/posts/post.md?astroMarkdownContentEntry", false],
        ["/posts/post.md", false],
        ["/src/pages/about.md", false],
        ["/posts/post.md?raw", false],
        ["/posts/post.mdx?astroPropagatedAssets", false],
        ["/posts/post.md?astroPropagatedAssets&extra", false],
    ] as const)("matches only Markdown propagation wrappers: %s", (id, matches) => {
        const { load } = markdownPropagationPlugin();
        const filter = typeof load === "object" ? load.filter?.id : undefined;
        if (!(filter instanceof RegExp)) throw new Error("Missing Markdown load ID filter");
        expect(filter.test(id)).toBe(matches);
    });
});
