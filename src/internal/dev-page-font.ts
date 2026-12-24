import { join } from "node:path";
import type { APIRoute, MiddlewareHandler } from "astro";
import { parse } from "parse5";
import {
    collectSharedFontGlyphs,
    createSharedFontGlyphs,
    writePageFontSubsetAsync,
} from "./font-slices";

declare const __STALUX_DEV_FONT_CONFIG__: { source: string; cache: string };

let source: Promise<Buffer> | undefined;

export async function subsetDevResponse(
    request: Request,
    response: Response,
    subset: (html: string) => Promise<string | undefined>,
): Promise<Response> {
    if (
        request.method !== "GET" ||
        response.status !== 200 ||
        !response.headers.get("content-type")?.toLowerCase().startsWith("text/html") ||
        response.headers.has("content-encoding") ||
        !response.body
    )
        return response;

    try {
        const html = await response.clone().text();
        if (!html.includes('id="stalux-main"')) return response;
        const transformed = await subset(html);
        if (transformed === undefined || transformed === html) return response;
        const headers = new Headers(response.headers);
        for (const name of ["content-length", "etag", "content-digest", "digest", "content-md5"])
            headers.delete(name);
        const output = new Response(transformed, {
            status: response.status,
            statusText: response.statusText,
            headers,
        });
        void response.body.cancel().catch(() => undefined);
        return output;
    } catch (error) {
        console.warn("[stalux/fonts] Dev page-font subsetting failed", error);
        return response;
    }
}

export const onRequest: MiddlewareHandler = async ({ request }, next) => {
    const response = await next();
    return subsetDevResponse(request, response, async (html) => {
        const config = __STALUX_DEV_FONT_CONFIG__;
        const document = parse(html);
        // Include this page's shell without scanning any other page for shared glyphs.
        const shell = createSharedFontGlyphs();
        collectSharedFontGlyphs(document, shell);
        source ??= Bun.file(config.source)
            .arrayBuffer()
            .then(
                (buffer) => Buffer.from(buffer),
                (error) => {
                    source = undefined;
                    throw error;
                },
            );
        const prefix = `${import.meta.env.BASE_URL.replace(/\/$/u, "")}/_stalux-dev-fonts/`;
        const subset = await writePageFontSubsetAsync(
            html,
            await source,
            config.cache,
            prefix,
            "",
            [...shell.header, ...shell.footer].join(""),
            document,
        );
        return subset?.html;
    });
};

export function devFontCacheFilename(parameter: string | undefined): string | undefined {
    const hash = /^page-(?<hash>[0-9a-f]{64})$/u.exec(parameter ?? "")?.groups?.hash;
    return hash ? `${hash}.woff2` : undefined;
}

const serveFont: APIRoute = async ({ params, request }) => {
    const filename = devFontCacheFilename(params.font);
    if (!filename) return new Response(null, { status: 404 });
    const file = Bun.file(join(__STALUX_DEV_FONT_CONFIG__.cache, filename));
    if (!(await file.exists())) return new Response(null, { status: 404 });
    return new Response(request.method === "HEAD" ? null : file, {
        headers: {
            "content-type": "font/woff2",
            "content-length": String(file.size),
            "cache-control": "public, max-age=31536000, immutable",
        },
    });
};

export const GET = serveFont;
export const HEAD = serveFont;
