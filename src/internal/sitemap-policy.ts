import { parse } from "parse5";
import { normalizePublicPath } from "../utils/public-routes";

// Reuse the emitted HTML on both fresh builds and page-cache hits. Do not
// duplicate taxonomy thresholds or treat examples inside posts as directives.
export function hasNoindex(html: string): boolean {
    const end = html.indexOf("</head>");
    const source = end < 0 ? html : html.slice(0, end);
    if (!/<meta\s[^>]*\b(?:noindex|none)\b/iu.test(source)) return false;
    const root = parse(source).childNodes.find((node) => node.nodeName === "html");
    if (!(root && "tagName" in root)) return false;
    const head = root.childNodes.find((node) => node.nodeName === "head");
    if (!(head && "tagName" in head)) return false;
    return head.childNodes.some(
        (node) =>
            "tagName" in node &&
            node.tagName === "meta" &&
            node.attrs.some(
                ({ name, value }) => name === "name" && value.toLowerCase() === "robots",
            ) &&
            node.attrs.some(
                ({ name, value }) =>
                    name === "content" && /(?:^|[\s,])(?:noindex|none)(?:$|[\s,])/iu.test(value),
            ),
    );
}

export function sitemapPath(entry: string): string {
    return normalizePublicPath(
        "/" +
            entry
                .replace(/\\/gu, "/")
                .replace(/(?:^|\/)index\.html$/u, "")
                .replace(/\.html$/u, ""),
    );
}

export function isSitemapPage(page: string, excluded: ReadonlySet<string>, base = "/"): boolean {
    const path = new URL(page).pathname;
    const pathname = normalizePublicPath(
        path.startsWith(base) ? "/" + path.slice(base.length) : path,
    );
    let route: string;
    try {
        route = decodeURIComponent(pathname);
    } catch {
        return false;
    }
    return !(route.endsWith(".md") || excluded.has(route) || excluded.has(pathname));
}
