import { type Declaration, generate, parse, type Selector, walk } from "css-tree";
import { type DefaultTreeAdapterMap, html } from "parse5";

type Element = DefaultTreeAdapterMap["element"];
type AssetPlan =
    | {
          eligible: true;
          svgBytes: Uint8Array;
          replacement: { tagName: "img"; attributes: Record<string, string> };
      }
    | {
          eligible: false;
          reason: "not-generated" | "dimensions" | "markup" | "stylesheet" | "label";
      };

const tokens = (text: string) => new Set(text.trim().split(/\s+/u));
const SVG_ELEMENTS = tokens(`
    svg g defs symbol style title desc text tspan path rect circle ellipse line polyline polygon
    marker linearGradient radialGradient stop clipPath mask filter feDropShadow fedropshadow
`);
const ROOT_ATTRIBUTES = tokens(`
    id class style role aria-label aria-labelledby aria-description aria-describedby aria-roledescription
    viewBox preserveAspectRatio width height data-stalux-offscreen-svg
`);
const SVG_ATTRIBUTES = tokens(`
    id class style role aria-label aria-labelledby aria-description aria-describedby aria-roledescription
    viewBox preserveAspectRatio width height x y dx dy x1 y1 x2 y2 cx cy r rx ry d points transform
    name textLength lengthAdjust vector-effect gradientUnits gradientTransform offset
    markerUnits markerWidth markerHeight orient refX refY clipPathUnits maskUnits maskContentUnits
    filterUnits primitiveUnits stdDeviation flood-color flood-opacity
    fill fill-rule fill-opacity stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin
    stroke-miterlimit stroke-dasharray stroke-dashoffset clip-rule clip-path mask filter
    opacity marker-start marker-mid marker-end stop-color stop-opacity text-anchor font-family
    font-size font-weight font-style dominant-baseline alignment-baseline
`);
const STATIC_PROPERTIES = tokens(`
    fill fill-rule fill-opacity stroke stroke-width stroke-opacity stroke-linecap stroke-linejoin
    stroke-miterlimit stroke-dasharray stroke-dashoffset clip-rule clip-path mask filter
    opacity marker-start marker-mid marker-end stop-color stop-opacity text-anchor font-family
    font-size font-weight font-style dominant-baseline alignment-baseline
    align-items aspect-ratio background background-color border border-radius box-shadow
    color content-visibility cursor display dy height justify-content margin max-width overflow
    padding pointer-events position text-align vertical-align width z-index --mermaid-font-family
`);
const PAINT_REFERENCES = new Map([
    ["fill", ["linearGradient", "radialGradient"]],
    ["stroke", ["linearGradient", "radialGradient"]],
    ["filter", ["filter"]],
    ["clip-path", ["clipPath"]],
    ["mask", ["mask"]],
    ["marker-start", ["marker"]],
    ["marker-mid", ["marker"]],
    ["marker-end", ["marker"]],
]);
const VALUE_FUNCTIONS = tokens("rgb rgba hsl hsla drop-shadow");
const FONT_FAMILIES = new Set([
    "trebuchet ms",
    "verdana",
    "arial",
    "sans-serif",
    "serif",
    "monospace",
]);
const ANIMATION_RULES = new Map([
    ["edge-animation-slow", "dash 50s linear infinite"],
    ["edge-animation-fast", "dash 20s linear infinite"],
]);
const INERT_KEYFRAMES = new Set([
    "@keyframes edge-animation-frame{from{stroke-dashoffset:0}}",
    "@keyframes dash{to{stroke-dashoffset:0}}",
]);
const DIAGRAM_ID = /^satteri-mermaid-[\w-]+$/u;
const IDENTIFIER = /^[\w-]+$/u;
const DECIMAL = /^\d+(?:\.\d+)?$/u;
const VIEW_BOX = /^-?\d+(?:\.\d+)?(?:(?:\s*,\s*|\s+)-?\d+(?:\.\d+)?){3}$/u;
// biome-ignore lint/suspicious/noControlCharactersInRegex: XML 1.0 permits tab, LF, and CR.
const XML_CHAR = /^[\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]*$/u;
const attr = (element: Element, name: string) =>
    element.attrs.find((item) => item.name === name)?.value;
