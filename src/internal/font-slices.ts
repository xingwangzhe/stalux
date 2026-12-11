import { styleNames } from "./style-names.generated.ts";
/**
 * Build-time CJK font subsetting engine.
 *
 * LXGW WenKai uses shared subsets for the persistent header and footer, then
 * one content-addressed subset per rendered page for the remaining glyphs.
 * Only the independent Google Sans Code font uses Astro's local Fonts API.
 *
 * Astro's local provider reads font files from disk (`readFile`), so no
 * network access is involved at build time — identical behavior on GitHub
 * Actions and CN mirrors. Page subset cache is emitted to `node_modules/.astro/`
 * so it stays out of the repo and out of `dist/fonts`.
 *
 * Output layout:
 *   node_modules/.astro/stalux-page-fonts/
 *     page-{hash}.woff2          — page-specific content-addressed CJK subset
 *     shared-header/footer-*.woff2 — persistent shell glyph subsets
 */

import { rename, unlink } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { FontSubsetter } from "@xingwangzhe/cjk-font-split-native";
import type { AstroIntegrationLogger } from "astro";
import {
    type DefaultTreeAdapterMap,
    defaultTreeAdapter,
    html as htmlNamespaces,
    parse,
    serialize,
} from "parse5";
import { forEachBounded } from "./bounded-tasks";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Full font input path (relative to project root or package) */
const FONT_INPUT = "src/assets/fonts/LXGWWenKai-Regular.woff2";

/** Code font input paths (variable fonts, registered as-is, no slicing) */
const CODE_FONT_INPUT = "src/assets/fonts/GoogleSansCode.woff2";
const CODE_FONT_ITALIC_INPUT = "src/assets/fonts/GoogleSansCode-Italic.woff2";

/**
 * Characters always reserved in every page subset, regardless of page content.
 *
 * Digits are extracted from rendered text nodes, so any number produced at
 * runtime (clock, counters, dates, values injected by client scripts) or
 * carried only in attributes would fall outside the subset and render as
 * fallback glyphs — a visible "font splitting" bug. Reserving 0-9 costs
 * ~10 glyphs per page and makes digit rendering unconditional.
 */
export const RESERVED_GLYPHS = "0123456789";

