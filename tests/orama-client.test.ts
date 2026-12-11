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
    expect(fetcher).not.toHaveBeenCalled();
    await expect(modal.searchPreview('"准确搜索"')).rejects.toThrow();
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

it("selects exactly one asset based on device and explicit data-saving", () => {
    expect(chooseOramaMode(true, { saveData: false })).toBe("corpus");
    expect(chooseOramaMode(false, { saveData: true })).toBe("corpus");
    expect(chooseOramaMode(false)).toBe("snapshot");
    expect(chooseOramaMode(false, { saveData: false })).toBe("snapshot");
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
    vi.stubGlobal("navigator", { connection: { saveData: false } });
    const desktop = createOramaSearch("/", fetcher, () => "zh-cn");
    const [hit] = await desktop.search('"全文搜索"');
    expect(hit?.document).toMatchObject(documents[0]!);
    expect(fetcher.mock.calls).toEqual([["/orama/index.bin"]]);
});

it("keeps search order and snippets while keeping long bodies in the worker for the modal", async () => {
    const docs = [2, 1].map((published) => ({
        url: `/posts/search-${published}/`,
        post: `search-${published}`,
        language: "zh-cn",
        title: `全文位置 ${published}`,
        description: "",
        keywords: "",
        content: `${"甲".repeat(260)}匹配关键词${"乙".repeat(350)}`,
        published,
        publishedDate: "2026-12-09",
        category: "测试",
        tags: ["测试"],
    }));
    const client = createOramaSearch(
        "/",
        async () => new Response(createOramaIndex(docs, true)),
        () => "zh-cn",
    );
    const previews = await client.searchPreview('"匹配关键词"');
    const full = await client.search('"匹配关键词"');
    expect(previews.map(({ id, score }) => [id, score])).toEqual(
        full.map(({ id, score }) => [id, score]),
    );
    expect(previews).toHaveLength(2);
    for (const { document } of previews) {
        expect(document).not.toHaveProperty("content");
        expect(document).not.toHaveProperty("embedding");
        expect(document.excerpt).toBe(`…${"甲".repeat(45)}匹配关键词${"乙".repeat(150)}…`);
        expect(document.tags).toEqual(["测试"]);
    }
    expect(full[0]?.document.content).toBe(docs[0]?.content);
});
