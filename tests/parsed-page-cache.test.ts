import { parse, serialize } from "parse5";
import { expect, it } from "vitest";
import { collectSharedFontGlyphs, createSharedFontGlyphs } from "../src/internal/font-slices";
import { createParsedPageCache } from "../src/internal/parsed-page-cache";

const html =
    '<header data-stalux-font-group="header">实&#27979;<span hidden>藏</span></header>' +
    "<main><template><header>样本</header></template><svg><text>正文</text></svg></main>";

it("shares the same location-aware HTML parse without changing glyphs, structure or offsets", () => {
    const cache = createParsedPageCache(8192);
    const document = cache.parse("index.html", html);
    const expected = parse(html, { sourceCodeLocationInfo: true });
    const oldGlyphs = createSharedFontGlyphs();
    const newGlyphs = createSharedFontGlyphs();
    collectSharedFontGlyphs(parse(html), oldGlyphs);
    collectSharedFontGlyphs(document, newGlyphs);
    expect(newGlyphs).toEqual(oldGlyphs);
    expect(serialize(document)).toBe(serialize(expected));
    expect(cache.parse("index.html", html)).toBe(document);
    expect(cache.take("index.html")).toEqual({ html, document });
    expect(cache.take("index.html")).toBeUndefined();
});

it("falls back to a temporary tree when the handoff budget runs out", () => {
    const cache = createParsedPageCache(8192);
    cache.parse("first.html", html);
    const second = cache.parse("second.html", html);
    expect(serialize(second)).toBe(serialize(parse(html)));
    expect(cache.take("first.html")).toBeDefined();
    expect(cache.take("second.html")).toBeUndefined();
    expect(cache.take("index.html")).toBeUndefined();
});
