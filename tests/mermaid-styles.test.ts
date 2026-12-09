import { parse } from "parse5";
import { expect, it } from "vitest";
import { createHtmlMutationEmitter } from "../src/internal/html-output";
import { combineMermaidStyles } from "../src/internal/mermaid-styles";

const diagram = (n: number, css: string, wrapper = "true") =>
    `<div data-mermaid-ssg="${wrapper}"><svg id="satteri-mermaid-${n}"><style>${css}</style><text>图 ${n}</text></svg></div>`;

it("merges equivalent generated CSS without rewriting declarations, SVG IDs, or text", () => {
    const css = (n: number) =>
        `#satteri-mermaid-${n} .node {fill:url(#shared);stroke:black;font-size:20px;stroke-opacity:0.8} #satteri-mermaid-${n} .label{color:white}`;
    const source = diagram(1, css(1)) + diagram(2, css(2));
    const doc = parse(source, { sourceCodeLocationInfo: true });
    const emit = createHtmlMutationEmitter(source, doc);
    expect(combineMermaidStyles(doc)).toBeGreaterThan(0);
    const output = emit();
    expect(output).toContain(":is(#satteri-mermaid-1,#satteri-mermaid-2) .node");
    expect(output).toContain("url(#shared)");
    expect(output).toContain('id="satteri-mermaid-2"');
    expect(output).toContain("<text>图 2</text>");
    expect(output.match(/stroke-opacity/gu)?.length).toBe(1);
});

it("leaves custom styles and runs separated by author styles alone", () => {
    const css = (n: number) => `#satteri-mermaid-${n}{fill:red}`;
    const source =
        diagram(1, css(1), "false") +
        diagram(2, css(2)) +
        "<style>svg{fill:blue}</style>" +
        diagram(3, css(3));
    const doc = parse(source, { sourceCodeLocationInfo: true });
    expect(combineMermaidStyles(doc)).toBe(0);
});
