import type { DefaultTreeAdapterMap } from "parse5";
import { styleNames } from "./style-names.generated.ts";

type HtmlNode = DefaultTreeAdapterMap["node"];

/**
 * Characters always reserved in every page subset, regardless of page content.
 *
 * Digits are extracted from rendered text nodes, so any number produced at
 * runtime (clock, counters, dates, values injected by client scripts) or
 * carried only in attributes would fall outside the subset and render as
 * fallback glyphs — a visible "font splitting" bug. Reserving 0-9 costs
 * ~10 glyphs per page and makes digit rendering unconditional.
 */
export const RESERVED_GLYPHS = "0123456789";

export type SharedFontGroup = "header" | "footer";

export interface SharedFontGlyphs {
    header: Set<string>;
    footer: Set<string>;
}

const NON_RENDERED_ELEMENTS = new Set(["script", "style", "template", "title"]);
const VISUALLY_HIDDEN_CLASSES = new Set([
    "agent-home-summary",
    styleNames.classes["agent-home-summary"] ?? "agent-home-summary",
    "screen-reader-only",
    "sr-only",
    "visually-hidden",
]);

export function cssGeneratedText(css: string): string {
    return [...css.matchAll(/\bcontent\s*:\s*(["'])(.*?)\1\s*(?:!important\s*)?(?:;|\})/gisu)]
        .map(([, , value]) =>
            (value ?? "").replace(/\\([\da-f]{1,6})\s?|\\(.)/giu, (_, hex, char) =>
                hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : char,
            ),
        )
        .join(" ");
}

export function findBody(node: HtmlNode): HtmlNode | undefined {
    if ("tagName" in node && node.tagName === "body") return node;
    if ("childNodes" in node) {
        for (const child of node.childNodes) {
            const body = findBody(child);
            if (body) return body;
        }
    }
    return undefined;
}

function glyphPolicy(
    node: DefaultTreeAdapterMap["element"],
    skipShared: boolean,
): "skip" | "article" | "later" | "normal" {
    if (NON_RENDERED_ELEMENTS.has(node.tagName)) return "skip";
    let policy: "normal" | "article" | "later" = "normal";
    for (const { name, value } of node.attrs) {
        switch (name) {
            case "hidden":
            case "inert":
            case "data-stalux-system-font":
                return "skip";
            case "data-stalux-font-group":
                if (skipShared && (value === "header" || value === "footer")) return "skip";
                break;
            case "class":
                if (
                    VISUALLY_HIDDEN_CLASSES.has(value) ||
                    (/\s/u.test(value) &&
                        value.split(/\s+/u).some((token) => VISUALLY_HIDDEN_CLASSES.has(token)))
                )
                    return "skip";
                break;
            case "style":
                if (
                    /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|content-visibility\s*:\s*hidden)\s*(?:;|$)/iu.test(
                        value,
                    )
                )
                    return "skip";
                break;
            case "data-stalux-article-font":
                policy = "article";
                break;
            case "data-stalux-font-later":
                if (policy !== "article") policy = "later";
                break;
        }
    }
    return policy;
}

/** Collect renderable text nodes, including content inside collapsed controls. */
const CONTROL_CHARACTER = /\p{C}/u;
function addGlyphs(text: string, output: Set<string>): void {
    for (const char of text)
        if (!(output.has(char) || CONTROL_CHARACTER.test(char))) output.add(char);
}

function collectBodyText(
    node: HtmlNode,
    output: Set<string>,
    skipSharedComponents = false,
    laterGlyphs?: Set<string>,
): void {
    if (node.nodeName === "#text" && "value" in node) {
        addGlyphs(node.value, output);
        return;
    }

    if (!("childNodes" in node) || node.childNodes.length === 0) return;
    if ("tagName" in node) {
        const policy = glyphPolicy(node, skipSharedComponents);
        if (policy === "skip") return;
        if (laterGlyphs && policy === "article") {
            collectArticleFontText(node, output, laterGlyphs, skipSharedComponents);
            return;
        }
        if (laterGlyphs && policy === "later") {
            collectBodyText(node, laterGlyphs, skipSharedComponents);
            return;
        }
    }

    for (const child of node.childNodes)
        collectBodyText(child, output, skipSharedComponents, laterGlyphs);
}

// Keep the whole opening, including any lead image caption and headline text,
// in the eager font. A second file is used only after the global 128-glyph gate.
function collectArticleFontText(
    node: DefaultTreeAdapterMap["element"],
    primary: Set<string>,
    later: Set<string>,
    skipSharedComponents: boolean,
): void {
    let index = 0;
    for (const child of node.childNodes) {
        const afterOpening =
            "tagName" in child && !NON_RENDERED_ELEMENTS.has(child.tagName) && index++ >= 12;
        collectBodyText(child, afterOpening ? later : primary, skipSharedComponents);
    }
}

/** Collect common shell glyphs separately so every page can reuse the same files. */
export function createSharedFontGlyphs(): SharedFontGlyphs {
    const glyphs: SharedFontGlyphs = { header: new Set(), footer: new Set() };
    addGlyphs(RESERVED_GLYPHS, glyphs.footer);
    return glyphs;
}

export function collectSharedFontGlyphs(
    document: DefaultTreeAdapterMap["document"],
    output: SharedFontGlyphs,
): void {
    function visit(node: HtmlNode): void {
        if ("tagName" in node) {
            const group = node.attrs.find(
                (attribute) => attribute.name === "data-stalux-font-group",
            )?.value as SharedFontGroup | undefined;
            if (group === "header" || group === "footer") {
                collectBodyText(node, output[group]);
                return;
            }
        }
        if ("childNodes" in node) for (const child of node.childNodes) visit(child);
    }
    visit(document);
}

export function collectInlineStyles(document: HtmlNode): DefaultTreeAdapterMap["element"][] {
    const styles: DefaultTreeAdapterMap["element"][] = [];
    function visit(node: HtmlNode) {
        if ("tagName" in node) {
            if (node.tagName === "template") return;
            if (node.tagName === "style") styles.push(node);
        }
        if ("childNodes" in node) for (const child of node.childNodes) visit(child);
    }
    visit(document);
    return styles;
}

function styleText(style: DefaultTreeAdapterMap["element"]): string {
    return style.childNodes.map((node) => ("value" in node ? node.value : "")).join("");
}

function partitionDeferredGlyphs(
    glyphs: Set<string>,
    later: Set<string>,
    excludedChars: ReadonlySet<string>,
): void {
    for (const char of later) {
        if (glyphs.has(char) || excludedChars.has(char)) later.delete(char);
    }
    if (later.size < 128) {
        for (const char of later) glyphs.add(char);
        later.clear();
    }
}

export function collectPageGlyphs(
    document: DefaultTreeAdapterMap["document"],
    { linkedStylesheetText, extraChars }: { linkedStylesheetText: string; extraChars: string },
    excludedChars: ReadonlySet<string>,
    splitLater: boolean,
) {
    const body = findBody(document);
    if (!body) return;

    const glyphs = new Set<string>();
    addGlyphs(RESERVED_GLYPHS, glyphs);
    addGlyphs(extraChars, glyphs);
    addGlyphs(linkedStylesheetText, glyphs);
    const styles = collectInlineStyles(document).map((node) => ({ node, text: styleText(node) }));
    for (const { text } of styles) addGlyphs(cssGeneratedText(text), glyphs);
    const later = splitLater ? new Set<string>() : undefined;
    collectBodyText(body, glyphs, true, later);
    if (later) partitionDeferredGlyphs(glyphs, later, excludedChars);
    for (const char of excludedChars) glyphs.delete(char);
    // Keep runtime digits available even when the shell subset does not contain them.
    addGlyphs(RESERVED_GLYPHS, glyphs);
    return { glyphs, later, styles };
}
