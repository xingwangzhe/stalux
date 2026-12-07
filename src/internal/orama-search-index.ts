import { save } from "@orama/orama";
import { type DefaultTreeAdapterMap, parseFragment } from "parse5";
import { createHastHandle, dropHandle, renderHandle } from "satteri";
import { oramaArtifactVersion } from "../utils/orama-artifact";
import { indexSearchDocuments, type SearchDocument } from "../utils/orama-search";

type Node = DefaultTreeAdapterMap["node"];
const blockBoundary = Symbol("blockBoundary");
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
    let html = rendered;
    if (html === undefined || html === null) {
        const handle = createHastHandle(body ?? "", { gfm: true, math: true });
        try {
            html = renderHandle(handle);
        } finally {
            dropHandle(handle);
        }
    }

    // Walk in document order and join once instead of copying each subtree at every ancestor.
    const chunks: string[] = [];
    const pending: (Node | typeof blockBoundary)[] = [parseFragment(html)];
    while (pending.length) {
        const node = pending.pop();
        if (node === blockBoundary) {
            chunks.push(" ");
            continue;
        }
        if (node === undefined) break;
        if ("tagName" in node) {
            if (
                skipped.has(node.tagName) ||
                node.attrs.some(({ name }) => name === "data-orama-ignore")
            )
                continue;
            if (blocks.has(node.tagName)) {
                chunks.push(" ");
                pending.push(blockBoundary);
            }
        }
        if ("value" in node) {
            chunks.push(node.value);
        } else if ("childNodes" in node) {
            for (let i = node.childNodes.length - 1; i >= 0; i--) {
                const child = node.childNodes[i];
                if (child !== undefined) pending.push(child);
            }
        }
    }
    return chunks.join("").replace(/\s+/gu, " ").trim();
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
