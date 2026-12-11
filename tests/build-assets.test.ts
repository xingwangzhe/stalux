import { describe, expect, it } from "vitest";

import { findMissingAssetReferences } from "../scripts/verify-build-utils.ts";

describe("generated asset references", () => {
    it("reports a generated file that references a missing Astro asset", () => {
        const missing = findMissingAssetReferences(
            new Map([
                ["index.html", '<link href="/_astro/orama.css">'],
                ["_astro/app.js", 'import "/_astro/chunk.js"'],
            ]),
            new Set(["/_astro/chunk.js"]),
        );

        expect(missing).toEqual(["index.html -> /_astro/orama.css"]);
    });

    it("ignores displayed code examples and copy-button data", () => {
        expect(
            findMissingAssetReferences(
                new Map([
                    [
                        "post.html",
                        // biome-ignore lint/suspicious/noTemplateCurlyInString: displayed code keeps its literal interpolation.
                        '<pre>&lt;img src="/_astro/pattern-${index}.svg"&gt;</pre><button data-code="/_astro/example.js"></button>',
                    ],
                ]),
                new Set(),
            ),
        ).toEqual([]);
    });

    it("deduplicates repeated missing references", () => {
        const missing = findMissingAssetReferences(
            new Map([
                [
                    "index.html",
                    '<link href="/_astro/missing.css"><link href="/_astro/missing.css">',
                ],
            ]),
            new Set(),
        );

        expect(missing).toEqual(["index.html -> /_astro/missing.css"]);
    });

    it("does not accept a directory with merely a matching name prefix", () => {
        const missing = findMissingAssetReferences(
            new Map([
                [
                    "index.html",
                    '<link href="/_astro/font"><link href="/_astro/fonts/deep/body.woff2">',
                ],
            ]),
            new Set(["/_astro/fonts/deep/body.woff2"]),
        );
        expect(missing).toEqual(["index.html -> /_astro/font"]);
    });

    it("accepts an asset directory prefix when generated files exist below it", () => {
        const missing = findMissingAssetReferences(
            new Map([
                ["index.html", '<style>@font-face{src:url("/_astro/fonts/body.woff2")}</style>'],
            ]),
            new Set(["/_astro/fonts/body.woff2"]),
        );

        expect(missing).toEqual([]);
    });

    it("validates the stylesheet itself inside a content-hashed directory", () => {
        const missing = findMissingAssetReferences(
            new Map([
                ["index.html", '<link href="/_astro/oldhash0/s.css">'],
                ["posts/index.html", '<link href="/_astro/newhash0/s.css">'],
            ]),
            new Set(["/_astro/oldhash0/font.woff2", "/_astro/newhash0/s.css"]),
        );

        expect(missing).toEqual(["index.html -> /_astro/oldhash0/s.css"]);
    });
});
