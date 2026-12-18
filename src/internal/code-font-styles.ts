import { mkdir, rename } from "node:fs/promises";
import path from "node:path";
import type { DefaultTreeAdapterMap } from "parse5";

type HeadChild = DefaultTreeAdapterMap["childNode"];
type Element = DefaultTreeAdapterMap["element"];

const stylesheet = /^\/_astro\/[\w-]+\.css$/u;
const assetHash = /^[\w-]{10}$/u;
const fontFaces =
    /^(?:@font-face\{font-family:"Google Sans Code-[a-f\d]+(?: fallback: [^"]+)?"[^}]*\})+/u;
const hashOf = (css: string) =>
    Buffer.from(Bun.SHA256.hash(css, "hex"), "hex").toString("base64url").slice(0, 10);

function isElement(node: HeadChild): node is Element {
    return "tagName" in node;
}

const attribute = (node: Element, name: string) => node.attrs.find((item) => item.name === name);

/** Add Astro's repeated code-font rules to the theme stylesheet already requested by the page. */
export function createCodeFontStyles(outDir: string, cacheDir: string) {
    const styles = new Map<string, Promise<string | undefined>>();
    const variants = new Map<string, Promise<string | undefined>>();
    const assets = new Map<string, Promise<boolean>>();
    const outputPath = (hash: string) => path.join(outDir, "_astro", `${hash}.css`);
    const cachePath = (hash: string) => path.join(cacheDir, `${hash}.css`);

    async function restore(hash: string): Promise<boolean> {
        if (!assetHash.test(hash)) return false;
        let pending = assets.get(hash);
        if (!pending) {
            pending = (async () => {
                const css = await Bun.file(cachePath(hash))
                    .text()
                    .catch(() => undefined);
                if (!css || hashOf(css) !== hash) return false;
                const existing = Bun.file(outputPath(hash));
                if ((await existing.exists()) && (await existing.text()) !== css)
                    throw new Error(`CSS hash collision: ${hash}`);
                await Bun.write(outputPath(hash), css);
                return true;
            })();
            assets.set(hash, pending);
        }
        const valid = await pending;
        if (!valid && assets.get(hash) === pending) assets.delete(hash);
        return valid;
    }

    async function emit(base: string, css: string, faces: string) {
        const key = `${base}\0${faces}`;
        let pending = variants.get(key);
        if (!pending) {
            pending = (async () => {
                const combined = `${css}\n${faces}`;
                const hash = hashOf(combined);
                if (await restore(hash)) return hash;
                await mkdir(cacheDir, { recursive: true });
                const target = cachePath(hash);
                const temporary = `${target}.${crypto.randomUUID()}.tmp`;
                await Bun.write(temporary, combined);
                await rename(temporary, target);
                return (await restore(hash)) ? hash : undefined;
            })();
            variants.set(key, pending);
        }
        return pending;
    }

    async function move(
        document: DefaultTreeAdapterMap["document"],
        dependencies: Set<string>,
    ): Promise<string | undefined> {
        const root = document.childNodes.find(
            (node): node is Element => isElement(node) && node.tagName === "html",
        );
        const head = root?.childNodes.find(
            (node): node is Element => isElement(node) && node.tagName === "head",
        );
        if (!head) return;
        const elements = head.childNodes.filter(isElement);
        if (
            elements.some(
                (node) =>
                    node.tagName === "meta" &&
                    attribute(node, "http-equiv")?.value.toLowerCase() ===
                        "content-security-policy",
            )
        )
            return;
        const style = elements.find(
            (node) =>
                node.tagName === "style" &&
                node.attrs.length === 0 &&
                node.childNodes.some(
                    (child) => "value" in child && child.value.includes("--font-code:"),
                ),
        );
        const text = style?.childNodes[0];
        if (!(text && "value" in text)) return;
        const faces = fontFaces.exec(text.value)?.[0];
        if (!(faces && text.value.slice(faces.length).startsWith(":root{--font-code:"))) return;
        if (
            [...faces.matchAll(/url\(([^)]*)\)/gu)].some(
                ([, url]) => !/^"\/_astro\/fonts\/[\w.-]+"$/u.test(url ?? ""),
            )
        )
            return;
        const name = /^@font-face\{font-family:"(Google Sans Code-[a-f\d]+)"/u.exec(faces)?.[1];
        if (!name) return;
        // Astro derives its family name from local paths. Key the shared asset to
        // the font rules and font URLs so identical CSS survives checkout moves.
        const family = `Google Sans Code-${Bun.SHA256.hash(faces.replaceAll(name, "Google Sans Code"), "hex").slice(0, 12)}`;

        for (const node of elements) {
            if (
                node.tagName !== "link" ||
                attribute(node, "rel")?.value !== "stylesheet" ||
                ["integrity", "media", "nonce", "disabled"].some((name) => attribute(node, name))
            )
                continue;
            const link = attribute(node, "href");
            if (!(link && stylesheet.test(link.value))) continue;
            const source = path.join(outDir, link.value.slice(1));
            let css = styles.get(source);
            if (!css) {
                css = Bun.file(source)
                    .text()
                    .catch(() => undefined);
                styles.set(source, css);
            }
            const content = await css;
            if (!content?.includes("@property --stalux-bg-choice{")) continue;
            const hash = await emit(source, content, faces.replaceAll(name, family));
            if (!hash) return;
            dependencies.add(source);
            link.value = `/_astro/${hash}.css`;
            text.value = text.value.slice(faces.length).replaceAll(name, family);
            for (const node of elements) {
                if (node.tagName !== "style" || !attribute(node, "data-stalux-page-font")) continue;
                for (const child of node.childNodes)
                    if ("value" in child) child.value = child.value.replaceAll(name, family);
            }
            return hash;
        }
        return undefined;
    }

    return { move, restore };
}
