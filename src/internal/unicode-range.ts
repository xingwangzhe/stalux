/** Sets collected by the font scanner contain one code point per glyph. */
export function sortGlyphs(glyphs: ReadonlySet<string>): string[] {
    return [...glyphs].sort((a, b) => (a.codePointAt(0) as number) - (b.codePointAt(0) as number));
}

function hex(point: number): string {
    return point.toString(16).toUpperCase().padStart(4, "0");
}

function formatRange(start: number, end: number): string {
    return start === end ? `U+${hex(start)}` : `U+${hex(start)}-${hex(end)}`;
}

/** Emit CSS unicode-range descriptors from the strictly increasing output of sortGlyphs. */
export function formatUnicodeRange(chars: readonly string[]): string {
    const [first] = chars;
    if (first === undefined) return "";
    let start = first.codePointAt(0) as number;
    let end = start;
    const ranges: string[] = [];
    for (let i = 1; i < chars.length; i++) {
        const point = (chars[i] as string).codePointAt(0) as number;
        if (point !== end + 1) {
            ranges.push(formatRange(start, end));
            start = point;
        }
        end = point;
    }
    ranges.push(formatRange(start, end));
    return ranges.join(",");
}
