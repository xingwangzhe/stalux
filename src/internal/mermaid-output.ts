import path from "node:path";
import type { DefaultTreeAdapterMap } from "parse5";
import { html } from "parse5";
import { planMermaidAsset } from "./mermaid-assets";

const filenameFor = (svg: Uint8Array) =>
    `mermaid-${new Bun.CryptoHasher("sha256").update(svg).digest("hex").slice(0, 24)}.svg`;

export function createMermaidOutput(outDir: string, cacheDir: string) {
    const cache = path.join(cacheDir, "stalux-mermaid");
    const writes = new Map<string, Promise<boolean>>();
    async function emit(filename: string, input?: Uint8Array): Promise<boolean> {
        if (input) await Bun.write(path.join(cache, filename), input);
        let writing = writes.get(filename);
        if (!writing) {
            writing = (async () => {
                const cached = Bun.file(path.join(cache, filename));
                if (!(await cached.exists())) return false;
                const svg = await cached.bytes();
                if (filenameFor(svg) !== filename) return false;
                await Bun.write(path.join(outDir, "_astro", filename), svg);
                return true;
            })();
            writes.set(filename, writing);
        }
        const ok = await writing;
        if (!ok) writes.delete(filename);
        return ok;
    }

    return {
        async restore(filenames: readonly string[]): Promise<boolean> {
            return (await Promise.all(filenames.map((filename) => emit(filename)))).every(Boolean);
        },
        async externalize(document: DefaultTreeAdapterMap["document"]): Promise<string[]> {
            const saved: string[] = [];
            const candidates: DefaultTreeAdapterMap["element"][] = [];
            function visit(node: DefaultTreeAdapterMap["node"]) {
                if ("tagName" in node) {
                    if (node.tagName === "template" || node.tagName === "noscript") return;
                    if (node.tagName === "svg") {
                        candidates.push(node);
                        return;
                    }
                }
                if ("childNodes" in node) for (const child of node.childNodes) visit(child);
            }
            visit(document);
            for (const node of candidates) {
                const result = planMermaidAsset(node);
                if (!result.eligible) continue;
                const filename = filenameFor(result.svgBytes);
                if (!(await emit(filename, result.svgBytes))) continue;
                saved.push(filename);
                node.nodeName = "img";
                node.tagName = "img";
                node.namespaceURI = html.NS.HTML;
                node.attrs = Object.entries({
                    ...result.replacement.attributes,
                    src: `/_astro/${filename}`,
                    loading: "lazy",
                    decoding: "async",
                }).map(([name, value]) => ({ name, value }));
                node.childNodes = [];
            }
            return saved;
        },
    };
}
