import path from "node:path";

import { describe, expect, it } from "vitest";

import { createViteAliases } from "../src/internal/vite-aliases";

describe("consumer Vite aliases", () => {
    it("resolves runtime cache helpers used by injected routes", () => {
        const sourceDirectory = path.resolve("node_modules/@xingwangzhe/stalux/src");

        expect(createViteAliases(sourceDirectory)["@internal"]).toBe(
            path.join(sourceDirectory, "internal"),
        );
    });
});

it("applies theme layouts and lets the site override a theme component", () => {
    const aliases = createViteAliases(
        "/theme/src",
        "/site",
        {
            layouts: { PostLayout: "./article.astro" },
            components: { Navs: "./navigation.astro", Author: "./author.astro" },
        },
        { Navs: "./site-nav.astro" },
    );

    expect(aliases["@layouts/PostLayout.astro"]).toBe("/site/article.astro");
    expect(aliases["@components/stalux/layout/navs.astro"]).toBe("/site/site-nav.astro");
    expect(aliases["@components/stalux/common/author.astro"]).toBe("/site/author.astro");
    expect(aliases["@stalux/component/Navs"]).toBe("/site/site-nav.astro");
});

it("loads a reusable layout from the consumer's installed theme package", async () => {
    const { mkdir, mkdtemp, rm, writeFile } = await import("node:fs/promises");
    const root = await mkdtemp(path.resolve("node_modules", ".stalux-theme-"));
    try {
        const directory = path.join(root, "node_modules", "example-theme");
        await mkdir(directory, { recursive: true });
        await writeFile(
            path.join(directory, "package.json"),
            JSON.stringify({
                name: "example-theme",
                exports: { "./shell": "./Shell.astro" },
            }),
        );
        await writeFile(path.join(directory, "Shell.astro"), "<slot />");
        const aliases = createViteAliases("/core/src", root, {
            layouts: { Layout: "example-theme/shell" },
        });
        expect(aliases["@layouts/Stalux.astro"]).toBe(path.join(directory, "Shell.astro"));
    } finally {
        await rm(root, { recursive: true, force: true });
    }
});
