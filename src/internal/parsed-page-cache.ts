import { type DefaultTreeAdapterMap, parse } from "parse5";

type HtmlDocument = DefaultTreeAdapterMap["document"];

interface ParsedPage {
    html: string;
    document: HtmlDocument;
}

function estimatedRetention(html: string, remaining: number): number {
    // Account for text and a conservative per-token object/location allowance.
    // This is an admission estimate, not a claim about the JS heap size.
    let weight = 2 * html.length + 1024;
    if (weight > remaining) return weight;
    for (let index = html.indexOf("<"); index !== -1; index = html.indexOf("<", index + 1)) {
        weight += 384;
        if (weight > remaining) break;
    }
    return weight;
}

/** A once-consumed, build-local handoff between font scanning and HTML postprocessing. */
export function createParsedPageCache(budget = 96 * 1024 * 1024) {
    let remaining = budget;
    const pages = new Map<string, ParsedPage>();
    return {
        parse(entry: string, html: string): HtmlDocument {
            const existing = pages.get(entry);
            if (existing?.html === html) return existing.document;
            const weight = estimatedRetention(html, remaining);
            if (weight > remaining) return parse(html);
            const document = parse(html, { sourceCodeLocationInfo: true });
            remaining -= weight;
            pages.set(entry, { html, document });
            return document;
        },
        take(entry: string): ParsedPage | undefined {
            const page = pages.get(entry);
            pages.delete(entry);
            return page;
        },
    };
}
