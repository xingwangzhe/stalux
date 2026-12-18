import { describe, expect, it, vi } from "vitest";
import {
    type ConfigMap,
    getSite,
    renderIndexMd,
    renderLlmsFullTxt,
    renderLlmsTxt,
} from "../src/utils/ai-discovery";
import { reconstructMarkdown } from "../src/utils/post-markdown";

vi.mock("astro:content", () => ({ getCollection: async () => [] }));
vi.mock("../src/utils/content-index", () => ({
    getPostContentIndex: async () => ({
        posts: [
            {
                data: {
                    title: "Post",
                    abbrlink: "a",
                    date: "2026-02-01 10:00:00",
                    updated: "2026-03-01 10:00:00",
                    desc: "Abstract",
                    cc: "CC-BY-4.0",
                },
                body: "Original body",
            },
        ],
    }),
}));
const site = "https://blog.test";
const config: ConfigMap = new Map<string, Record<string, unknown>>([
    ["site", { title: "Example", description: "Text", lang: "zh-CN" }],
    ["author", { name: "Sam" }],
]);
describe("AI discovery", () => {
    it("starts with a heading and summary, and advertises only enabled resources", async () => {
        const text = await renderLlmsTxt(config, site);
        expect(text.startsWith("# Example\n\n> Text\n")).toBe(true);
        expect(text).toContain("## Optional");
        expect(text).toContain("[Post](https://blog.test/posts/a/)");
        expect(text).not.toContain(".md");
        const full = await renderLlmsFullTxt(config, site);
        expect(full).not.toContain(".md");
        expect(full).toContain(
            "URL: https://blog.test/posts/a/\nAuthor: Sam\nPublished: 2026-02-01 10:00:00\nUpdated: 2026-03-01 10:00:00\nSummary: Abstract\nLicense: CC-BY-4.0\n\nOriginal body",
        );
    });
    it("supports independent discovery and Markdown switches", async () => {
        const enabled = new Map(config).set("promote", { export_md: true });
        expect(await renderLlmsTxt(enabled, site)).toContain(
            "[Post](https://blog.test/posts/a.md)",
        );
        enabled.set("ai-discovery", { conformance: "disabled" });
        const index = await renderIndexMd(enabled, site, (k) => k);
        expect(index).not.toContain("llms.txt");
        expect(index).not.toContain("llms-full.txt");
        expect(index).toContain("posts/a.md");
    });
    it("preserves a machine-readable source URL", () => {
        const output = reconstructMarkdown(
            { title: "A", date: "2026-02-01 10:00:00", desc: "A", abbrlink: "a" },
            "body",
            site + "/posts/a/",
        );
        expect(Bun.YAML.parse(output.split("---")[1] ?? "")).toMatchObject({
            canonical: site + "/posts/a/",
        });
    });
});

it("uses the HTML canonical origin when the deployment host differs", () => {
    expect(getSite(new Map([["site", { canonical: "https://original.test/", url: site }]]))).toBe(
        "https://original.test",
    );
});
