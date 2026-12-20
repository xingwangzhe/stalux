import { expect, it } from "vitest";
import { formatUnicodeRange, sortGlyphs } from "../src/internal/unicode-range";

it("sorts distinct glyphs by code point without changing the source set", () => {
    const glyphs = new Set(["𠀀", "\uE000", "a", "a", "\0"]);
    expect(sortGlyphs(glyphs)).toEqual(["\0", "a", "\uE000", "𠀀"]);
    expect([...glyphs]).toEqual(["𠀀", "\uE000", "a", "\0"]);
});

it("serializes CSS across BMP and supplementary boundaries", () => {
    expect(formatUnicodeRange([])).toBe("");
    expect(formatUnicodeRange(["\0", "\uFFFF", "\u{10000}", "\u{10FFFF}"])).toBe(
        "U+0000,U+FFFF-10000,U+10FFFF",
    );
});
