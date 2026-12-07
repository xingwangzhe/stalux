import { afterEach, expect, it, vi } from "vitest";
import { createOramaIndex, createOramaSnapshot } from "../src/internal/orama-search-index";
import { chooseOramaMode, createOramaSearch } from "../src/scripts/orama-client";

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

it("selects exactly one asset based on device and connection hints", () => {
    expect(chooseOramaMode(true, { effectiveType: "4g" })).toBe("corpus");
    expect(chooseOramaMode(false, { saveData: true })).toBe("corpus");
    expect(chooseOramaMode(false, { effectiveType: "3g" })).toBe("corpus");
    expect(chooseOramaMode(false)).toBe("snapshot");
    expect(chooseOramaMode(false, { effectiveType: "4g" })).toBe("snapshot");
});

it("loads the prebuilt artifact for the fast path and preserves the same hits", async () => {
    const documents = [
        {
            url: "/posts/fast/",
            post: "fast",
            language: "zh-cn",
            title: "快照",
            description: "",
            keywords: "",
            content: "全文搜索验证",
            published: 1,
        },
    ];
    const fetcher = vi.fn(
        async (_url: string) => new Response(createOramaSnapshot(documents, true)),
    );
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    vi.stubGlobal("navigator", { connection: { effectiveType: "4g", downlink: 12 } });
    const desktop = createOramaSearch("/", fetcher, () => "zh-cn");
    const [hit] = await desktop.search('"全文搜索"');
    expect(hit?.document).toMatchObject(documents[0]!);
    expect(fetcher.mock.calls).toEqual([["/orama/index.bin"]]);
});
