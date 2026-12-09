import {
    type DefaultTreeAdapterMap,
    defaultTreeAdapter,
    html,
    serialize,
    serializeOuter,
} from "parse5";
import { normalizeRouteHref, normalizeRouteHrefs } from "./route-hrefs";

type Element = DefaultTreeAdapterMap["element"];

export interface PriorityImage {
    src: string;
    srcset?: string | undefined;
    sizes?: string | undefined;
}

/**
 * Serialize AST mutations to image/style nodes without reserializing untouched page subtrees.
 * Source locations belong to the original parse; edits are emitted together after all mutations.
 */
export function createHtmlMutationEmitter(
    source: string,
    document: DefaultTreeAdapterMap["document"],
    origin?: string,
    trailingSlash?: boolean,
) {
    const snapshots: Array<{
        node: Element;
        start: number;
        end: number;
        attrs: Element["attrs"];
        text: string[];
        originalParent: Element["parentNode"];
    }> = [];
    // Anchor hrefs are rewritten by value range only: reserializing the whole
    // element would re-escape attribute text the emitter never touched.
    const hrefSnapshots: Array<{ node: Element; start: number; end: number }> = [];
    let head: Element | undefined;
    function visit(node: DefaultTreeAdapterMap["node"]) {
        if ("tagName" in node) {
            if (node.tagName === "template") return;
            if (node.tagName === "head") head = node;
            const location = node.sourceCodeLocation;
            if (
                (node.tagName === "img" ||
                    node.tagName === "style" ||
                    node.tagName === "link" ||
                    node.tagName === "svg") &&
                location
            ) {
                snapshots.push({
                    node,
                    start: location.startOffset,
                    end: location.endOffset,
                    originalParent: node.parentNode,
                    attrs: node.attrs.map((attribute) => ({ ...attribute })),
                    text: node.childNodes.map((child) => ("value" in child ? child.value : "")),
                });
            } else if (node.tagName === "a") {
                const href = location?.attrs?.href;
                if (href)
                    hrefSnapshots.push({ node, start: href.startOffset, end: href.endOffset });
            }
        }
        if ("childNodes" in node) for (const child of node.childNodes) visit(child);
    }
    visit(document);

    // For normal pages, patch absolute hrefs directly in the original source.
    // Only the exceptional serializer needs a second complete traversal.
    function serializeFallback() {
        normalizeRouteHrefs(document, origin, trailingSlash);
        return serialize(document);
    }

    return (priorityImage?: PriorityImage) => {
        const edits: Array<{ start: number; end: number; value: string }> = [];
        if (head && priorityImage) {
            const preload = defaultTreeAdapter.createElement("link", html.NS.HTML, [
                { name: "rel", value: "preload" },
                { name: "as", value: "image" },
                { name: "fetchpriority", value: "high" },
                // Don't set href for width-based responsive preloads. A
                // browser that cannot select imagesrcset must not fetch the
                // full fallback and then a second image selected by <img>.
                ...(priorityImage.srcset && priorityImage.sizes
                    ? [
                          { name: "imagesrcset", value: priorityImage.srcset },
                          { name: "imagesizes", value: priorityImage.sizes },
                      ]
                    : [{ name: "href", value: priorityImage.src }]),
            ]);
            const charset = head.childNodes.find(
                (node) =>
                    "tagName" in node &&
                    node.tagName === "meta" &&
                    node.attrs.some(({ name }) => name === "charset"),
            );
            const viewport = priorityImage.srcset
                ? head.childNodes.find(
                      (node) =>
                          "tagName" in node &&
                          node.tagName === "meta" &&
                          node.attrs.some(
                              ({ name, value }) => name === "name" && value === "viewport",
                          ),
                  )
                : undefined;
            const position =
                viewport?.sourceCodeLocation?.endOffset ??
                charset?.sourceCodeLocation?.endOffset ??
                head.sourceCodeLocation?.startTag?.endOffset;
            if (position !== undefined) {
                edits.push({ start: position, end: position, value: serializeOuter(preload) });
            }
        }
        for (const { node, start, end } of hrefSnapshots) {
            const tag = node.sourceCodeLocation?.startTag;
            if (tag) {
                const dimensions = node.attrs.filter(
                    ({ name, value }) =>
                        /^data-pswp-(?:width|height)$/u.test(name) &&
                        /^\d+$/u.test(value) &&
                        !node.sourceCodeLocation?.attrs?.[name],
                );
                if (dimensions.length > 0) {
                    const position = tag.endOffset - 1;
                    edits.push({
                        start: position,
                        end: position,
                        value: dimensions.map(({ name, value }) => ` ${name}="${value}"`).join(""),
                    });
                }
            }
            const current = node.attrs.find((attribute) => attribute.name === "href")?.value;
            if (current === undefined) continue;
            const raw = source.slice(start, end);
            const parsed = /^(href\s*=\s*["'])([^"']*)(["'])$/u.exec(raw);
            if (!parsed) continue;
            const next = normalizeRouteHref(parsed[2] ?? "", origin, trailingSlash);
            if (next === parsed[2]) continue;
            edits.push({ start, end, value: `${parsed[1]}${next}${parsed[3]}` });
        }
        for (const snapshot of snapshots) {
            const { node, start, end, attrs, text } = snapshot;
            if (!node.parentNode) {
                edits.push({ start, end, value: "" });
                continue;
            }
            const changed =
                node.attrs.length !== attrs.length ||
                attrs.some((attribute, index) => {
                    const current = node.attrs[index];
                    return (
                        !current ||
                        attribute.name !== current.name ||
                        attribute.value !== current.value ||
                        attribute.namespace !== current.namespace ||
                        attribute.prefix !== current.prefix
                    );
                }) ||
                node.childNodes.length !== text.length ||
                text.some((value, index) => {
                    const child = node.childNodes[index];
                    return !child || ("value" in child ? child.value : "") !== value;
                });
            const parent = node.parentNode;
            if (
                parent !== snapshot.originalParent &&
                "attrs" in parent &&
                parent.attrs.some(({ name }) => name === "data-stalux-mermaid-box")
            ) {
                edits.push({ start, end, value: serializeOuter(parent) });
            } else if (changed) edits.push({ start, end, value: serializeOuter(node) });
        }
        const inserted = head?.childNodes.filter(
            (node) =>
                "tagName" in node &&
                (node.tagName === "style" || node.tagName === "link") &&
                !node.sourceCodeLocation,
        );
        if (inserted?.length) {
            const position = head?.sourceCodeLocation?.endTag?.startOffset;
            // Documents with an implicit head have no insertion range; use the standard serializer.
            if (position === undefined) return serializeFallback();
            edits.push({
                start: position,
                end: position,
                value: inserted.map((node) => serializeOuter(node)).join(""),
            });
        }
        if (!edits.length) return source;
        edits.sort((left, right) => left.start - right.start || left.end - right.end);
        const parts: string[] = [];
        let offset = 0;
        for (const edit of edits) {
            if (edit.start < offset) return serializeFallback();
            parts.push(source.slice(offset, edit.start), edit.value);
            offset = edit.end;
        }
        parts.push(source.slice(offset));
        return parts.join("");
    };
}
