import { productionStyleName } from "./style-name.ts";

/** These swatches are for ink on dark surfaces, not general-purpose CSS colors. */
export const ACCENT_PRESETS = {
    amber: "#FFD76A",
    coral: "#FFA4A0",
    jade: "#83DFB1",
    sky: "#87CFFF",
    violet: "#CDBBFF",
} as const;

export type AccentPreset = keyof typeof ACCENT_PRESETS;
const DEFAULT_ACCENT_PRESET: AccentPreset = "amber";
const OPACITIES = [90, 85, 80, 70, 60, 50, 40, 30, 20] as const;

function channels(hex: string): [number, number, number] {
    const byte = (offset: number) => Number.parseInt(hex.slice(offset, offset + 2), 16);
    return [byte(1), byte(3), byte(5)];
}

/** Preserve hue instead of brightness: a dark green should still map to jade. */
function hue(hex: string): number | undefined {
    const [r, g, b] = channels(hex);
    const max = Math.max(r, g, b);
    const range = max - Math.min(r, g, b);
    if (range < 12) return undefined;
    let sector = 4 + (r - g) / range;
    if (max === r) sector = (g - b) / range;
    else if (max === g) sector = 2 + (b - r) / range;
    return (sector * 60 + 360) % 360;
}

export function resolveAccentPreset(preset?: AccentPreset, legacyHex?: string): AccentPreset {
    if (preset !== undefined) {
        if (!Object.hasOwn(ACCENT_PRESETS, preset))
            throw new Error(`Invalid Stalux accent preset: ${preset}`);
        return preset;
    }
    if (legacyHex === undefined) return DEFAULT_ACCENT_PRESET;
    if (!/^#[\da-fA-F]{6}$/u.test(legacyHex))
        throw new Error("Invalid legacy Stalux accent color; expected #RRGGBB");
    const target = hue(legacyHex);
    if (target === undefined) return DEFAULT_ACCENT_PRESET;
    let nearest: AccentPreset = DEFAULT_ACCENT_PRESET;
    let distance = Number.POSITIVE_INFINITY;
    for (const name of Object.keys(ACCENT_PRESETS) as AccentPreset[]) {
        const gap = Math.abs(target - (hue(ACCENT_PRESETS[name]) ?? 0));
        const arc = Math.min(gap, 360 - gap);
        if (arc < distance) {
            nearest = name;
            distance = arc;
        }
    }
    return nearest;
}

/** Build once into the static document; no visitor preference or hydration script. */
export function getAccentColorStyle(preset: AccentPreset = DEFAULT_ACCENT_PRESET): string {
    const color = ACCENT_PRESETS[resolveAccentPreset(preset)].toLowerCase();
    const rgb = channels(color).join(" ");
    return [
        `--stalux-accent-color: ${color}`,
        `--stalux-accent-rgb: ${rgb}`,
        `--accent-text: ${color}`,
        ...OPACITIES.map(
            (opacity) =>
                `${productionStyleName(`--accent-${opacity}p`)}: rgb(${rgb} / ${opacity / 100})`,
        ),
    ].join("; ");
}
