// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountWaline } from "../src/components/stalux/comments/client";
import {
    type CommentsOptions,
    countWords,
    normalizeConfig,
    resolveMessages,
} from "../src/components/stalux/comments/config";
import { WalineError, walineClient } from "../src/components/stalux/comments/protocol";
import { imageURL, webURL } from "../src/components/stalux/comments/safe-url";
import { popupCredentials } from "../src/components/stalux/comments/session";

const base = "https://blog.example/posts/test/";
const defaults = { path: "/posts/test/", lang: "zh-CN" };
const options = normalizeConfig(
    { serverURL: "https://waline.example/comments/", pageSize: 5 },
    defaults,
);
if (!options) throw new Error("Invalid fixture");
const config = { ...options, messages: resolveMessages(options) };

afterEach(() => vi.unstubAllGlobals());

describe("native Waline configuration", () => {
    it("keeps Waline options and serializes only text locale overrides", () => {
        const options = normalizeConfig(
            {
                serverURL: "https://waline.example/",
                path: "/%E9%97%AE/",
                locale: { submit: 'Send "now" & <later>', like: false, retry: "", unknown: "skip" },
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
        );
        const decoded: CommentsOptions = JSON.parse(JSON.stringify(options));
        expect(decoded).not.toHaveProperty("messages");
        expect(decoded.locale).toEqual({ submit: 'Send "now" & <later>', retry: "" });
        expect(resolveMessages(decoded)).toMatchObject({
            submit: 'Send "now" & <later>',
            retry: "",
            like: "点赞",
        });
        expect(decoded).toMatchObject({
            serverURL: "https://waline.example",
            path: "/问/",
            lang: "zh-CN",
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

    it.each([
        ["ZH-hant", "提交"],
        ["fr-FR", "Submit"],
    ])("uses the existing defaults for %s and leaves them out of JSON", (lang, submit) => {
        const options = normalizeConfig({ serverURL: "https://waline.example", lang }, defaults);
        const decoded: CommentsOptions = JSON.parse(JSON.stringify(options));
        expect(decoded.lang).toBe(lang);
        expect(decoded).not.toHaveProperty("locale");
        expect(decoded).not.toHaveProperty("messages");
        expect(resolveMessages(decoded).submit).toBe(submit);
    });

    it("counts Latin words and Chinese characters like Waline", () => {
        expect(countWords("  Hello world。测试 ")).toBe(4);
        expect(countWords("")).toBe(0);
        expect(countWords("你好, café")).toBe(4);
    });
});

describe("native Waline rendering", () => {
    it("keeps sign-in available beside submit when login is required", () => {
        const options = normalizeConfig(
            { serverURL: "https://waline.example", login: "force" },
            defaults,
        );
        if (!options) throw new Error("Invalid fixture");
        const root = document.createElement("section");
        root.innerHTML = `
            <form hidden>
                <div class="wc-identity"><div data-profile></div><span data-login-required></span></div>
                <fieldset data-guest></fieldset>
                <fieldset data-editor><textarea></textarea></fieldset>
                <button data-login><svg></svg><span data-login-label></span></button>
                <button class="wc-submit"></button>
                <button data-cancel></button><button data-toggle-preview></button>
                <output data-count></output><div data-operation></div><div data-preview></div>
                <div data-status></div>
            </form>
            <fieldset data-reactions></fieldset><div data-list-header><h3 data-total></h3></div>
            <div data-list></div><p data-waline-feedback></p><button data-waline-retry></button><button data-more></button>`;
        vi.stubGlobal("fetch", () =>
            Promise.resolve(
                Response.json({
                    errno: 0,
                    data: {
                        count: 0,
                        page: 1,
                        pageSize: 10,
                        data: [],
                        totalPages: 0,
                    },
                }),
            ),
        );
        const open = vi.spyOn(window, "open").mockReturnValue(null);
        const dispose = mountWaline(options, root);
        try {
            const login = root.querySelector<HTMLButtonElement>("[data-login]");
            expect(login?.disabled).toBe(false);
            expect(root.querySelector<HTMLFieldSetElement>("[data-editor]")?.disabled).toBe(true);
            expect(root.querySelector<HTMLButtonElement>(".wc-submit")?.disabled).toBe(true);
            expect(root.querySelector<HTMLElement>("[data-login-required]")?.hidden).toBe(false);
            expect(login?.querySelector("svg")).not.toBeNull();
            login?.click();
            expect(open.mock.calls[0]?.[0]?.toString()).toContain(
                "https://waline.example/ui/login",
            );
            expect(root.querySelector("[data-status]")?.textContent).toBe(
                resolveMessages(options).popupBlocked,
            );
        } finally {
            dispose();
            open.mockRestore();
        }
    });

    it.each(["compact", "cached"])(
        "renders defaults and overrides from %s HTML",
        async (format) => {
            const options = normalizeConfig(
                {
                    serverURL: "https://waline.example",
                    locale: { sofa: "Leave the first comment" },
                },
                defaults,
            );
            if (!options) throw new Error("Invalid fixture");
            const wire =
                format === "compact"
                    ? options
                    : {
                          ...config,
                          messages: { ...config.messages, sofa: "Leave the first comment" },
                      };
            const root = document.createElement("section");
            root.dataset.walineConfig = JSON.stringify(wire);
            root.innerHTML = `
            <form hidden>
                <fieldset data-editor><textarea></textarea></fieldset><fieldset data-guest></fieldset>
                <button data-login></button><button data-cancel></button><button data-toggle-preview></button>
                <output data-count></output><div data-profile></div><div data-login-required></div>
                <div data-operation></div><div data-preview></div><div data-status></div>
            </form>
            <fieldset data-reactions></fieldset><div data-list-header><h3 data-total></h3></div>
            <div data-list></div><p data-waline-feedback></p><button data-waline-retry></button><button data-more></button>`;
            vi.stubGlobal("fetch", () =>
                Promise.resolve(
                    Response.json({
                        errno: 0,
                        data: { count: 0, page: 1, pageSize: 10, data: [], totalPages: 0 },
                    }),
                ),
            );
            const dispose = mountWaline(JSON.parse(root.dataset.walineConfig), root);
            try {
                expect(root.querySelector("[data-login]")?.textContent).toBe("登录");
                await vi.waitFor(() => {
                    expect(root.querySelector("[data-list]")?.textContent).toBe(
                        "Leave the first comment",
                    );
                });
            } finally {
                dispose();
            }
        },
    );
});

describe("native Waline API", () => {
    it("rejects HTTP 200 validation responses for replies", async () => {
        vi.stubGlobal("fetch", () =>
            Promise.resolve(Response.json({ field: "comment", rule: "required" })),
        );
        const api = walineClient(config, new AbortController().signal);
        await expect(
            api.post({ nick: "Guest", comment: "reply", ua: "", url: config.path, pid: 8, rid: 7 }),
        ).rejects.toMatchObject({
            status: 200,
            validation: { field: "comment", rule: "required" },
        });
    });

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
