import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { nativeMarkdownPlugin } from "../src/internal/native-markdown";

describe("native Markdown package resolution", () => {
    const src = resolve("src") + "/";
    const importer = src + "plugins/feature-flags.ts";
    const hook = nativeMarkdownPlugin(src).resolveId;
    function lookup(id: string, from: string, ssr: boolean) {
        if (typeof hook !== "function") throw new Error("Missing Vite resolver");
        return Reflect.apply(hook, {}, [id, from, { ssr }]);
    }
    it.each(["satteri", "@astrojs/markdown-satteri"])(
        "leaves %s at its installed server entry",
        (id) => {
            expect(lookup(id, importer, true)).toEqual({
                id: Bun.resolveSync(id, src),
                external: true,
            });
            expect(lookup(id, importer, false)).toBeUndefined();
            expect(lookup(id, resolve("consumer/src/post.ts"), true)).toBeUndefined();
        },
    );
    it("does not redirect unrelated imports or package subpaths", () => {
        expect(lookup("satteri/other", importer, true)).toBeUndefined();
        expect(lookup("marked", importer, true)).toBeUndefined();
    });
});
