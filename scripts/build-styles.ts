import { watch } from "node:fs";
import path from "node:path";
import { transform } from "lightningcss";
import { createGenerator } from "unocss";
import { modernCssTargets } from "../src/internal/modern-css.ts";
import {
    featureStateClasses,
    nativeFeatures,
    type StyleFeature,
    styleFeatures,
} from "../src/styles/features.ts";
import { shortcutsByFeature } from "../src/styles/shortcuts.ts";
import unoConfig from "../uno.config.ts";

const root = Bun.fileURLToPath(new URL("../", import.meta.url));
const styleRoot = path.join(root, "src", "styles");
const layers = "@layer theme, base, components, utilities;";

async function compile(sources: readonly string[], suffix: string, utilities = "") {
    const output = path.join(styleRoot, `generated${suffix}.css`);
    const native = await Promise.all(
        sources.map((source) => Bun.file(path.join(styleRoot, source)).text()),
    );
    const input = [suffix === "-waline" ? "" : layers, utilities, ...native].join("\n");
    const { code } = transform({
        filename: output,
        code: Buffer.from(input),
        minify: true,
        targets: modernCssTargets,
    });
    const css = code.toString();
    if (/@(apply|tailwind|unocss)\b/u.test(css))
        throw new Error(`Uncompiled directive in ${output}`);
    const file = Bun.file(output);
    if (!(await file.exists()) || (await file.text()) !== css) await Bun.write(file, css);
    console.log(`[styles] generated${suffix}.css: ${code.byteLength} bytes`);
}

async function compileAll() {
    const uno = await createGenerator(unoConfig);
    for (const feature of Object.keys(styleFeatures) as StyleFeature[]) {
        const { sources, suffix } = styleFeatures[feature];
        const names = [
            ...Object.entries(shortcutsByFeature[feature])
                .filter(([, utilities]) => utilities)
                .map(([name]) => name),
            ...featureStateClasses(feature),
        ];
        const { css, matched } = await uno.generate(new Set(names), { preflights: false });
        for (const name of names)
            if (!matched.has(name)) throw new Error(`Unmatched UnoCSS rule in ${feature}: ${name}`);
        await compile(sources, suffix, css);
    }
    for (const { sources, suffix } of nativeFeatures) await compile(sources, suffix);
}

await compileAll();
if (Bun.argv.includes("--watch")) {
    let timer: ReturnType<typeof setTimeout>;
    let running = false;
    let pending = false;
    async function rebuild() {
        if (running) {
            pending = true;
            return;
        }
        running = true;
        try {
            await compileAll();
        } catch (error) {
            console.error(error);
        } finally {
            running = false;
            if (pending) {
                pending = false;
                void rebuild();
            }
        }
    }
    const changed = () => {
        clearTimeout(timer);
        timer = setTimeout(() => void rebuild(), 150);
    };
    watch(`${root}src`, { recursive: true }, (_event, filename) => {
        if (
            !filename ||
            /(?:^|[/\\])generated(?:-|\.)/u.test(filename) ||
            !/\.(astro|css|ts)$/u.test(filename)
        )
            return;
        changed();
    });
    watch(`${root}uno.config.ts`, changed);
}
