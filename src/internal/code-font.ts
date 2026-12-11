import { FontSubsetter } from "@xingwangzhe/cjk-font-split-native";
import type { AstroIntegrationLogger } from "astro";

const stockNormal = "562401d47ae9f953a8a6b4a6138d6886e9f98dd8d1018f73065e72fc07066f22";

// The stock Google Sans Code normal face has this cmap. The digest guard keeps custom
// faces and future replacements on the full font until their coverage is known.
const coverage = `20-7e a0-ac ae-107 10a-113 116-11b 11e-123 126-12b 12e-133 136-14d
150-155 158-15b 15e-165 168-16b 16e-17f 181 18a 18f 198-199 1a0-1a1 1af-1b0 1b3-1b4
1c4-1cc 1ea-1eb 1f8-1f9 1fc-1fd 218-21b 237 253 257 259 2bb-2bc 2c6-2c7 2d8-2dd
300-304 306-30c 312 31b 323 326-329 1e44-1e45 1e62-1e63 1e80-1e85 1e9e 1ea0-1ef9
2013-2014 2018-201a 201c-201e 2022 2026 2032-2033 2039-203a 2044 2074 20ab-20ac
2122 2190-2193 21d2 21e6-21e9 2212 2215 2237 2264-2265 2318 2325 2500-25a1
25aa-25ac 25b2 25ba 25bc 25c4 25c6 25c9-25cc 25cf 25d9 fffd`;

const commonRanges = [
    "20-7e",
    "a0-ff",
    "300-329",
    "2013-2026",
    "2190-2193",
    "21d2",
    "2264-2265",
    "2500-2503",
    "2514",
    "251c",
    "2588",
    "2591",
    "25b2",
] as const;

function codePoints(range: string): number[] {
    const [first = 0, last = first] = range.split("-").map((hex) => Number.parseInt(hex, 16));
    return Array.from({ length: last - first + 1 }, (_, offset) => first + offset);
}

function unicodeRanges(points: Iterable<number>): [string, ...string[]] | undefined {
    const runs: [number, number][] = [];
    for (const point of points) {
        const last = runs.at(-1);
        if (last && last[1] + 1 === point) last[1] = point;
        else runs.push([point, point]);
    }
    const [first, ...rest] = runs.map(([start, end]) =>
        start === end ? `U+${start.toString(16)}` : `U+${start.toString(16)}-${end.toString(16)}`,
    );
    return first ? [first, ...rest] : undefined;
}

interface CodeFontVariant {
    weight: string;
    style: "normal";
    src: [string];
    unicodeRange?: [string, ...string[]] | undefined;
}

export async function codeFontVariants(
    path: string,
    cacheDir: string,
    logger: Pick<AstroIntegrationLogger, "warn">,
): Promise<CodeFontVariant[]> {
    const original: CodeFontVariant = { weight: "100 900", style: "normal", src: [path] };
    const bytes = Buffer.from(await Bun.file(path).bytes());
    if (Bun.SHA256.hash(bytes, "hex") !== stockNormal) return [original];

    const covered = coverage.split(/\s+/u).flatMap(codePoints);
    const common = new Set(commonRanges.flatMap(codePoints));
    const commonPoints = covered.filter((point) => common.has(point));
    const commonText = commonPoints.map((point) => String.fromCodePoint(point)).join("");
    let subset: Awaited<ReturnType<FontSubsetter["subsetAsync"]>>;
    try {
        subset = await new FontSubsetter(bytes).subsetAsync(commonText, cacheDir);
    } catch (error) {
        logger.warn(`Code font subsetting failed: ${String(error)}`);
        return [original];
    }
    if (subset.bytes >= bytes.length) return [original];

    // Keep the Unicode ranges disjoint so optional loading cannot request both faces
    // while rendering text composed exclusively of common characters.
    return [
        {
            ...original,
            unicodeRange: unicodeRanges(covered.filter((point) => !common.has(point))),
        },
        {
            ...original,
            src: [subset.path],
            unicodeRange: unicodeRanges(commonPoints),
        },
    ];
}
