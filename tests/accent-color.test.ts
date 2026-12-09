import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { defineStaluxConfig } from "../src/config";
import { siteSchema } from "../src/schemas/config";
import { ACCENT_PRESETS, type AccentPreset, getAccentColorStyle } from "../src/utils/accent-color";
import { getSiteData } from "../src/utils/config-utils";

const site = { title: "Site", description: "Description", url: "https://example.com" };
const author = { name: "Author", bio: "Biography", avatar: "/avatar.png" };
interface SiteInput {
    accentPreset?: string;
    accentColor?: string;
}

// Follow the same config → collection → layout-token path as a consumer.
function render(input: SiteInput) {
    const config = defineStaluxConfig({
        settings: {
            author,
            site: {
                ...site,
                ...input,
                accentPreset: input.accentPreset as AccentPreset | undefined,
            },
        },
    });
    const data = siteSchema.parse({ ...config.settings.site, id: "site" });
    const resolved = getSiteData([{ id: "site", data }] as Parameters<typeof getSiteData>[0]);
    return { preset: resolved.accentPreset, css: getAccentColorStyle(resolved.accentPreset) };
}

function luminance(hex: string): number {
    const linear = (i: number) => {
        const value = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}
function contrast(a: string, b: string): number {
    const x = luminance(a);
    const y = luminance(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe("dark accent presets", () => {
    it("keeps the stock gold and the existing myblog violet exactly", () => {
        expect(render({}).css).toContain("--stalux-accent-color: #ffd76a");
        expect(render({ accentColor: "#cDbBfF" })).toEqual(render({ accentPreset: "violet" }));
        expect(render({ accentPreset: "violet" }).css).toContain(
            "--stalux-accent-rgb: 205 187 255",
        );
    });

    it.each(Object.entries(ACCENT_PRESETS))("renders only the static %s swatch", (name, hex) => {
        const { preset, css } = render({ accentPreset: name });
        expect(preset).toBe(name);
        expect(css).toContain(`--accent-text: ${hex.toLowerCase()}`);
        expect(css).toContain(`--stalux-accent-color: ${hex.toLowerCase()}`);
        expect(css).toContain("--accent-50p:");
        expect(render({ accentColor: hex }).css).toBe(css);
        // #444 is a stress surface, brighter than the canvas and opaque quote/details tint.
        for (const surface of ["#202020", "#444444"]) {
            expect(contrast(hex, surface)).toBeGreaterThanOrEqual(4.5);
            expect(contrast("#BBBBBB", surface)).toBeGreaterThanOrEqual(4.5);
        }
        // Even the unmixed swatch has ample contrast with ink on a bright chip.
        expect(contrast("#121212", hex)).toBeGreaterThanOrEqual(7);
    });

    it.each([
        ["#AA0004", "coral"],
        ["#A60000", "coral"],
        ["#EAB308", "amber"],
        ["#276D4A", "jade"],
        ["#3388DD", "sky"],
        ["#777777", "amber"],
    ])("migrates legacy %s to %s", (hex, preset) => {
        expect(render({ accentColor: hex }).preset).toBe(preset);
    });

    it("prefers a named preset over a valid legacy input", () => {
        expect(render({ accentPreset: "jade", accentColor: "#CDBBFF" }).preset).toBe("jade");
    });

    it.each(["#FF0000", "light", "navy", "toString", "__proto__", ""])(
        "rejects unsupported preset %s, including bypassed configuration validation",
        (input) => {
            expect(() => render({ accentPreset: input })).toThrow();
            expect(() => getAccentColorStyle(input as AccentPreset)).toThrow();
        },
    );

    it("gives prose links a non-color cue and preserves fenced-code colors", () => {
        const prose = readFileSync(new URL("../src/styles/content.css", import.meta.url), "utf8");
        const link = prose.match(/\.stalux-prose a \{(?<rules>[^}]+)\}/u)?.groups?.rules;
        expect(link).toContain("text-decoration-line: underline");
        expect(link).toContain("text-decoration-color: currentColor");
        expect(prose).toMatch(/\.stalux-prose pre code \{\s*color: inherit/u);
    });
});