const isElement = (node: DefaultTreeAdapterMap["node"] | null | undefined): node is Element =>
    node !== null && node !== undefined && "tagName" in node;
const isText = (
    node: DefaultTreeAdapterMap["node"] | undefined,
): node is DefaultTreeAdapterMap["textNode"] => node?.nodeName === "#text" && "value" in node;

function css(text: string, context: "stylesheet" | "declarationList" | "value") {
    if (text.includes("\\")) throw new Error("CSS escapes are outside the supported subset");
    return parse(text, {
        context,
        parseCustomProperty: true,
        onParseError(error) {
            throw error;
        },
    });
}

function safeValue(property: string, value: Declaration["value"], ids: Map<string, Element>) {
    if (property === "font-family" || property === "--mermaid-font-family") {
        return generate(value)
            .split(",")
            .every((family) =>
                FONT_FAMILIES.has(
                    family
                        .trim()
                        .replace(/^["']|["']$/gu, "")
                        .toLowerCase(),
                ),
            );
    }
    let safe = true;
    walk(value, (node) => {
        if (node.type === "Url") {
            const target = ids.get(node.value.slice(1));
            safe &&=
                /^#[\w-]+$/u.test(node.value) &&
                target !== undefined &&
                PAINT_REFERENCES.get(property)?.includes(target.tagName) === true;
        } else if (node.type === "Function") {
            safe &&= VALUE_FUNCTIONS.has(node.name);
        } else if (node.type === "Identifier") {
            safe &&=
                !/^(?:context-fill|context-stroke|currentcolor|inherit|unset|revert|revert-layer)$/iu.test(
                    node.name,
                );
        } else if (node.type === "Dimension") {
            safe &&= node.unit === "px" || node.unit === "pt" || node.unit === "em";
        } else {
            safe &&= /^(?:Value|Number|Percentage|Hash|Operator|Ratio)$/u.test(node.type);
        }
    });
    return safe;
}

function safeDeclaration(node: Declaration, ids: Map<string, Element>) {
    return STATIC_PROPERTIES.has(node.property) && safeValue(node.property, node.value, ids);
}

function safeSelector(selector: Selector, id: string) {
    const scope = selector.children.first;
    if (scope?.type !== "IdSelector" || scope.name !== id) return false;
    const parts = selector.children.toArray().slice(1);
    if (parts.length > 0 && parts[0]?.type !== "Combinator") return false;
    // The renderer emits this inert custom-property rule. :root cannot be a descendant.
    if (generate(selector) === `#${id} :root`) return true;
    return parts.every((part) => {
        if (part.type === "Combinator") return part.name === " " || part.name === ">";
        if (part.type === "AttributeSelector") {
            return (
                ["id", "class", "data-look"].includes(part.name.name) &&
                part.matcher === "=" &&
                !part.flags &&
                (part.value?.type === "String" || part.value?.type === "Identifier")
            );
        }
        return (
            (part.type === "ClassSelector" ||
                part.type === "IdSelector" ||
                part.type === "TypeSelector") &&
            IDENTIFIER.test(part.name)
        );
    });
}

interface Diagram {
    elements: Element[];
    ids: Map<string, Element>;
    classes: Set<string>;
}

function safeRuleDeclaration(node: Declaration, selector: string, id: string, diagram: Diagram) {
    if (node.property === "animation") {
        return [...ANIMATION_RULES].some(
            ([name, value]) =>
                selector === `#${id} .${name}` &&
                !diagram.classes.has(name) &&
                generate(node.value) === value,
        );
    }
    if (
        selector === `#${id} .node .label-icon path` &&
        !diagram.classes.has("label-icon") &&
        ["fill:currentColor", "stroke:revert", "stroke-width:revert"].includes(generate(node))
    )
        return true;
    return safeDeclaration(node, diagram.ids);
}

function safeStylesheet(text: string, id: string, diagram: Diagram) {
    const sheet = css(text, "stylesheet");
    if (sheet.type !== "StyleSheet") return false;
    const rootPaint = new Set<string>();
    for (const rule of sheet.children) {
        if (rule.type === "Atrule" && INERT_KEYFRAMES.has(generate(rule))) continue;
        if (rule.type !== "Rule" || rule.prelude.type !== "SelectorList") return false;
        const selectors = rule.prelude.children.toArray();
        if (
            !selectors.every(
                (selector) => selector.type === "Selector" && safeSelector(selector, id),
            )
        )
            return false;
        const selectorText = generate(rule.prelude);
        const appliesToRoot = selectors.some(
            (part) => part.type === "Selector" && part.children.size === 1,
        );
        const safe = rule.block.children.toArray().every((declaration) => {
            if (
                declaration.type !== "Declaration" ||
                !safeRuleDeclaration(declaration, selectorText, id, diagram)
            )
                return false;
            if (!appliesToRoot) return true;
            rootPaint.add(declaration.property);
            return (
                ["font-family", "font-size", "fill", "color"].includes(declaration.property) &&
                (declaration.property !== "font-size" ||
                    /^\d+(?:\.\d+)?px$/u.test(generate(declaration.value)))
            );
        });
        if (!safe) return false;
    }
    // A tail left by combineMermaidStyles has no base font and paint rule.
    return ["font-family", "font-size", "fill"].every((property) => rootPaint.has(property));
}

function safeAttribute(
    { name, prefix, namespace, value }: Element["attrs"][number],
    root: boolean,
) {
    if (!XML_CHAR.test(value)) return false;
    if (root && namespace === html.NS.XMLNS) {
        return (
            (name === "xmlns" && !prefix && value === html.NS.SVG) ||
            (name === "xlink" && prefix === "xmlns" && value === html.NS.XLINK)
        );
    }
    if (prefix || namespace) return false;
    if (name === "role") return root && ["graphics-document document", "img"].includes(value);
    return root
        ? ROOT_ATTRIBUTES.has(name)
        : SVG_ATTRIBUTES.has(name) || /^data-[a-z0-9-]+$/u.test(name);
}

function readDiagram(root: Element): Diagram | undefined {
    const diagram: Diagram = { elements: [], ids: new Map(), classes: new Set() };
    function visit(node: Element, depth: number): boolean {
        if (
            depth > 64 ||
            node.namespaceURI !== html.NS.SVG ||
            !SVG_ELEMENTS.has(node.tagName) ||
            (depth > 0 && node.tagName === "svg") ||
            !node.attrs.every((attribute) => safeAttribute(attribute, depth === 0))
        )
            return false;
        const id = attr(node, "id");
        if (id !== undefined) {
            if (!IDENTIFIER.test(id) || diagram.ids.has(id)) return false;
            diagram.ids.set(id, node);
        }
        const classes = tokens(attr(node, "class") ?? "");
        if ([...classes].some((name) => /^(?:clickable|edge-animation-)/u.test(name))) return false;
        for (const name of classes) diagram.classes.add(name);
        diagram.elements.push(node);
        const textOnly = ["style", "title", "desc"].includes(node.tagName);
        return node.childNodes.every((child) =>
            isText(child)
                ? XML_CHAR.test(child.value)
                : !textOnly && isElement(child) && visit(child, depth + 1),
        );
    }
    return visit(root, 0) ? diagram : undefined;
}

function diagramDimensions(svg: Element) {
    const viewBox = attr(svg, "viewBox")?.trim() ?? "";
    if (!VIEW_BOX.test(viewBox)) return;
    const bounds = viewBox.split(/[\s,]+/u);
    if (!bounds.every((value) => Number.isFinite(Number(value)))) return;
    const [, , boxWidth = "", boxHeight = ""] = bounds;
    if (Number(boxWidth) <= 0 || Number(boxHeight) <= 0) return;
    const explicitWidth = attr(svg, "width");
    const width = explicitWidth ?? boxWidth;
    const height = attr(svg, "height") ?? boxHeight;
    if (
        ![width, height].every(
            (value) => DECIMAL.test(value) && Number(value) > 0 && Number.isFinite(Number(value)),
        ) ||
        Number(width) / Number(height) !== Number(boxWidth) / Number(boxHeight)
    )
        return;
    return { width, height, ratio: `${boxWidth}/${boxHeight}`, explicitWidth };
}

function imageLayout(svg: Element, declarations: Map<string, string>) {
    const dimensions = diagramDimensions(svg);
    if (!dimensions) return;
    const { width, height, ratio, explicitWidth } = dimensions;
    const allowed: Record<string, string[]> = {
        width: ["100%", `${width}px`],
        height: ["auto"],
        "max-width": [`${width}px`],
        "aspect-ratio": [ratio],
        display: ["block"],
        "content-visibility": ["auto"],
        "background-color": ["transparent"],
    };
    if ([...declarations].some(([property, value]) => !allowed[property]?.includes(value))) return;
    const imageWidth = declarations.get("width") ?? (explicitWidth ? `${width}px` : undefined);
    const cap = declarations.get("max-width");
    if (!imageWidth || (imageWidth === "100%" && !cap)) return;
    const attributes: Record<string, string> = {};
    if (/^\d+$/u.test(width) && /^\d+$/u.test(height)) Object.assign(attributes, { width, height });
    // Neutralize the article's image defaults and reserve the SVG's exact aspect ratio.
    attributes.style =
        `display:block;width:${imageWidth};height:auto;max-width:${cap ?? "none"};` +
        `aspect-ratio:${ratio};margin:0;border-radius:0;box-shadow:none;transition:none`;
    if (declarations.has("content-visibility")) attributes.style += ";content-visibility:auto";
    return attributes;
}

function elementText(node: Element | undefined) {
    return (
        node?.childNodes
            .filter(isText)
            .map((child) => child.value)
            .join("")
            .trim()
            .replace(/\s+/gu, " ") ?? ""
    );
}

function accessibleText(svg: Element, ids: Map<string, Element>, kind: "label" | "description") {
    const references = attr(svg, kind === "label" ? "aria-labelledby" : "aria-describedby");
    if (references !== undefined) {
        const labels = [...tokens(references)].map((id) => ids.get(id));
        if (
            !labels.every(
                (label) => label && ["title", "desc"].includes(label.tagName) && elementText(label),
            )
        )
            return;
        return labels.map(elementText).join(" ");
    }
    const fallback = kind === "label" ? "title" : "desc";
    const child = svg.childNodes.filter(isElement).find((node) => node.tagName === fallback);
    return attr(svg, `aria-${kind}`)?.trim() || elementText(child);
}

function svgXml(node: Element) {
    const escapeText = (value: string) =>
        value
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll("\r", "&#13;");
    const attributes = node.attrs
        .map(
            ({ name, prefix, value }) =>
                ` ${prefix ? `${prefix}:` : ""}${name}="${escapeText(value)
                    .replaceAll('"', "&quot;")
                    .replaceAll("\n", "&#10;")
                    .replaceAll("\t", "&#9;")}"`,
        )
        .join("");
    const namespace =
        node.tagName === "svg" && attr(node, "xmlns") === undefined
            ? ` xmlns="${html.NS.SVG}"`
            : "";
    const children: string = node.childNodes
        .map((child) => {
            if (isElement(child)) return svgXml(child);
            return isText(child) ? escapeText(child.value) : "";
        })
        .join("");
    // parse5 omits this HTML foreign-content adjustment. XML is case-sensitive.
    const tag = node.tagName === "fedropshadow" ? "feDropShadow" : node.tagName;
    return `<${tag}${namespace}${attributes}>${children}</${tag}>`;
}

function readLayoutStyles(svg: Element, id: string, diagram: Diagram) {
    const styles = diagram.elements.filter((element) => element.tagName === "style");
    const [style] = styles;
    const [content] = style?.childNodes ?? [];
    if (
        styles.length !== 1 ||
        style?.parentNode !== svg ||
        style.attrs.length > 0 ||
        style.childNodes.length !== 1 ||
        !isText(content)
    )
        return;

    const rootLayout = new Map<string, string>();
    try {
        if (!safeStylesheet(content.value, id, diagram)) return;
        const safe = diagram.elements.every(
            (element) =>
                safePresentationAttributes(element, diagram.ids) &&
                safeInlineStyle(element, diagram.ids, element === svg ? rootLayout : undefined),
        );
        if (!safe) return;
    } catch {
        return;
    }
    return rootLayout;
}

function safeInlineStyle(
    element: Element,
    ids: Map<string, Element>,
    layout?: Map<string, string>,
) {
    const declarations = css(attr(element, "style") ?? "", "declarationList");
    if (declarations.type !== "DeclarationList") return false;
    return declarations.children.toArray().every((node) => {
        if (node.type !== "Declaration" || !safeDeclaration(node, ids)) return false;
        if (!layout) return true;
        if (node.important || layout.has(node.property)) return false;
        layout.set(node.property, generate(node.value));
        return true;
    });
}

function safePresentationAttributes(element: Element, ids: Map<string, Element>) {
    return element.attrs.every(({ name, value }) => {
        if (!STATIC_PROPERTIES.has(name)) return true;
        const parsed = css(value, "value");
        return parsed.type === "Value" && safeValue(name, parsed, ids);
    });
}

function isGenerated(svg: Element) {
    const parent = svg.parentNode;
    if (
        svg.tagName !== "svg" ||
        !isElement(parent) ||
        parent.namespaceURI !== html.NS.HTML ||
        parent.tagName !== "div" ||
        parent.childNodes.filter(isElement).length !== 1
    )
        return false;
    const contained = attr(parent, "data-stalux-mermaid-box") === "";
    const host = contained ? parent.parentNode : parent;
    return (
        isElement(host) &&
        host.namespaceURI === html.NS.HTML &&
        host.tagName === "div" &&
        host.childNodes.filter(isElement).length === 1 &&
        attr(host, "data-mermaid-ssg") === "true"
    );
}

/**
 * Plan a replacement for the renderer's own SVG. Feed it the original
 * diagram before sharing styles for best coverage. The caller owns the
 * asset URL, the existing wrapper, and checking for page-level overrides.
 */
export function planMermaidAsset(svg: Element): AssetPlan {
    const id = attr(svg, "id");
    if (!(id && DIAGRAM_ID.test(id) && isGenerated(svg)))
        return { eligible: false, reason: "not-generated" };

    const diagram = readDiagram(svg);
    if (!diagram) return { eligible: false, reason: "markup" };
    const rootLayout = readLayoutStyles(svg, id, diagram);
    if (!rootLayout) return { eligible: false, reason: "stylesheet" };

    const attributes = imageLayout(svg, rootLayout);
    if (!attributes) return { eligible: false, reason: "dimensions" };
    const label = accessibleText(svg, diagram.ids, "label");
    const description = accessibleText(svg, diagram.ids, "description");
    if (label === undefined || description === undefined)
        return { eligible: false, reason: "label" };
    const kind = attr(svg, "aria-roledescription")?.replace(/-v\d+$/u, "");
    Object.assign(attributes, {
        id,
        alt: label || (kind ? `Mermaid ${kind} diagram` : "Mermaid diagram"),
    });
    if (description) attributes["aria-description"] = description;
    const title = svg.childNodes.filter(isElement).find((node) => node.tagName === "title");
    if (title) attributes.title = elementText(title);
    const className = attr(svg, "class");
    if (className !== undefined) attributes.class = className;
    if (attr(svg, "data-stalux-offscreen-svg") === "") attributes["data-stalux-offscreen-svg"] = "";
    return {
        eligible: true,
        svgBytes: new TextEncoder().encode(svgXml(svg)),
        replacement: { tagName: "img", attributes },
    };
}