const preparedFonts = new WeakMap<Buffer, FontSubsetter>();

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface FontInputs {
    fontBuffer: Buffer;
    fontPath: string;
    /** Absolute path to the code font woff2 */
    codeNormal: string;
    /** Absolute path to the code italic woff2, if present */
    codeItalic?: string | undefined;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Locate a font file: project root → stalux package → this package. */
async function findFont(projectRoot: string, rel: string): Promise<string | undefined> {
    const candidates = [
        resolve(projectRoot, rel),
        resolve(projectRoot, "node_modules", "@xingwangzhe", "stalux", rel),
        resolve(dirname(Bun.fileURLToPath(import.meta.url)), "..", "..", rel),
    ];
    for (const candidate of candidates) if (await Bun.file(candidate).exists()) return candidate;
    return undefined;
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

/**
 * Resolve the body-font source for native shell/page subsetting and code fonts for
 * Astro's local provider. Returns `null` when a required font is missing so
 * the caller can skip font injection (pages fall back to system fonts).
 *
 * Called from the `astro:config:setup` hook before `updateConfig({ fonts })`.
 */
export async function resolveFontInputs(
    projectRoot: string,
    logger: AstroIntegrationLogger,
): Promise<FontInputs | null> {
    const started = performance.now();
    logger.debug("locating font inputs");
    // 1. Locate fonts (check project root first, then stalux package dir)
    const legacyFontPath = resolve(projectRoot, FONT_INPUT.replace(/\.woff2$/u, ".ttf"));
    const fontPath = (await Bun.file(legacyFontPath).exists())
        ? legacyFontPath
        : await findFont(projectRoot, FONT_INPUT);
    if (!fontPath) {
        logger.warn(`Body font not found at ${FONT_INPUT}, skipping font injection`);
        return null;
    }
    const codeNormal = await findFont(projectRoot, CODE_FONT_INPUT);
    if (!codeNormal) {
        logger.warn(`Code font not found at ${CODE_FONT_INPUT}, skipping font injection`);
        return null;
    }
    const codeItalic = await findFont(projectRoot, CODE_FONT_ITALIC_INPUT);

    const fontBuffer = Buffer.from(await Bun.file(fontPath).bytes());
    logger.debug(`font inputs located in ${(performance.now() - started).toFixed(1)}ms`);
    logger.info(
        `Native page-font source ready (LXGW ${(fontBuffer.length / 1024 / 1024).toFixed(1)} MB)`,
    );
    return {
        fontBuffer,
        fontPath,
        codeNormal,
        codeItalic,
    };
}

export interface PageFontSubset {
    html: string;
    filename: string;
    sourcePath: string;
    cacheHit: boolean;
    glyphCount: number;
    laterFont?: { filename: string; sourcePath: string };
}

export type SharedFontGroup = "header" | "footer";

export interface SharedFontGlyphs {
    header: Set<string>;
    footer: Set<string>;
}

export interface SharedFontSubset {
    group: SharedFontGroup;
    family: string;
    chars: string[];
    filename: string;
    sourcePath: string;
    cacheHit: boolean;
}

const SHARED_FONT_FAMILIES: Record<SharedFontGroup, string> = {
    header: "LXGW WenKai Header Subset",
    footer: "LXGW WenKai Footer Subset",
};

type HtmlNode = DefaultTreeAdapterMap["node"];

const NON_RENDERED_ELEMENTS = new Set(["script", "style", "template", "title"]);
const VISUALLY_HIDDEN_CLASSES = new Set([
    "agent-home-summary",
    styleNames.classes["agent-home-summary"] ?? "agent-home-summary",
    "screen-reader-only",
    "sr-only",
    "visually-hidden",
]);

function cssGeneratedText(css: string): string {
    return [...css.matchAll(/\bcontent\s*:\s*(["'])(.*?)\1\s*(?:!important\s*)?(?:;|\})/gisu)]
        .map(([, , value]) =>
            (value ?? "").replace(/\\([\da-f]{1,6})\s?|\\(.)/giu, (_, hex, char) =>
                hex ? String.fromCodePoint(Number.parseInt(hex, 16)) : char,
            ),
        )
        .join(" ");
}

function collectStylesheetLinks(node: HtmlNode, output: string[]): void {
    if ("tagName" in node && node.tagName === "link") {
        const attrs = new Map(node.attrs.map(({ name, value }) => [name, value]));
        if (attrs.get("rel")?.split(/\s+/u).includes("stylesheet")) {
            const href = attrs.get("href");
            if (href) output.push(href);
        }
    }
    if ("childNodes" in node) {
        for (const child of node.childNodes) collectStylesheetLinks(child, output);
    }
}

/** Read local CSS files linked from an emitted page and return generated text strings. */
export async function readLinkedStylesheetText(
    html: string,
    pagePath: string,
    outputDir: string,
    cache = new Map<string, string>(),
    document = parse(html),
    dependencies?: Set<string>,
): Promise<string> {
    const root = resolve(outputDir);
    const links: string[] = [];
    collectStylesheetLinks(document, links);
    const content: string[] = [];
    for (const href of links) {
        if (/^(?:[a-z][a-z\d+.-]*:|\/\/|data:)/iu.test(href)) continue;
        let cssPath: string;
        try {
            cssPath = href.startsWith("/")
                ? resolve(root, `.${new URL(href, "https://stalux.local").pathname}`)
                : Bun.fileURLToPath(new URL(href, Bun.pathToFileURL(pagePath)));
        } catch {
            continue;
        }
        if (cssPath !== root && !cssPath.startsWith(`${root}${sep}`)) continue;
        dependencies?.add(cssPath);
        if (!cache.has(cssPath)) {
            try {
                cache.set(cssPath, cssGeneratedText(await Bun.file(cssPath).text()));
            } catch {
                cache.set(cssPath, "");
            }
        }
        content.push(cache.get(cssPath) ?? "");
    }
    return content.join(" ");
}

function findBody(node: HtmlNode): HtmlNode | undefined {
    if ("tagName" in node && node.tagName === "body") return node;
    if ("childNodes" in node) {
        for (const child of node.childNodes) {
            const body = findBody(child);
            if (body) return body;
        }
    }
    return undefined;
}

function isHiddenElement(attrs: Array<{ name: string; value: string }>): boolean {
    let className = "";
    let style = "";
    for (const attr of attrs) {
        if (attr.name === "hidden" || attr.name === "inert") return true;
        if (attr.name === "class") className = attr.value;
        if (attr.name === "style") style = attr.value;
    }
    if (className && className.split(/\s+/u).some((name) => VISUALLY_HIDDEN_CLASSES.has(name)))
        return true;

    return (
        style !== "" &&
        /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden|content-visibility\s*:\s*hidden)\s*(?:;|$)/iu.test(
            style,
        )
    );
}

/** Collect renderable text nodes, including content inside collapsed controls. */
const CONTROL_CHARACTER = /\p{C}/u;
function addGlyphs(text: string, output: Set<string>): void {
    for (const char of text)
        if (!(output.has(char) || CONTROL_CHARACTER.test(char))) output.add(char);
}

function collectBodyText(
    node: HtmlNode,
    output: Set<string>,
    skipSharedComponents = false,
    laterGlyphs?: Set<string>,
): void {
    if (node.nodeName === "#text" && "value" in node) {
        addGlyphs(node.value, output);
        return;
    }

    if (!("childNodes" in node) || node.childNodes.length === 0) return;
    if ("tagName" in node) {
        if (NON_RENDERED_ELEMENTS.has(node.tagName)) return;
        // Explicitly native-font UI does not need downloadable WenKai glyphs.
        if (node.attrs.some(({ name }) => name === "data-stalux-system-font")) return;
        if (
            skipSharedComponents &&
            node.attrs.some(
                ({ name, value }) =>
                    name === "data-stalux-font-group" && (value === "header" || value === "footer"),
            )
        ) {
            return;
        }
        if (node.attrs.length > 0 && isHiddenElement(node.attrs)) return;
        if (laterGlyphs && node.attrs.some(({ name }) => name === "data-stalux-article-font")) {
            collectArticleFontText(node, output, laterGlyphs, skipSharedComponents);
            return;
        }
        if (laterGlyphs && node.attrs.some(({ name }) => name === "data-stalux-font-later")) {
            collectBodyText(node, laterGlyphs, skipSharedComponents);
            return;
        }
    }

    for (const child of node.childNodes)
        collectBodyText(child, output, skipSharedComponents, laterGlyphs);
}

// Keep the whole opening, including any lead image caption and headline text,
// in the eager font. A second file is used only after the global 128-glyph gate.
function collectArticleFontText(
    node: DefaultTreeAdapterMap["element"],
    primary: Set<string>,
    later: Set<string>,
    skipSharedComponents: boolean,
): void {
    let index = 0;
    for (const child of node.childNodes) {
        const afterOpening =
            "tagName" in child && !NON_RENDERED_ELEMENTS.has(child.tagName) && index++ >= 12;
        collectBodyText(child, afterOpening ? later : primary, skipSharedComponents);
    }
}

/** Collect common shell glyphs separately so every page can reuse the same files. */
export function createSharedFontGlyphs(): SharedFontGlyphs {
    const glyphs: SharedFontGlyphs = { header: new Set(), footer: new Set() };
    addGlyphs(RESERVED_GLYPHS, glyphs.footer);
    return glyphs;
}

export function collectSharedFontGlyphs(
    document: DefaultTreeAdapterMap["document"],
    output: SharedFontGlyphs,
): void {
    function visit(node: HtmlNode): void {
        if ("tagName" in node) {
            const group = node.attrs.find(
                (attribute) => attribute.name === "data-stalux-font-group",
            )?.value as SharedFontGroup | undefined;
            if (group === "header" || group === "footer") {
                collectBodyText(node, output[group]);
                return;
            }
        }
        if ("childNodes" in node) for (const child of node.childNodes) visit(child);
    }
    visit(document);
}

const SHARED_FONT_ATTRIBUTE = "data-stalux-font-group";
const SHARED_FONT_BOUNDARY = "<!--stalux-shared-font-boundary-->";
const SHARED_FONT_DOCTYPE = "<!doctype html>";
const SHARED_FONT_DOCUMENT_PREFIX = `${SHARED_FONT_DOCTYPE}<body>`;
const SHARED_FONT_ATTRIBUTE_PATTERN = /data-stalux-font-group/giu;

function parseSharedFontSnippet(snippet: string, group: SharedFontGroup): string | undefined {
    let malformed = false;
    const document = parse(SHARED_FONT_DOCUMENT_PREFIX + snippet, {
        sourceCodeLocationInfo: true,
        onParseError: () => {
            malformed = true;
        },
    });
    const body = findBody(document);
    const shell = body && "childNodes" in body ? body.childNodes[0] : undefined;
    if (
        malformed ||
        !shell ||
        !("tagName" in shell) ||
        shell.tagName !== group ||
        shell.sourceCodeLocation?.startOffset !== SHARED_FONT_DOCUMENT_PREFIX.length ||
        shell.sourceCodeLocation.endTag?.endOffset !==
            SHARED_FONT_DOCUMENT_PREFIX.length + snippet.length
    ) {
        return;
    }
    const glyphs = createSharedFontGlyphs();
    collectSharedFontGlyphs(document, glyphs);
    return [...glyphs[group]].join("");
}

function createSharedFontShellScanner() {
    const NativeHTMLRewriter = Reflect.get(globalThis, "HTMLRewriter") as
        | typeof HTMLRewriter
        | undefined;
    if (!NativeHTMLRewriter) return () => undefined;

    const memo = new Map<string, string>();
    const groups = new Set<SharedFontGroup>();
    let invalid = false;
    let open = false;
    let openContext = 0;
    // String transforms and their handlers are synchronous, even with concurrent file reads.
    const rewriter = new NativeHTMLRewriter()
        .on(
            "frameset, form, select, table, template, a, b, big, code, em, font, i, nobr, s, small, strike, strong, tt, u",
            {
                element(element) {
                    if (element.namespaceURI !== htmlNamespaces.NS.HTML) return;
                    const name = element.tagName;
                    if (name === "frameset" || element.selfClosing) invalid = true;
                    // These elements can leave parsing state behind after an implied close,
                    // such as a form pointer or active formatting reconstructed in the shell.
                    openContext++;
                    element.onEndTag((tag) => {
                        openContext--;
                        if (tag.name !== name) invalid = true;
                    });
                },
            },
        )
        .on(`html > body > [${SHARED_FONT_ATTRIBUTE}]`, {
            element(element) {
                const group = element.getAttribute(SHARED_FONT_ATTRIBUTE);
                if (
                    (group !== "header" && group !== "footer") ||
                    element.tagName !== group ||
                    element.namespaceURI !== htmlNamespaces.NS.HTML ||
                    element.selfClosing ||
                    open ||
                    groups.has(group)
                ) {
                    invalid = true;
                    return;
                }
                open = true;
                groups.add(group);
                element.before(SHARED_FONT_BOUNDARY, { html: true });
                element.onEndTag((tag) => {
                    if (tag.name !== group) invalid = true;
                    open = false;
                    tag.after(SHARED_FONT_BOUNDARY, { html: true });
                });
            },
        });

    return (html: string) => {
        // Stalux emits a standards-mode document with shell groups directly in the body.
        if (
            html.slice(0, SHARED_FONT_DOCTYPE.length).toLowerCase() !== SHARED_FONT_DOCTYPE ||
            html.includes(SHARED_FONT_BOUNDARY)
        ) {
            return;
        }
        // Each captured group accounts for one literal attribute name. Extra markers
        // may belong to nested groups, custom tags or markup outside the body.
        const markerCount = [...html.matchAll(SHARED_FONT_ATTRIBUTE_PATTERN)].length;
        if (markerCount === 0 || markerCount > 2) return;
        groups.clear();
        invalid = false;
        open = false;
        openContext = 0;
        let annotated: string;
        try {
            annotated = rewriter.transform(html);
        } catch {
            return;
        }
        if (invalid || open || openContext !== 0 || groups.size !== markerCount) return;

        const parts = annotated.split(SHARED_FONT_BOUNDARY);
        if (parts.length !== groups.size * 2 + 1) return;
        const glyphs = { header: "", footer: RESERVED_GLYPHS };
        let index = 1;
        for (const group of groups) {
            const snippet = parts[index] as string;
            index += 2;
            let chars = memo.get(snippet);
            if (chars === undefined) {
                chars = parseSharedFontSnippet(snippet, group);
                if (chars === undefined) return;
                // The theme repeats a handful of snippets. Bound retention for custom shells.
                if (memo.size < 16) memo.set(snippet, chars);
            }
            glyphs[group] = chars;
        }
        return glyphs;
    };
}

/** Cache glyph extraction independently of the processed HTML and asset caches. */
export async function scanSharedFontGlyphs(
    entries: readonly string[],
    outputDir: string,
    cacheFile: string,
    cacheDependencies: readonly string[],
    parsePage: (entry: string, html: string) => DefaultTreeAdapterMap["document"] = (
        _entry,
        html,
    ) => parse(html),
): Promise<SharedFontGlyphs> {
    const digest = (value: string) => new Bun.CryptoHasher("sha256").update(value).digest("hex");
    const dependencySources = await Promise.all(
        cacheDependencies.map((file) => Bun.file(file).text()),
    );
    const version = digest(JSON.stringify(dependencySources));
    type Entry = [hash: string, header: string, footer: string];
    let previous: Record<string, Entry> = {};
    let previousChecksum: string | undefined;
    try {
        const cached = await Bun.file(cacheFile).json();
        if (
            cached.version === version &&
            cached.digest === digest(JSON.stringify(cached.entries))
        ) {
            previous = cached.entries;
            previousChecksum = cached.digest;
        }
    } catch {
        // Missing or corrupt caches are rebuilt from emitted HTML.
    }
    const next: Record<string, Entry> = Object.create(null);
    let scanShell: ReturnType<typeof createSharedFontShellScanner> | undefined;
    await forEachBounded(entries, 4, async (entry) => {
        const html = await Bun.file(join(outputDir, entry)).text();
        const hash = digest(html);
        let record = previous[entry];
        if (record?.[0] !== hash) {
            if (html.includes(SHARED_FONT_ATTRIBUTE)) {
                scanShell ??= createSharedFontShellScanner();
                const shell = scanShell(html);
                if (shell) {
                    record = [hash, shell.header, shell.footer];
                } else {
                    const glyphs = createSharedFontGlyphs();
                    collectSharedFontGlyphs(parsePage(entry, html), glyphs);
                    record = [hash, [...glyphs.header].join(""), [...glyphs.footer].join("")];
                }
            } else {
                record = [hash, "", ""];
            }
        }
        next[entry] = record;
    });
    const shared = createSharedFontGlyphs();
    for (const entry of entries) {
        const [, header, footer] = next[entry] as Entry;
        for (const glyph of header) shared.header.add(glyph);
        for (const glyph of footer) shared.footer.add(glyph);
    }
    const ordered = Object.fromEntries(entries.map((entry) => [entry, next[entry]]));
    const checksum = digest(JSON.stringify(ordered));
    if (checksum !== previousChecksum) {
        const temporary = `${cacheFile}.${crypto.randomUUID()}.tmp`;
        try {
            await Bun.write(
                temporary,
                JSON.stringify({ version, digest: checksum, entries: ordered }),
            );
            await rename(temporary, cacheFile);
        } catch {
            await unlink(temporary).catch(() => {});
        }
    }
    return shared;
}

function sortGlyphs(glyphs: Iterable<string>): string[] {
    return [...new Set(glyphs)].sort(
        (a, b) => (a.codePointAt(0) as number) - (b.codePointAt(0) as number),
    );
}

/** Build content-addressed header and footer subsets once for the whole site build. */
export async function writeSharedFontSubsetsAsync(
    fontBuffer: Buffer,
    glyphs: SharedFontGlyphs,
    cacheDir: string,
): Promise<SharedFontSubset[]> {
    let prepared = preparedFonts.get(fontBuffer);
    if (!prepared) {
        prepared = new FontSubsetter(fontBuffer);
        preparedFonts.set(fontBuffer, prepared);
    }

    const subsets: SharedFontSubset[] = [];
    for (const group of ["header", "footer"] as const) {
        const chars = sortGlyphs(glyphs[group]);
        if (chars.length === 0) continue;
        const result = await prepared.subsetAsync(chars.join(""), cacheDir);
        subsets.push({
            group,
            family: SHARED_FONT_FAMILIES[group],
            chars,
            filename: `shared-${group}-${result.hash}.woff2`,
            sourcePath: result.path,
            cacheHit: result.cacheHit,
        });
    }
    return subsets;
}

export function sharedFontCacheKey(subsets: readonly SharedFontSubset[]): string {
    return subsets.map(({ group, chars }) => `${group}:${chars.join("")}`).join("\0");
}

function formatUnicodeRange(chars: readonly string[]): string {
    const ranges: Array<[number, number]> = [];
    // preparePageFont already sorts the unique glyphs by code point.
    for (const char of chars) {
        const point = char.codePointAt(0) as number;
        const last = ranges.at(-1);
        if (last && point === last[1] + 1) last[1] = point;
        else ranges.push([point, point]);
    }
    const format = (point: number) => point.toString(16).toUpperCase().padStart(4, "0");
    return ranges
        .map(([start, end]) => `U+${format(start)}${start === end ? "" : `-${format(end)}`}`)
        .join(",");
}

/** Create a cached body-font subset containing the page's visible text characters. */
export function writePageFontSubset(
    html: string,
    fontBuffer: Buffer,
    cacheDir: string,
    publicUrlPrefix = "/_astro/fonts/",
    linkedStylesheetText = "",
    extraChars = "",
    document = parse(html),
): PageFontSubset | undefined {
    const input = preparePageFont(fontBuffer, linkedStylesheetText, extraChars, document);
    if (!input) return undefined;
    const result = renderPageFont(
        document,
        publicUrlPrefix,
        input,
        input.prepared.subset(input.chars.join(""), cacheDir),
        [],
    );
    return { ...result, glyphCount: input.chars.length, html: serialize(document) };
}

export async function writePageFontSubsetAsync(
    html: string,
    fontBuffer: Buffer,
    cacheDir: string,
    publicUrlPrefix = "/_astro/fonts/",
    linkedStylesheetText = "",
    extraChars = "",
    document = parse(html),
): Promise<PageFontSubset | undefined> {
    const input = preparePageFont(fontBuffer, linkedStylesheetText, extraChars, document);
    if (!input) return undefined;
    const result = await input.prepared.subsetAsync(input.chars.join(""), cacheDir);
    return {
        ...renderPageFont(document, publicUrlPrefix, input, result, []),
        glyphCount: input.chars.length,
        html: serialize(document),
    };
}

function preparePageFont(
    fontBuffer: Buffer,
    linkedStylesheetText: string,
    extraChars: string,
    document: DefaultTreeAdapterMap["document"],
    excludedChars: ReadonlySet<string> = new Set(),
    splitLater = false,
) {
    const body = findBody(document);
    if (!body) return;

    const glyphs = new Set<string>();
    addGlyphs(RESERVED_GLYPHS, glyphs);
    addGlyphs(extraChars, glyphs);
    addGlyphs(linkedStylesheetText, glyphs);
    const styles = collectInlineStyles(document).map((node) => ({ node, text: styleText(node) }));
    for (const { text } of styles) addGlyphs(cssGeneratedText(text), glyphs);
    const later = splitLater ? new Set<string>() : undefined;
    collectBodyText(body, glyphs, true, later);
    if (later) {
        for (const char of later) {
            if (glyphs.has(char) || excludedChars.has(char)) later.delete(char);
        }
        if (later.size < 128) {
            for (const char of later) glyphs.add(char);
            later.clear();
        }
    }
    for (const char of excludedChars) glyphs.delete(char);
    // Keep runtime digits available even when the shell subset does not contain them.
    addGlyphs(RESERVED_GLYPHS, glyphs);
    const chars = [...glyphs].sort(
        (a, b) => (a.codePointAt(0) as number) - (b.codePointAt(0) as number),
    );
    if (chars.length === 0) return;

    let prepared = preparedFonts.get(fontBuffer);
    if (!prepared) {
        prepared = new FontSubsetter(fontBuffer);
        preparedFonts.set(fontBuffer, prepared);
    }
    return {
        chars,
        prepared,
        styles,
        laterChars: later
            ? [...later].sort((a, b) => (a.codePointAt(0) as number) - (b.codePointAt(0) as number))
            : [],
    };
}

function renderPageFont(
    document: DefaultTreeAdapterMap["document"],
    publicUrlPrefix: string,
    { chars, styles }: NonNullable<ReturnType<typeof preparePageFont>>,
    result: { hash: string; path: string; cacheHit: boolean },
    sharedFonts: readonly SharedFontSubset[],
    prioritizeCover = false,
    laterFont?: { filename: string; sourcePath: string; chars: readonly string[] },
): Omit<PageFontSubset, "html"> {
    const filename = `page-${result.hash}.woff2`;

    const rel = `${publicUrlPrefix}${filename}`;
    // Keep Astro's broad unicode-range font out of the fallback stack; otherwise
    // a character outside this page's subset would download multiple 300 KB slices.
    const originalFontStack = styles
        .map(({ text }) => text.match(/--font-body:\s*([^;}]+)/u)?.[1]?.trim())
        .find(Boolean);
    const fallbackStack =
        originalFontStack || '"Noto Sans SC","Noto Sans CJK SC",system-ui,sans-serif';
    const originalCodeStack = styles
        .map(({ text }) => text.match(/--font-code:\s*([^;}]+)/u)?.[1]?.trim())
        .find(Boolean);
    const sharedStack = sharedFonts.map(({ family }) => `"${family}"`).join(",");
    const pageFontStack = [sharedStack, '"LXGW WenKai-Page Subset"', fallbackStack]
        .filter(Boolean)
        .join(",");
    const codeStack = originalCodeStack ? `${originalCodeStack},${pageFontStack}` : pageFontStack;
    // The source font is regular; advertise a weight range so browsers synthesize
    // bold weights from these same glyphs instead of falling back to system CJK.
    const sharedFaces = sharedFonts
        .map(
            ({ family, filename, chars: sharedChars }) =>
                `@font-face{font-family:"${family}";src:url("${publicUrlPrefix}${filename}") format("woff2");font-style:normal;font-weight:100 900;font-display:swap;unicode-range:${formatUnicodeRange(sharedChars)}}`,
        )
        .join("");
    const laterFace = laterFont
        ? `@font-face{font-family:"LXGW WenKai-Page Subset";src:url("${publicUrlPrefix}${laterFont.filename}") format("woff2");font-style:normal;font-weight:100 900;font-display:swap;unicode-range:${formatUnicodeRange(laterFont.chars)}}`
        : "";
    const css = `${sharedFaces}${laterFace}@font-face{font-family:"LXGW WenKai-Page Subset";src:url("${rel}") format("woff2");font-style:normal;font-weight:100 900;font-display:swap;unicode-range:${formatUnicodeRange(chars)}}:root{--font-body:${pageFontStack};--font-code:${codeStack}}body{font-family:var(--font-body),${fallbackStack}}`;
    for (const { node: style } of styles) {
        for (const node of style.childNodes) {
            if (node.nodeName !== "#text" || !("value" in node)) continue;
            node.value = node.value.replace(
                /@font-face\{[^}]*font-family:"LXGW WenKai-[^"]+"[^}]*\}/gu,
                (face) => {
                    const unicodeRange = face.match(/unicode-range:([^;}]+)/iu)?.[1] ?? "";
                    const hasCjkRange = unicodeRange.split(",").some((range) => {
                        const start = range.match(/U\+([\da-f]+)/iu)?.[1];
                        if (!start) return false;
                        const point = Number.parseInt(start, 16);
                        return point >= 0x4e00 && point <= 0x9fff;
                    });
                    return hasCjkRange ? "" : face;
                },
            );
        }
    }
    const head = document.childNodes
        .flatMap((node) => ("childNodes" in node ? node.childNodes : []))
        .find((node) => "tagName" in node && node.tagName === "head");
    if (head && "childNodes" in head) {
        const style = defaultTreeAdapter.createElement("style", htmlNamespaces.NS.HTML, [
            { name: "data-stalux-page-font", value: "" },
        ]);
        const preload = defaultTreeAdapter.createElement("link", htmlNamespaces.NS.HTML, [
            { name: "rel", value: "preload" },
            { name: "as", value: "font" },
            { name: "type", value: "font/woff2" },
            { name: "crossorigin", value: "anonymous" },
            { name: "href", value: rel },
            { name: "data-stalux-page-font-preload", value: "" },
        ]);
        if (prioritizeCover) {
            preload.attrs.push({ name: "fetchpriority", value: "low" });
        }
        for (const sharedFont of sharedFonts) {
            if (sharedFont.group !== "header") continue;
            const sharedPreload = defaultTreeAdapter.createElement("link", htmlNamespaces.NS.HTML, [
                { name: "rel", value: "preload" },
                { name: "as", value: "font" },
                { name: "type", value: "font/woff2" },
                { name: "crossorigin", value: "anonymous" },
                { name: "href", value: `${publicUrlPrefix}${sharedFont.filename}` },
                { name: "data-stalux-shared-font-preload", value: sharedFont.group },
            ]);
            defaultTreeAdapter.appendChild(head, sharedPreload);
        }
        defaultTreeAdapter.appendChild(head, preload);
        defaultTreeAdapter.insertText(style, css);
        defaultTreeAdapter.appendChild(head, style);
    }
    return {
        filename,
        sourcePath: result.path,
        cacheHit: result.cacheHit,
        glyphCount: chars.length,
    };
}

/** Styles are selected structurally, so examples in scripts/comments/templates are untouched. */
function collectInlineStyles(document: HtmlNode): DefaultTreeAdapterMap["element"][] {
    const styles: DefaultTreeAdapterMap["element"][] = [];
    function visit(node: HtmlNode) {
        if ("tagName" in node) {
            if (node.tagName === "template") return;
            if (node.tagName === "style") styles.push(node);
        }
        if ("childNodes" in node) for (const child of node.childNodes) visit(child);
    }
    visit(document);
    return styles;
}

function styleText(style: DefaultTreeAdapterMap["element"]): string {
    return style.childNodes.map((node) => ("value" in node ? node.value : "")).join("");
}

/** Remove previously generated styles by AST identity, never by matching HTML strings. */
export function removePageFontStyles(document: DefaultTreeAdapterMap["document"]): void {
    function removePreloads(node: HtmlNode): void {
        if ("tagName" in node && node.tagName === "template") return;
        if (
            "tagName" in node &&
            node.tagName === "link" &&
            node.attrs.some(
                (attr) =>
                    attr.name === "data-stalux-page-font-preload" ||
                    attr.name === "data-stalux-shared-font-preload",
            )
        ) {
            defaultTreeAdapter.detachNode(node);
            return;
        }
        if ("childNodes" in node) for (const child of [...node.childNodes]) removePreloads(child);
    }
    removePreloads(document);
    for (const style of collectInlineStyles(document)) {
        if (style.attrs.some((attribute) => attribute.name === "data-stalux-page-font"))
            defaultTreeAdapter.detachNode(style);
    }
}

/** Subset and inject into the caller's AST without serializing an intermediate page. */
export async function writePageFontSubsetIntoDocumentAsync(
    document: DefaultTreeAdapterMap["document"],
    fontBuffer: Buffer,
    cacheDir: string,
    publicUrlPrefix = "/_astro/fonts/",
    linkedStylesheetText = "",
    sharedFonts: readonly SharedFontSubset[] = [],
    prioritizeCover = false,
): Promise<Omit<PageFontSubset, "html"> | undefined> {
    const sharedChars = new Set(sharedFonts.flatMap(({ chars }) => chars));
    const input = preparePageFont(
        fontBuffer,
        linkedStylesheetText,
        "",
        document,
        sharedChars,
        true,
    );
    if (!input) return undefined;
    const [result, laterResult] = await Promise.all([
        input.prepared.subsetAsync(input.chars.join(""), cacheDir),
        input.laterChars.length
            ? input.prepared.subsetAsync(input.laterChars.join(""), cacheDir)
            : undefined,
    ]);
    const laterFont = laterResult
        ? {
              filename: `page-${laterResult.hash}.woff2`,
              sourcePath: laterResult.path,
              chars: input.laterChars,
          }
        : undefined;
    const rendered = renderPageFont(
        document,
        publicUrlPrefix,
        input,
        result,
        sharedFonts,
        prioritizeCover,
        laterFont,
    );
    return {
        filename: rendered.filename,
        sourcePath: rendered.sourcePath,
        cacheHit: rendered.cacheHit,
        glyphCount: rendered.glyphCount + input.laterChars.length,
        ...(laterFont
            ? { laterFont: { filename: laterFont.filename, sourcePath: laterFont.sourcePath } }
            : {}),
    };
}

/** Remove stale page subsets so deploy artifacts only contain the current build's referenced files. */
export async function clearPageFontSubsets(
    outputDir: string,
    referencedFiles: Set<string> = new Set(),
): Promise<void> {
    let names: string[];
    try {
        names = [...new Bun.Glob("**/*.woff2").scanSync({ cwd: outputDir, onlyFiles: true })];
    } catch {
        return;
    }
    await Promise.all(
        names
            .filter(
                (name) =>
                    (name.startsWith("page-") ||
                        name.startsWith("shared-header-") ||
                        name.startsWith("shared-footer-")) &&
                    name.endsWith(".woff2") &&
                    !referencedFiles.has(name),
            )
            .map((name) => Bun.file(join(outputDir, name)).delete()),
    );
}
