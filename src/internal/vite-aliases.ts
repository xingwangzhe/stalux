import path from "node:path";

import type { ComponentOverrideMap } from "../config";
import type { StaluxTheme } from "../theme";
import { STALUX_COMPONENTS, type StaluxComponentKey } from "./override";

export function createViteAliases(
    srcDir: string,
    root = srcDir,
    theme: StaluxTheme = {},
    components: ComponentOverrideMap = {},
): Record<string, string> {
    const aliases: Record<string, string> = {};
    const resolveEntry = (entry: string) =>
        entry.startsWith(".") || path.isAbsolute(entry)
            ? path.resolve(root, entry)
            : Bun.resolveSync(entry, root);
    for (const [key, entry] of Object.entries(theme.layouts ?? {})) {
        aliases[`@layouts/${key === "Layout" ? "Stalux" : key}.astro`] = resolveEntry(entry);
    }
    for (const [key, entry] of Object.entries({ ...theme.components, ...components })) {
        const target = resolveEntry(entry);
        aliases[`@components/stalux/${STALUX_COMPONENTS[key as StaluxComponentKey]}`] = target;
        aliases[`@stalux/component/${key}`] = target;
    }
    return {
        ...aliases,
        "@components": path.resolve(srcDir, "components"),
        "@assets": path.resolve(srcDir, "assets"),
        "@layouts": path.resolve(srcDir, "layouts"),
        "@scripts": path.resolve(srcDir, "scripts"),
        "@styles": path.resolve(srcDir, "styles"),
        "@utils": path.resolve(srcDir, "utils"),
        "@i18n": path.resolve(srcDir, "i18n"),
        "@plugins": path.resolve(srcDir, "plugins"),
        "@schemas": path.resolve(srcDir, "schemas"),
        "@internal": path.resolve(srcDir, "internal"),
    };
}
