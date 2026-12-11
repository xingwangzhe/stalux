import { type DefaultTreeAdapterMap, parseFragment, serializeOuter } from "parse5";
import { expect, it } from "vitest";
import { planMermaidAsset } from "../src/internal/mermaid-assets";

const id = "satteri-mermaid-1";
const baseStyle = `#${id}{font-family:"trebuchet ms",verdana,arial,sans-serif;font-size:16px;fill:#ccc}`;
const dimensions = 'viewBox="-10 0 320 180" width="320" height="180"';
const decode = new TextDecoder();

function diagram({
    attrs = dimensions,
    stylesheet = baseStyle,
    body = "<text>示例</text>",
    ssg = "true",
}: {
    attrs?: string;
    stylesheet?: string;
    body?: string;
    ssg?: string;
} = {}) {
    const fragment = parseFragment(
        `<div class="mermaid" data-mermaid-ssg="${ssg}"><svg id="${id}" ${attrs}><style>${stylesheet}</style>${body}</svg></div>`,
    );
    const [host] = fragment.childNodes;
    if (!(host && "tagName" in host)) throw new Error("Missing Mermaid wrapper");
    const svg = host.childNodes.find(
        (child): child is DefaultTreeAdapterMap["element"] =>
            "tagName" in child && child.tagName === "svg",
    );
    if (!svg) throw new Error("Missing SVG fixture");
    return svg;
}

it("describes an image with the original dimensions and label, and leaves the input reversible", () => {
    const stylesheet = `${baseStyle}#${id} rect{fill:url(#paint)}`;
    const svg = diagram({
        attrs: `${dimensions} aria-labelledby="diagram-title" aria-label="Other label"
            aria-describedby="diagram-desc" class="flowchart" style="background-color:transparent"`,
        stylesheet,
        body: `<title id="diagram-title">构建 &amp; 部署</title><desc id="diagram-desc">Two stages</desc>
            <defs><linearGradient id="paint"><stop offset="0" stop-color="#123456"/></linearGradient></defs>
            <rect width="12" height="8"/><text>&lt;b&gt;中文 &amp; SVG&lt;/b&gt;</text>`,
    });
    const before = serializeOuter(svg);
    const plan = planMermaidAsset(svg);
    expect(plan.eligible).toBe(true);
    if (!plan.eligible) throw new Error(plan.reason);

    expect(plan.replacement).toMatchObject({
        tagName: "img",
        attributes: {
            id,
            class: "flowchart",
            alt: "构建 & 部署",
            title: "构建 & 部署",
            "aria-description": "Two stages",
            width: "320",
            height: "180",
        },
    });
    expect(plan.replacement.attributes.style).toContain("width:320px;height:auto");
    const xml = decode.decode(plan.svgBytes);
    expect(xml).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(xml).toContain(dimensions);
    expect(xml).toContain("background-color:transparent");
    expect(xml).toContain(`<style>${stylesheet}</style>`);
    expect(xml).toContain('<linearGradient id="paint">');
    expect(xml).toContain("<text>&lt;b&gt;中文 &amp; SVG&lt;/b&gt;</text>");
    expect(serializeOuter(svg)).toBe(before);
    expect(planMermaidAsset(svg)).toEqual(plan);
});

it("keeps the fractional responsive box, canonical filter spelling and inert renderer CSS", () => {
    const stylesheet = `${baseStyle}@keyframes dash{to{stroke-dashoffset:0}}
        #${id} .edge-animation-fast{animation:dash 20s linear infinite}
        #${id} :root{--mermaid-font-family:"trebuchet ms",verdana,arial,sans-serif}`;
    const svg = diagram({
        attrs: `xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
            aria-roledescription="flowchart-v2" viewBox="0 0 302.75 1091" data-stalux-offscreen-svg
            style="width:100%;display:block;max-width:302.75px;background-color:transparent;content-visibility:auto;aspect-ratio:302.75/1091"`,
        stylesheet,
        body: `<defs><filter id="shadow"><fedropshadow dx="1" stdDeviation="2"/></filter></defs>
            <rect width="20" height="9" stroke-width="1pt" filter="url(#shadow)"/>`,
    });
    const plan = planMermaidAsset(svg);
    expect(plan.eligible).toBe(true);
    if (!plan.eligible) throw new Error(plan.reason);
    expect(plan.replacement.attributes).toMatchObject({
        alt: "Mermaid flowchart diagram",
        "data-stalux-offscreen-svg": "",
    });
    expect(plan.replacement.attributes.style).toBe(
        "display:block;width:100%;height:auto;max-width:302.75px;aspect-ratio:302.75/1091;" +
            "margin:0;border-radius:0;box-shadow:none;transition:none;content-visibility:auto",
    );
    const xml = decode.decode(plan.svgBytes);
    expect(xml.match(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/gu)).toHaveLength(1);
    expect(xml).toContain('xmlns:xlink="http://www.w3.org/1999/xlink"');
    expect(xml).toContain('<feDropShadow dx="1" stdDeviation="2"></feDropShadow>');
    expect(xml).toContain('stroke-width="1pt" filter="url(#shadow)"');
    expect(xml).toContain(`<style>${stylesheet}</style>`);
});

