import { save } from "@orama/orama";
import { type DefaultTreeAdapterMap, parseFragment } from "parse5";
import { createHastHandle, renderHandle } from "satteri";
import { oramaArtifactVersion } from "../utils/orama-artifact";
import { indexSearchDocuments, type SearchDocument } from "../utils/orama-search";

type Node = DefaultTreeAdapterMap["node"];
const skipped = new Set(["script", "style", "template", "noscript", "nav", "footer", "form"]);
const blocks = new Set([
    "p",
    "div",
    "section",
    "article",
    "aside",
    "li",
    "br",
    "pre",
    "tr",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
]);

/** Index the rendered content entry, retaining adjacency across inline formatting. */
export function searchablePostBody(rendered: string | undefined, body: string | undefined): string {
    function text(node: Node): string {
        if (
            "tagName" in node &&
            (skipped.has(node.tagName) ||
                node.attrs.some(({ name }) => name === "data-orama-ignore"))
        )
            return "";
        if ("value" in node) return node.value;
        const children = "childNodes" in node ? node.childNodes.map(text).join("") : "";
        return "tagName" in node && blocks.has(node.tagName) ? ` ${children} ` : children;
    }
    const html = rendered ?? renderHandle(createHastHandle(body ?? "", { gfm: true, math: true }));
    return text(parseFragment(html)).replace(/\s+/gu, " ").trim();
}

/** Transmit the corpus once; reconstruct the same index off the UI thread. */
export function createOramaIndex(documents: SearchDocument[], cjk: boolean) {
    return Bun.gzipSync(JSON.stringify({ version: oramaArtifactVersion, cjk, documents }), {
        level: 9,
    });
}

/** Keep the fast and legacy index URL for desktop and older tabs. */
export function createOramaSnapshot(documents: SearchDocument[], cjk: boolean) {
    const data = save(indexSearchDocuments(documents, cjk));
    return Bun.gzipSync(JSON.stringify({ cjk, data, count: documents.length }), { level: 6 });
}
