import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parse } from "parse5";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCodeFontStyles } from "../src/internal/code-font-styles";
import { createHtmlMutationEmitter } from "../src/internal/html-output";

const face =
    '@font-face{font-family:"Google Sans Code-abc123";src:url("/_astro/fonts/code.woff2");font-style:normal;}';
const variable = ':root{--font-code:"Google Sans Code-abc123",monospace;}';
const base = '@property --stalux-bg-choice{syntax:"<integer>";inherits:false;initial-value:1}';
const href = "/_astro/base/s.css";

function page(attributes = "", parent = "") {
    return `<!doctype html><html><head>${parent}<link rel="stylesheet" href="${href}"${attributes}><style>${face}${variable}</style></head><body><p>Code</p></body></html>`;
}

describe("shared code font styles", () => {
    let directory: string;
    let output: string;
    let cache: string;

    beforeEach(async () => {
        directory = await mkdtemp(path.join(tmpdir(), "stalux-code-style-"));
        output = path.join(directory, "dist");
        cache = path.join(directory, "cache");
        await Bun.write(path.join(output, href.slice(1)), base);
    });

    afterEach(async () => {
        await rm(directory, { recursive: true, force: true });
    });

    it("reuses the base CSS request and restores the content-addressed asset on a clean output", async () => {
        const input = page();
        const document = parse(input, { sourceCodeLocationInfo: true });
        const emit = createHtmlMutationEmitter(input, document);
        const deps = new Set<string>();
        const hash = await createCodeFontStyles(output, cache).move(document, deps);
        expect(hash).toMatch(/^[a-f\d]{12}$/u);
        expect(deps).toEqual(new Set([path.join(output, href.slice(1))]));
        const link = `/_astro/${hash}/s.css`;
        const file = path.join(output, link.slice(1));
        const family = `Google Sans Code-${Bun.SHA256.hash(face.replaceAll("Google Sans Code-abc123", "Google Sans Code"), "hex").slice(0, 12)}`;
        const expected = `${base}\n${face.replaceAll("Google Sans Code-abc123", family)}`;
        expect(emit()).toBe(
            input
                .replace(href, link)
                .replace(face, "")
                .replaceAll("Google Sans Code-abc123", family),
        );
        expect(await Bun.file(file).text()).toBe(expected);
        const alternate = parse(
            input.replaceAll("Google Sans Code-abc123", "Google Sans Code-123abc"),
        );
        expect(await createCodeFontStyles(output, cache).move(alternate, new Set())).toBe(hash);
        await Bun.file(file).delete();
        expect(await createCodeFontStyles(output, cache).restore(hash ?? "")).toBe(true);
        expect(await Bun.file(file).text()).toBe(expected);
    });

    it("keeps inline font declarations when stylesheets are gated or integrity protected", async () => {
        const styles = createCodeFontStyles(output, cache);
        for (const input of [
            page(' media="print"'),
            page(' integrity="sha256-example"'),
            page("", '<meta http-equiv="Content-Security-Policy" content="style-src self">'),
            page().replace("/_astro/fonts/code.woff2", "./example.woff2"),
        ]) {
            const document = parse(input, { sourceCodeLocationInfo: true });
            const emit = createHtmlMutationEmitter(input, document);
            expect(await styles.move(document, new Set())).toBeUndefined();
            expect(emit()).toBe(input);
        }
    });
});