it.each([
    ["SVG link", '<a href="/article"><text>Open</text></a>'],
    ["external image", '<image href="https://example.invalid/image.svg"/>'],
    ["linked gradient", '<linearGradient xlink:href="/paint.svg#gradient"/>'],
    ["external filter image", '<filter><feImage href="/image.svg"/></filter>'],
    ["script element", "<script>void 0</script>"],
    ["event attribute", '<text onClick="void 0">Label</text>'],
    ["SMIL animation", '<animate attributeName="opacity" from="0" to="1"/>'],
    ["animated generated edge", '<path class="edge-animation-fast" d="M 0 0 L 1 1"/>'],
    ["HTML label", "<foreignObject><div><span>Label</span></div></foreignObject>"],
    ["foreign namespace", '<g xmlns="https://example.invalid/ns"><text>Label</text></g>'],
    ["document base URL", '<g xml:base="https://example.invalid/"><path d="M 0 0"/></g>'],
    ["duplicate ID", '<g id="same"></g><g id="same"></g>'],
])("leaves markup inline for %s", (_, body) => {
    expect(planMermaidAsset(diagram({ body }))).toEqual({ eligible: false, reason: "markup" });
});

it.each([
    ["shared stylesheet leader", `:is(#${id},#satteri-mermaid-2){fill:#ccc}`],
    ["shared stylesheet tail", `#${id} rect{fill:#ccc}`],
    ["CSS import", `@import "https://example.invalid/x.css";${baseStyle}`],
    ["font face", `@font-face{font-family:Arial;src:url("/font.woff2")}${baseStyle}`],
    ["outside font family", `${baseStyle}#${id} text{font-family:SiteFont}`],
    ["external CSS value", `${baseStyle}#${id} text{fill:url(//example.invalid/a.svg#p)}`],
    ["unknown local reference", `${baseStyle}#${id} text{fill:url(#outside)}`],
    ["obfuscated fetch function", `${baseStyle}#${id} text{fill:u\\72l(/a.svg#p)}`],
    ["image constructor", `${baseStyle}#${id} text{background:image-set("/a.svg" 1x)}`],
    ["ambient CSS variable", `${baseStyle}#${id} text{fill:var(--ambient)}`],
    ["interactive selector", `${baseStyle}#${id} text:hover{fill:red}`],
    ["animation declaration", `${baseStyle}#${id} text{animation:dash 20s linear infinite}`],
    ["CSS transition", `${baseStyle}#${id} text{transition:fill 1s}`],
])("leaves a diagram inline for %s", (_, stylesheet) => {
    expect(planMermaidAsset(diagram({ stylesheet }))).toEqual({
        eligible: false,
        reason: "stylesheet",
    });
});

it.each([
    '<text fill="url(/a.svg#p)">Label</text>',
    '<text style="filter:url(https://example.invalid/a.svg#p)">Label</text>',
    '<text fill="url(&#35;bad)">Label</text><g id="bad"></g>',
])("checks CSS-bearing attributes as well as stylesheets", (body) => {
    expect(planMermaidAsset(diagram({ body }))).toEqual({
        eligible: false,
        reason: "stylesheet",
    });
});

it("leaves unsupported sizing, outside labels and non-generated SVGs inline", () => {
    expect(planMermaidAsset(diagram({ attrs: 'viewBox="0 0 0 20"' }))).toEqual({
        eligible: false,
        reason: "dimensions",
    });
    expect(planMermaidAsset(diagram({ attrs: `${dimensions} aria-labelledby="outside"` }))).toEqual(
        {
            eligible: false,
            reason: "label",
        },
    );
    expect(planMermaidAsset(diagram({ ssg: "false" }))).toEqual({
        eligible: false,
        reason: "not-generated",
    });
});
