import { afterEach, describe, expect, it, vi } from "vitest";
import { countWords, normalizeConfig } from "../src/components/stalux/comments/config";
import { WalineError, walineClient } from "../src/components/stalux/comments/protocol";
import { imageURL, webURL } from "../src/components/stalux/comments/safe-url";
import { popupCredentials } from "../src/components/stalux/comments/session";

const base = "https://blog.example/posts/test/";
const defaults = { path: "/posts/test/", lang: "zh-CN" };
const config = normalizeConfig(
    { serverURL: "https://waline.example/comments/", pageSize: 5 },
    defaults,
);
if (!config) throw new Error("Invalid fixture");

afterEach(() => vi.unstubAllGlobals());

describe("native Waline configuration", () => {
    it("keeps Waline options and serializes only text locale overrides", () => {
        expect(
            normalizeConfig(
                {
                    serverURL: "https://waline.example/",
                    path: "/%E9%97%AE/",
                    locale: { submit: "Send", like: false },
                    meta: ["nick", "fax"],
                    requiredMeta: ["nick", "mail"],
                    wordLimit: [10, 30],
                    login: "force",
                    dark: "body.night",
                    emoji: false,
                    reaction: ["👍"],
                    commentSorting: "hottest",
                },
                defaults,
            ),
        ).toMatchObject({
            serverURL: "https://waline.example",
            path: "/问/",
            messages: { submit: "Send", like: "点赞" },
            meta: ["nick"],
            requiredMeta: ["nick"],
            wordMin: 10,
            wordMax: 30,
            login: "force",
            dark: "body.night",
            emoji: [],
            reaction: ["👍"],
            sort: "hottest",
        });
        expect(normalizeConfig({ serverURL: "file:///waline" }, defaults)).toBeUndefined();
        expect(
            normalizeConfig({ serverURL: "https://someone@waline.example" }, defaults),
        ).toBeUndefined();
    });

    it("counts Latin words and Chinese characters like Waline", () => {
        expect(countWords("  Hello world。测试 ")).toBe(4);
        expect(countWords("")).toBe(0);
        expect(countWords("你好, café")).toBe(4);
    });
});

describe("native Waline API", () => {
    it("uses Waline pagination, sort, canonical path and token over the configured origin", async () => {
        const payload = { count: 1, page: 2, pageSize: 5, data: [], totalPages: 2 };
        const fetch = vi.fn(() => Promise.resolve(Response.json({ errno: 0, data: payload })));
        vi.stubGlobal("fetch", fetch);
        const lifetime = new AbortController();
        const page = new AbortController();
        const api = walineClient(config, lifetime.signal);
        await expect(api.list(2, "oldest", "test-token", page.signal)).resolves.toEqual(payload);
        const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
        expect(url.origin).toBe("https://waline.example");
        expect(url.pathname).toBe("/comments/api/comment");
        expect(Object.fromEntries(url.searchParams)).toEqual({
            lang: "zh-CN",
            path: "/posts/test/",
            page: "2",
            pageSize: "5",
            sortBy: "insertedAt_asc",
        });
        expect(new Headers(init.headers).get("Authorization")).toBe("Bearer test-token");
        expect(init.redirect).toBe("error");
        page.abort();
        expect(init.signal?.aborted).toBe(true);
    });

    it("preserves reply and moderation fields and reports Waline errors", async () => {
        const fetch = vi.fn(() =>
            Promise.resolve(Response.json({ errno: 403, errmsg: "not allowed" })),
        );
        vi.stubGlobal("fetch", fetch);
        const api = walineClient(config, new AbortController().signal);
        const reply = {
            comment: "reply",
            nick: "Guest",
            ua: "",
            url: config.path,
            rid: 7,
            pid: 8,
            at: "Author",
        };
        await expect(api.post(reply)).rejects.toMatchObject({ message: "not allowed" });
        const [url, init] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
        expect(url.pathname).toBe("/comments/api/comment");
        expect(init.method).toBe("POST");
        expect(JSON.parse(String(init.body))).toEqual(reply);
        await expect(api.update("entry/id", { sticky: 1 }, "test-token")).rejects.toBeInstanceOf(
            WalineError,
        );
        const [editURL, editInit] = fetch.mock.calls[1] as unknown as [URL, RequestInit];
        expect(editURL.pathname).toBe("/comments/api/comment/entry%2Fid");
        expect(JSON.parse(String(editInit.body))).toEqual({ sticky: 1 });
    });

    it("accepts login only from the designated origin and popup window", () => {
        const popup = {} as Window;
        const message = {
            origin: "https://waline.example",
            source: popup,
            data: { type: "userInfo", data: { token: "fixture", remember: true } },
        };
        expect(popupCredentials(message as MessageEvent, message.origin, popup)).toEqual({
            token: "fixture",
            remember: true,
        });
        expect(
            popupCredentials(message as MessageEvent, "https://elsewhere.example", popup),
        ).toBeUndefined();
        expect(
            popupCredentials(message as MessageEvent, message.origin, {} as Window),
        ).toBeUndefined();
        expect(popupCredentials(message as MessageEvent, message.origin, null)).toBeUndefined();
    });
});

describe("native Waline content", () => {
    it("allows web URLs and small raster data images", () => {
        expect(webURL("../", base)?.href).toBe("https://blog.example/posts/");
        expect(webURL("https://u@x.example/", base)).toBeUndefined();
        expect(webURL("file:///tmp/example", base)).toBeUndefined();
        expect(imageURL("data:image/png;base64,AA==", base)).toBe("data:image/png;base64,AA==");
        expect(imageURL("data:image/svg+xml;base64,AA==", base)).toBeUndefined();
        expect(imageURL(`data:image/png;base64,${"A".repeat(180000)}`, base)).toBeUndefined();
    });
});
