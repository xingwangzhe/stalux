import type { Plugin } from "vite";

// Keep native bindings next to their platform packages. When a consumer uses
// isolated installs Vite cannot externalize these imports from the app root.
export function nativeMarkdownPlugin(srcDir: string): Plugin {
    return {
        name: "stalux:native-markdown",
        apply: "build",
        enforce: "pre",
        resolveId(id, importer, options) {
            if (!(options.ssr && importer?.startsWith(srcDir))) return;
            if (id !== "satteri" && id !== "@astrojs/markdown-satteri") return;
            return { id: Bun.resolveSync(id, srcDir), external: true };
        },
    };
}
