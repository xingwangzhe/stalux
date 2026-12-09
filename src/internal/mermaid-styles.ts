import { parse, walk } from "css-tree";
import type { DefaultTreeAdapterMap } from "parse5";

type Node = DefaultTreeAdapterMap["node"];
type Element = DefaultTreeAdapterMap["element"];
type Text = DefaultTreeAdapterMap["textNode"];

const DIAGRAM_ID = /^satteri-mermaid-[\w-]+$/u;

// Replace only ID selector tokens. Never rewrite string values, URL fragments,
// keyframe names or comments containing the same characters.
function templateFor(text: string, id: string): { parts: string[]; tail: string } | undefined {
    try {
        const ast = parse(text, { positions: true });
        if (ast.type !== "StyleSheet") return;
        const positions: { start: number; end: number }[] = [];
        walk(ast, {
            visit: "IdSelector",
            enter(node) {
                if (node.name === id && node.loc)
                    positions.push({ start: node.loc.start.offset, end: node.loc.end.offset });
            },
        });
        const starts = new Set(positions.map(({ start }) => start));
        const privateRef = [...text.matchAll(new RegExp(`#${id}(?![\\w-])|#${id}-`, "gu"))].find(
            ({ index }) => !starts.has(index),
        );
        // Keep the first rule referencing this SVG's private gradient, and all
        // following rules, in the original style to maintain cascade order.
        const cut = privateRef
            ? (ast.children.toArray().find((node) => (node.loc?.end.offset ?? 0) > privateRef.index)
                  ?.loc?.start.offset ?? 0)
            : text.length;
        const parts: string[] = [];
        let end = 0;
        for (const position of positions) {
            if (position.start >= cut) break;
            parts.push(text.slice(end, position.start));
            end = position.end;
        }
        return parts.length
            ? { parts: [...parts, text.slice(end, cut)], tail: text.slice(cut) }
            : undefined;
    } catch {
        return undefined;
    }
}

function diagramId(style: Element): string | undefined {
    const svg = style.parentNode;
    if (!(svg && "tagName" in svg) || svg.tagName !== "svg") return;
    const wrapper = svg.parentNode;
    if (!(wrapper && "attrs" in wrapper)) return;
    if (!wrapper.attrs.some(({ name, value }) => name === "data-mermaid-ssg" && value === "true"))
        return;
    const id = svg.attrs.find(({ name }) => name === "id")?.value;
    return id && DIAGRAM_ID.test(id) ? id : undefined;
}

/** Share consecutive, identical generated styles; each SVG keeps its DOM and original ID. */
export function combineMermaidStyles(document: Node): number {
    let run:
        | { key: string; parts: string[]; styles: { id: string; text: Text; tail: string }[] }
        | undefined;
    let saved = 0;
    function flush() {
        if (!run || run.styles.length < 2) return;
        const ids = run.styles.map(({ id }) => `#${id}`);
        const merged = run.parts.join(`:is(${ids.join(",")})`);
        const originalBytes = run.styles.reduce((sum, { text }) => sum + text.value.length, 0);
        if (merged.length >= originalBytes) return;
        const [first, ...rest] = run.styles;
        if (!first) return;
        const keptBytes = run.styles.reduce((sum, { tail }) => sum + tail.length, merged.length);
        if (keptBytes >= originalBytes) return;
        first.text.value = merged + first.tail;
        for (const { text, tail } of rest) text.value = tail;
        saved += originalBytes - keptBytes;
    }

    function visit(node: Node) {
        if ("tagName" in node) {
            if (node.tagName === "template" || node.tagName === "noscript") return;
            if (node.tagName === "style" || node.tagName === "link") {
                const id = node.tagName === "style" ? diagramId(node) : undefined;
                const text = node.childNodes.length === 1 ? node.childNodes[0] : undefined;
                const template =
                    id && text && "value" in text && text.nodeName === "#text"
                        ? templateFor(text.value, id)
                        : undefined;
                const key = template ? JSON.stringify(template.parts) : undefined;
                if (!key || run?.key !== key || run.styles.some(({ id: prev }) => prev === id)) {
                    flush();
                    run = key && template ? { key, parts: template.parts, styles: [] } : undefined;
                }
                if (id && text && "value" in text && text.nodeName === "#text" && template)
                    run?.styles.push({ id, text, tail: template.tail });
            }
        }
        if ("childNodes" in node) for (const child of node.childNodes) visit(child);
    }
    visit(document);
    flush();
    return saved;
}
