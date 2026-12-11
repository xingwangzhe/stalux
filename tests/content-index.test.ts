import { describe, expect, it, vi } from "vitest";
import { buildPostContentIndex, getPostContentIndex } from "../src/utils/content-index";
import { buildTaxonomyStaticPaths, getTaxonomyPosts } from "../src/utils/taxonomy";

const { getCollectionMock } = vi.hoisted(() => ({ getCollectionMock: vi.fn() }));
vi.mock("astro:content", () => ({ getCollection: getCollectionMock }));
vi.mock("../src/internal/runtime-cache-key", () => ({ getRuntimeCacheKey: () => "runtime" }));

interface TestPost {
    id: string;
    data: {
        abbrlink: string;
        date: string;
        updated?: string;
        tags?: string[];
        categories?: string[];
    };
}

function post(id: string, overrides: Partial<TestPost["data"]> = {}): TestPost {
    return {
        id,
        data: {
            abbrlink: id,
            date: "2026-01-01T00:00:00.000Z",
            ...overrides,
        },
    };
}

describe("post content index", () => {
    it("preserves stable order for tied dates without mutating input", () => {
        const posts = [post("one"), post("two"), post("three")];
        expect(buildPostContentIndex(posts).posts).toEqual(posts);
        expect(posts.map(({ id }) => id)).toEqual(["one", "two", "three"]);
    });
    it("handles an empty collection", () => {
        const index = buildPostContentIndex<TestPost>([]);
        expect(index.posts).toEqual([]);
        expect(index.byAbbrlink.size).toBe(0);
        expect(index.tags.size).toBe(0);
        expect(index.categories.size).toBe(0);
    });

    it("indexes one post and leaves both neighbors empty", () => {
        const only = post("only", { tags: ["Astro"], categories: ["Engineering"] });
        const index = buildPostContentIndex([only]);
        expect(index.byAbbrlink.get("only")).toBe(only);
        expect(index.neighbors.get("only")).toEqual({ previous: undefined, next: undefined });
        expect(index.tags.get("Astro")?.posts).toEqual([only]);
    });

    it("sorts newest first and computes previous and next once", () => {
        const old = post("old", { date: "2024-01-01" });
        const middle = post("middle", { date: "2025-01-01" });
        const newest = post("new", { date: "2026-01-01" });
        const index = buildPostContentIndex([old, newest, middle]);
        expect(index.posts.map(({ id }) => id)).toEqual(["new", "middle", "old"]);
        expect(index.neighbors.get("middle")).toEqual({ previous: old, next: newest });
        expect(index.neighbors.get("new")).toEqual({ previous: middle, next: undefined });
        expect(index.neighbors.get("old")).toEqual({ previous: undefined, next: middle });
    });

    it("resolves zoned-less dates in the site timezone when mixing offset dates", () => {
        // 2026-11-10 20:30:00（Asia/Shanghai）= 12:30Z，早于 18:00Z。
        // 若漏传站点时区，UTC 机器会把无时区串当成 20:30Z，排序翻转为 [naive, later]。
        const naive = post("naive", { date: "2026-11-10 20:30:00" });
        const later = post("later", { date: "2026-11-10T18:00:00Z" });
        const index = buildPostContentIndex([naive, later], "Asia/Shanghai");
        expect(index.posts.map(({ id }) => id)).toEqual(["later", "naive"]);
    });

    it("deduplicates repeated Unicode taxonomy values within one post", () => {
        const first = post("first", {
            tags: ["中文", "中文", "Astro"],
            categories: ["工程", "工程"],
        });
        const second = post("second", { date: "2025-01-01", tags: ["中文"] });
        const index = buildPostContentIndex([first, second]);
        expect(index.tags.get("中文")?.posts).toEqual([first, second]);
        expect(index.categories.get("工程")?.posts).toEqual([first]);
    });

    it("tracks a taxonomy latest update and deterministic cache key", () => {
        const first = post("first", {
            date: "2025-01-01",
            updated: "2026-03-01",
            tags: ["shared"],
        });
        const second = post("second", { date: "2026-01-01", tags: ["shared"] });
        const bucket = buildPostContentIndex([first, second]).tags.get("shared");
        expect(bucket?.latestTime).toBe("2026-03-01");
        expect(bucket?.cacheKey).toBe(
            buildPostContentIndex([second, first]).tags.get("shared")?.cacheKey,
        );
    });

    it("invalidates taxonomy outputs when entries change without a new timestamp", () => {
        const tagged = (id: string) => post(id, { tags: ["same"], categories: ["shared"] });
        const first = { ...tagged("first"), body: "Original", digest: "first-version" };
        const second = tagged("second");
        const baseline = buildPostContentIndex([first, second]);
        const reordered = buildPostContentIndex([second, first]);
        const editedData = { ...first, data: { ...first.data, title: "New title" } };
        const editedBody = { ...first, body: "Edited", digest: "second-version" };
        const moved = { ...first, data: { ...first.data, tags: ["other"], categories: ["moved"] } };
        expect(reordered.tags.get("same")?.cacheKey).not.toBe(baseline.tags.get("same")?.cacheKey);
        for (const edit of [editedData, editedBody, moved]) {
            const index = buildPostContentIndex([edit, second]);
            expect(index.tags.get("same")?.cacheKey).not.toBe(baseline.tags.get("same")?.cacheKey);
            expect(index.categories.get("shared")?.cacheKey).not.toBe(
                baseline.categories.get("shared")?.cacheKey,
            );
        }
    });

    it("passes a bucket name through static paths and restores full post entries for rendering", async () => {
        const full = { ...post("one", { tags: ["中文 / Astro"] }), body: "Post body" };
        getCollectionMock.mockImplementation(async (collection: string) =>
            collection === "config"
                ? [{ data: { id: "site", timezone: "Asia/Shanghai" } }]
                : [full],
        );
        const paths = await buildTaxonomyStaticPaths("tags");
        expect(paths).toEqual([
            {
                params: { tag: "中文 / Astro" },
                props: { name: "中文 / Astro" },
                cacheKey: expect.stringMatching(/\|runtime$/u),
            },
        ]);
        await expect(getTaxonomyPosts("tags", "中文 / Astro")).resolves.toEqual([full]);
    });

    it("keeps invalid dates deterministic without crashing", () => {
        const invalid = post("invalid", { date: "not-a-date", tags: ["edge"] });
        const valid = post("valid", { date: "2026-01-01", tags: ["edge"] });
        const index = buildPostContentIndex([invalid, valid]);
        expect(index.posts.map(({ id }) => id)).toEqual(["valid", "invalid"]);
        expect(index.tags.get("edge")?.latestTime).toBe("2026-01-01");
    });

    it("fails fast when two posts would generate the same public route", () => {
        expect(() =>
            buildPostContentIndex([
                post("one", { abbrlink: "duplicate" }),
                post("two", {
                    abbrlink: "duplicate",
                }),
            ]),
        ).toThrow("Duplicate post abbrlink: duplicate");
    });

    it("builds a large index in one pass after sorting", () => {
        const posts = Array.from({ length: 1_000 }, (_, index) =>
            post(`post-${index}`, {
                date: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
                tags: [`tag-${index % 10}`],
                categories: [`category-${index % 5}`],
            }),
        );
        const index = buildPostContentIndex(posts);
        expect(index.posts).toHaveLength(1_000);
        expect(index.tags.size).toBe(10);
        expect(index.categories.size).toBe(5);
        expect(index.tags.get("tag-0")?.posts).toHaveLength(100);
    });

    it("reloads the collection in the test development environment", async () => {
        getCollectionMock.mockClear();
        getCollectionMock.mockImplementation((collection: string) =>
            Promise.resolve(
                collection === "config"
                    ? [{ data: { id: "site", timezone: "Asia/Shanghai" } }]
                    : [post("from-collection")],
            ),
        );
        const first = await getPostContentIndex();
        const second = await getPostContentIndex();
        expect(first.posts[0]?.data.abbrlink).toBe("from-collection");
        expect(second.posts[0]?.data.abbrlink).toBe("from-collection");
        const postCalls = getCollectionMock.mock.calls.filter(([name]) => name === "posts");
        expect(postCalls).toHaveLength(2);
    });
});
