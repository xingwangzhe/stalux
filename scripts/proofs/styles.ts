import { deepStrictEqual, match, ok, strictEqual, throws } from "node:assert/strict";
import { $ } from "bun";
import { styleNames } from "../../src/internal/style-names.generated.ts";
import {
    ACCENT_PRESETS,
    type AccentPreset,
    getAccentColorStyle,
    resolveAccentPreset,
} from "../../src/utils/accent-color.ts";
import { productionStyleName } from "../../src/utils/style-name.ts";

// Finite domain: current generated dictionaries and preset swatches, before HTML
// postprocessing. No claims about third-party selectors, arbitrary legacy RGB,
// cascade, browser rendering or contrast against arbitrary background images.
const names = Object.values(styleNames).flatMap((table) => Object.entries(table));
function checkNames(entries: [string, string][]) {
    const all = entries.flat();
    strictEqual(new Set(all).size, all.length, "ambiguous source or alias");
}

const percentages = [90, 85, 80, 70, 60, 50, 40, 30, 20];
function checkStyle(css: string, hex: string, compact: boolean) {
    const rgb = [...Buffer.from(hex.slice(1), "hex")].join(" ");
    const expected = [
        `--stalux-accent-color: ${hex.toLowerCase()}`,
        `--stalux-accent-rgb: ${rgb}`,
        `--accent-text: ${hex.toLowerCase()}`,
    ];
    for (const percentage of percentages) {
        const key = `--accent-${percentage}p`;
        const alias = styleNames.variables[key];
        ok(alias, key);
        expected.push(
            `${compact ? alias : key}: rgb(${rgb} / 0.${String(percentage).replace(/0$/u, "")})`,
        );
    }
    deepStrictEqual(css.split("; "), expected);
}

const presets = Object.keys(ACCENT_PRESETS) as AccentPreset[];
function verify(compact: boolean) {
    checkNames(names);
    for (const [key, alias] of names) {
        match(alias, key.startsWith("--") ? /^--s[a-z0-9]+$/u : /^[sk][a-z0-9]+$/u);
        strictEqual(productionStyleName(key), compact ? alias : key);
        strictEqual(productionStyleName(alias), alias);
    }
    strictEqual(resolveAccentPreset(), "amber");
    for (const preset of presets) {
        const hex = ACCENT_PRESETS[preset];
        match(hex, /^#[a-fA-F0-9]{6}$/u);
        strictEqual(resolveAccentPreset(preset), preset);
        strictEqual(resolveAccentPreset(undefined, hex), preset);
        checkStyle(getAccentColorStyle(preset), hex, compact);
    }
    throws(
        () =>
            checkNames([
                ["a", "s0"],
                ["b", "s0"],
            ]),
        /ambiguous source or alias/u,
    );
    const mutant = getAccentColorStyle().replace(" / 0.9)", " / 0.1)");
    throws(() => checkStyle(mutant, ACCENT_PRESETS.amber, compact), { code: "ERR_ASSERTION" });
    console.log({
        compact,
        names: names.length,
        presets: presets.length,
        alphaCases: percentages.length * presets.length,
        rejectedMutants: 2,
    });
}

if (Bun.argv[2] === "--compact") verify(true);
else {
    verify(false);
    await $`${process.execPath} --define __STALUX_COMPACT_STYLES__:true ${import.meta.path} --compact`;
}
