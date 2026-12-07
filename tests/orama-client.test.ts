import { afterEach, expect, it, vi } from "vitest";
import { createOramaIndex } from "../src/internal/orama-search-index";
import { createOramaSearch } from "../src/scripts/orama-client";

afterEach(() => vi.unstubAllGlobals());

it("shares one packaged corpus across modal and WebMCP callers and retries stale responses", async () => {
    const artifact = createOramaIndex(
        [
            {
                url: "/blog/posts/corpus/",
                post: "corpus",
                language: "zh-cn",
                title: "全文测试",
                description: "",
                keywords: "",
                content: "这是一段可准确搜索的原文",
                published: 1,
            },
        ],
        true,
    );
    const fetcher = vi
        .fn(async (_url: string) => new Response(artifact))
        .mockResolvedValueOnce(new Response(JSON.stringify({ version: 0 })));
    vi.stubGlobal("fetch", fetcher);
    vi.stubGlobal("Worker", undefined);
    vi.stubGlobal("document", { documentElement: { lang: "zh-CN" } });
    const modal = createOramaSearch("/blog");
    const tools = createOramaSearch("/blog");
    expect(modal).toBe(tools);
    await expect(modal.ready()).rejects.toThrow();
    const [hits, [post]] = await Promise.all([
        modal.search('"准确搜索"'),
        tools.search("", "corpus"),
    ]);
    expect(hits.map(({ document }) => document.url)).toEqual(["/blog/posts/corpus/"]);
    expect(post?.document.content).toBe("这是一段可准确搜索的原文");
    expect(fetcher.mock.calls).toEqual([
        ["/blog/orama/documents-v1.bin"],
        ["/blog/orama/documents-v1.bin"],
    ]);
});
