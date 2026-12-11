import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { parse } from "parse5";
import { expect, it } from "vitest";
import { createHtmlMutationEmitter } from "../src/internal/html-output";
import { createMermaidOutput } from "../src/internal/mermaid-output";

it("emits and restores the same standalone diagram from an incremental page build", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "stalux-mermaid-output-"));
    try {
        const cache = path.join(root, "cache");
        const before =
            '<!doctype html><html><head><title>Diagram</title></head><body><div class="mermaid" data-mermaid-ssg="true"><svg id="satteri-mermaid-1" viewBox="0 0 320 180" width="320" height="180"><style>#satteri-mermaid-1{font-family:Arial;font-size:16px;fill:#ccc}</style><text>Example</text></svg></div></body></html>';
        const document = parse(before, { sourceCodeLocationInfo: true });
        const emit = createHtmlMutationEmitter(before, document);
        const first = path.join(root, "first");
        const [filename] = await createMermaidOutput(first, cache).externalize(document);
        expect(filename).toMatch(/^mermaid-[a-f0-9]{24}\.svg$/u);
        if (!filename) throw new Error("Diagram was not emitted");
        const after = emit();
        expect(after).toContain(`src="/_astro/${filename}" loading="lazy"`);
        expect(after).not.toContain("<svg");
        const original = await Bun.file(path.join(first, "_astro", filename)).text();
        expect(original).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
        const second = path.join(root, "second");
        expect(await createMermaidOutput(second, cache).restore([filename])).toBe(true);
        expect(await Bun.file(path.join(second, "_astro", filename)).text()).toBe(original);
        await writeFile(path.join(cache, "stalux-mermaid", filename), "incomplete");
        expect(await createMermaidOutput(path.join(root, "third"), cache).restore([filename])).toBe(
            false,
        );
    } finally {
        await rm(root, { recursive: true, force: true });
    }
});
