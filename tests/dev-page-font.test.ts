import { describe, expect, it, vi } from "vitest";
import { devFontCacheFilename, subsetDevResponse } from "../src/internal/dev-page-font";

const page = '<!doctype html><html><body><main id="stalux-main">按需字体</main></body></html>';
const request = (method = "GET") => new Request("http://localhost/", { method });
const htmlResponse = (body = page) =>
    new Response(body, {
        headers: {
            "content-type": "text/html; charset=utf-8",
            "content-length": String(Buffer.byteLength(body)),
            etag: '"old"',
            "set-cookie": "test=1",
        },
    });

describe("development page font response", () => {
    it("transforms the requested Stalux document and keeps unrelated headers", async () => {
        const subset = vi.fn(async (html: string) => html.replace("按需字体", "新字体"));
        const response = await subsetDevResponse(request(), htmlResponse(), subset);
        expect(subset).toHaveBeenCalledExactlyOnceWith(page);
        expect(await response.text()).toContain("新字体");
        expect(response.headers.get("content-length")).toBeNull();
        expect(response.headers.get("etag")).toBeNull();
        expect(response.headers.get("set-cookie")).toBe("test=1");
    });

    it("ignores APIs, redirects, missing pages, HEAD, and non-Stalux documents", async () => {
        const subset = vi.fn();
        const pairs = [
            [request(), new Response("{}", { headers: { "content-type": "application/json" } })],
            [request(), Response.redirect("http://localhost/elsewhere")],
            [
                request(),
                new Response(page, { status: 404, headers: { "content-type": "text/html" } }),
            ],
            [request("HEAD"), htmlResponse()],
            [request(), htmlResponse("<html><body>另一套布局</body></html>")],
        ] as const;
        const responses = await Promise.all(
            pairs.map(([req, res]) => subsetDevResponse(req, res, subset)),
        );
        pairs.forEach(([, res], index) => {
            expect(responses[index]).toBe(res);
        });
        expect(subset).not.toHaveBeenCalled();
    });

    it("leaves the original body readable when the native subsetter fails", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        try {
            const before = htmlResponse();
            const response = await subsetDevResponse(request(), before, async () => {
                throw new Error("cache unavailable");
            });
            expect(response).toBe(before);
            expect(await response.text()).toBe(page);
            expect(warn).toHaveBeenCalledOnce();
        } finally {
            warn.mockRestore();
        }
    });

    it("only serves the exact content-addressed font cache filenames", () => {
        const hash = "a".repeat(64);
        expect(devFontCacheFilename(`page-${hash}`)).toBe(`${hash}.woff2`);
        for (const bad of ["../secret", "page-xyz", `page-${hash}.bak`, `page-${hash}/..`])
            expect(devFontCacheFilename(bad)).toBeUndefined();
    });
});
