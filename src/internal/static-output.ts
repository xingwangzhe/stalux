import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { availableParallelism } from "node:os";
import path from "node:path";
import type { AstroIntegrationLogger } from "astro";
import { parse } from "parse5";
import { describeError } from "../utils/diagnostics";
import { forEachBounded } from "./bounded-tasks.ts";
import { createCodeFontStyles } from "./code-font-styles";
import {
    clearPageFontSubsets,
    readLinkedStylesheetText,
    removePageFontStyles,
    scanSharedFontGlyphs,
    sharedFontCacheKey,
    writePageFontSubsetIntoDocumentAsync,
    writeSharedFontSubsetsAsync,
} from "./font-slices";
import { findHtmlImages } from "./html-images";
import { createHtmlMutationEmitter } from "./html-output";
import { promoteCodeStyles } from "./html-styles";
import { type ImageDimensions, updateLocalImageDimensions } from "./image-dimensions";
import { createMermaidOutput } from "./mermaid-output";
import { combineMermaidStyles } from "./mermaid-styles";
import { containMermaidSvgs } from "./offscreen-layout";
import { createPageOutputCache } from "./page-output-cache";
import { createParsedPageCache } from "./parsed-page-cache";
import {
    type CoverVariant,
    loadCoverEncoder,
    restoreCoverFiles,
    upgradeCoverImages,
    upgradeProseWebps,
} from "./post-cover";
import { hasNoindex, sitemapPath } from "./sitemap-policy";

interface StaticOutputOptions {
    outDir: string;
    publicDir: string;
    cacheDir: string;
    excludedPages?: Set<string>;
    siteOrigin: string | undefined;
    trailingSlash: boolean;
    bodyFont?: Buffer | undefined;
    logger: AstroIntegrationLogger;
}

export async function optimizeStaticOutput({
    outDir,
    publicDir,
    cacheDir,
    excludedPages,
    siteOrigin,
    trailingSlash,
    bodyFont,
    logger,
}: StaticOutputOptions): Promise<void> {
    const started = performance.now();
    const coverCacheDir = path.join(cacheDir, "stalux-post-covers");
    const pageFontOutputDir = path.join(outDir, "_astro", "fonts");
    const pageFontData = bodyFont && {
        fontBuffer: bodyFont,
        cacheDir: path.join(cacheDir, "stalux-page-fonts"),
    };
    // Astro's Markdown image transform drops arbitrary lazy-loading hints
    // added during HAST processing. Reapply the policy to emitted HTML.
    const outputFiles = [...new Bun.Glob("**/*").scanSync({ cwd: outDir, onlyFiles: true })].sort();
    // EC emits a separate route outside Vite. Keep it available for direct consumers.
    const codeAliases = new Map<string, string>();
    for (const entry of outputFiles) {
        if (!/^_astro\/ec\.[\w-]+\.css$/u.test(entry)) continue;
        const css = await Bun.file(path.join(outDir, entry)).text();
        const hash = Buffer.from(Bun.SHA256.hash(css, "hex"), "hex")
            .toString("base64url")
            .slice(0, 10);
        const target = `_astro/${hash}.css`;
        const file = Bun.file(path.join(outDir, target));
        if ((await file.exists()) && (await file.text()) !== css)
            throw new Error(`CSS hash collision: ${target}`);
        await Bun.write(file, css);
        codeAliases.set(`/${entry}`, `/${target}`);
    }
    const sourceDir = Bun.fileURLToPath(new URL("../", import.meta.url));
    const resolveModule = (id: string) => Bun.resolveSync(id, sourceDir);
    const requireModule = createRequire(import.meta.url);
    const coverEncoder = loadCoverEncoder(requireModule, logger);
    const parserEntry = resolveModule("parse5");
    const imageSizeEntry = resolveModule("image-size");
    const nativeEntry = resolveModule("@xingwangzhe/cjk-font-split-native");
    // Static verification files and other public HTML are served verbatim.
    const publicPages = new Set(
        existsSync(publicDir)
            ? new Bun.Glob("**/*.html").scanSync({ cwd: publicDir, onlyFiles: true, dot: true })
            : [],
    );
    const pageEntries = outputFiles.filter(
        (entry) => entry.endsWith(".html") && !publicPages.has(entry),
    );
    const parsedPages = createParsedPageCache();
    const glyphSources = [
        "internal/font-slices.ts",
        "internal/font-glyphs.ts",
        "internal/style-names.generated.ts",
    ];
    let sharedFonts: Awaited<ReturnType<typeof writeSharedFontSubsetsAsync>> = [];
    let sharedFontKey = "";
    if (pageFontData) {
        const sharedScanStarted = performance.now();
        const sharedGlyphs = await scanSharedFontGlyphs(
            pageEntries,
            outDir,
            path.join(pageFontData.cacheDir, "shared-glyphs.json"),
            [
                ...glyphSources.map((entry) => path.join(sourceDir, entry)),
                path.resolve(path.dirname(parserEntry), "../package.json"),
            ],
            parsedPages.parse,
        );
        logger.info(`shared glyph scan ${(performance.now() - sharedScanStarted).toFixed(1)}ms`);
        sharedFonts = await writeSharedFontSubsetsAsync(
            pageFontData.fontBuffer,
            sharedGlyphs,
            pageFontData.cacheDir,
        );
        sharedFontKey = sharedFontCacheKey(sharedFonts);
    }
    const outputCache = await createPageOutputCache(
        path.join(cacheDir, "stalux-page-output"),
        [
            ...[
                "internal/static-output.ts",
                "internal/code-font-styles.ts",
                ...glyphSources,
                "internal/unicode-range.ts",
                "internal/image-dimensions.ts",
                "internal/html-images.ts",
                "internal/html-output.ts",
                "internal/html-styles.ts",
                "internal/route-hrefs.ts",
                "internal/offscreen-layout.ts",
                "internal/mermaid-assets.ts",
                "internal/mermaid-output.ts",
                "internal/mermaid-styles.ts",
                "internal/post-cover.ts",
                "internal/page-output-cache.ts",
                "internal/parsed-page-cache.ts",
                "plugins/feature-flags.ts",
                "../package.json",
            ].map((entry) => path.join(sourceDir, entry)),
            path.join(path.dirname(nativeEntry), "package.json"),
            path.resolve(path.dirname(parserEntry), "../package.json"),
            path.resolve(path.dirname(imageSizeEntry), "../../package.json"),
        ],
        pageFontData?.fontBuffer,
        // Track referenced files regardless of extension, including SVG/AVIF.
        outputFiles.map((entry) => path.join(outDir, entry)),
        JSON.stringify([sharedFontKey, siteOrigin, trailingSlash, [...codeAliases]]),
    );
    let cacheHits = 0;
    let reusedParses = 0;
    let optimizedImagePages = 0;
    let pageFontPages = 0;
    let pageFontSubsetCacheHits = 0;
    let externalDiagrams = 0;
    const diagrams = createMermaidOutput(outDir, cacheDir);
    const codeStyles = createCodeFontStyles(outDir, path.join(cacheDir, "stalux-code-styles"));
    const fontWrites = new Map<string, Promise<number>>();
    function emitFont(filename: string, sourcePath: string): Promise<number> {
        let write = fontWrites.get(filename);
        if (!write) {
            write = Bun.write(path.join(pageFontOutputDir, filename), Bun.file(sourcePath));
            fontWrites.set(filename, write);
        }
        return write;
    }
    await Promise.all(
        sharedFonts.map(({ filename, sourcePath }) => emitFont(filename, sourcePath)),
    );
    const linkedCssTextCache = new Map<string, string>();
    const dimensionsCache = new Map<string, Promise<ImageDimensions | undefined>>();
    // Multiple taxonomy pages often share the same original cover.
    const coverConversions = new Map<string, Promise<CoverVariant | undefined>>();
    const processPage = async (entry: string) => {
        const output = path.join(outDir, entry);
        const parsed = parsedPages.take(entry);
        const before = parsed?.html ?? (await Bun.file(output).text());
        if (excludedPages && hasNoindex(before)) excludedPages.add(sitemapPath(entry));
        const cached = await outputCache.get(entry, before);
        if (
            cached &&
            (!cached.diagrams?.length || (await diagrams.restore(cached.diagrams))) &&
            (!cached.codeStyle || (await codeStyles.restore(cached.codeStyle)))
        ) {
            if (cached.font && pageFontData) {
                await emitFont(cached.font.filename, cached.font.sourcePath);
                if (cached.laterFont)
                    await emitFont(cached.laterFont.filename, cached.laterFont.sourcePath);
                pageFontPages++;
            }
            if (cached.html !== before) {
                await Bun.write(output, cached.html);
                optimizedImagePages++;
            }
            cacheHits++;
            return;
        }
        let cachedFont: { filename: string; sourcePath: string } | undefined;
        let laterFont: typeof cachedFont;
        const dependencies = new Set<string>();
        const document = parsed?.document ?? parse(before, { sourceCodeLocationInfo: true });
        if (parsed) reusedParses++;
        const emitHtml = createHtmlMutationEmitter(before, document, siteOrigin, trailingSlash);
        // Preserve the loading order of authored images when diagrams become lazy assets.
        const images = findHtmlImages(before, document);
        if (before.includes("expressive-code")) promoteCodeStyles(document, codeAliases);
        let pageDiagrams: string[] | undefined;
        if (before.includes("satteri-mermaid-")) {
            const saved = await diagrams.externalize(document);
            if (saved.length) pageDiagrams = saved;
            externalDiagrams += saved.length;
            combineMermaidStyles(document);
            containMermaidSvgs(document);
        }
        // Fresh Astro output has no injected font markup. Restored
        // HTML can contain it, so only walk when a marker is present.
        if (/data-stalux-(?:page-font|shared-font-preload)/iu.test(before)) {
            removePageFontStyles(document);
        }
        await updateLocalImageDimensions(images, outDir, {
            cache: dimensionsCache,
            loadingPolicy: true,
            dependencies,
        });
        // Card covers become content-addressed WebP. The encoded files
        // are restored into the output at the end of every build, so a
        // page served from the page-output cache still resolves them.
        if (coverEncoder) {
            try {
                const coverContext = {
                    outDir,
                    cacheDir: coverCacheDir,
                    sharp: coverEncoder,
                    conversions: coverConversions,
                    dependencies,
                    logger,
                };
                await upgradeCoverImages(images, coverContext);
                await upgradeProseWebps(images, coverContext);
            } catch (error) {
                logger.warn(`封面转 WebP 失败：${describeError(error)}`);
            }
        }
        const priority = images.find(({ attributes, body, node, start }) => {
            if (node.attrs.find(({ name }) => name === "fetchpriority")?.value !== "high")
                return false;
            if (attributes.has("data-stalux-cover")) return true;
            // Use only generated responsive prose images. Authored picture/media
            // and remote or below-the-fold originals keep native discovery.
            return (
                body !== undefined &&
                start - body < 2000 &&
                !attributes.has("srcset") &&
                !attributes.has("sizes") &&
                node.attrs.some(({ name }) => name === "srcset")
            );
        });
        const priorityAttrs = new Map(priority?.node.attrs.map(({ name, value }) => [name, value]));
        const prioritySrc = priorityAttrs.get("src");
        const priorityImage = prioritySrc
            ? {
                  src: prioritySrc,
                  srcset: priorityAttrs.get("srcset"),
                  sizes: priorityAttrs.get("sizes"),
              }
            : undefined;
        if (pageFontData) {
            const linkedStylesheetText = await readLinkedStylesheetText(
                "",
                output,
                outDir,
                linkedCssTextCache,
                document,
                dependencies,
            );
            const pageFont = await writePageFontSubsetIntoDocumentAsync(
                document,
                pageFontData.fontBuffer,
                pageFontData.cacheDir,
                "/_astro/fonts/",
                linkedStylesheetText,
                sharedFonts,
                Boolean(priority?.attributes.has("data-stalux-cover")),
            );
            if (pageFont) {
                pageFontPages++;
                if (pageFont.cacheHit) pageFontSubsetCacheHits++;
                cachedFont = {
                    filename: pageFont.filename,
                    sourcePath: pageFont.sourcePath,
                };
                await emitFont(pageFont.filename, pageFont.sourcePath);
                laterFont = pageFont.laterFont;
                if (laterFont) await emitFont(laterFont.filename, laterFont.sourcePath);
            }
        }
        const codeStyle = before.includes("Google Sans Code-")
            ? await codeStyles.move(document, dependencies)
            : undefined;
        const after = emitHtml(priorityImage);
        if (after !== before) {
            await Bun.write(output, after);
            optimizedImagePages++;
        }
        await outputCache.set(
            entry,
            before,
            {
                html: after,
                codeStyle,
                font: cachedFont,
                laterFont,
                diagrams: pageDiagrams,
            },
            [...dependencies],
        );
    };
    // Each active page keeps its HTML tree alive while native font jobs run.
    const concurrency =
        pageFontData && availableParallelism() >= 8 && process.availableMemory() >= 512 * 1024 ** 2
            ? 8
            : 4;
    await forEachBounded(pageEntries, concurrency, processPage);
    if (pageFontData) {
        await clearPageFontSubsets(pageFontOutputDir, new Set(fontWrites.keys()));
    }
    logger.info(`applied image loading hints to ${optimizedImagePages} HTML pages`);
    logger.info(
        `generated page-specific body font subsets for ${pageFontPages} HTML pages (subset cache ${pageFontSubsetCacheHits}/${pageFontPages})`,
    );
    if (sharedFonts.length > 0) {
        const sharedSummary = sharedFonts
            .map(
                ({ group, chars, cacheHit }) =>
                    `${group} ${chars.length} glyphs${cacheHit ? " (cached)" : ""}`,
            )
            .join(", ");
        logger.info(`generated shared shell font subsets (${sharedSummary})`);
    }
    if (reusedParses > 0)
        logger.info(
            `reused shared-font HTML parse for ${reusedParses}/${pageEntries.length} pages`,
        );
    if (externalDiagrams > 0)
        logger.info(`externalized ${externalDiagrams} static Mermaid diagrams`);
    logger.info(
        `HTML postprocessing ${(performance.now() - started).toFixed(1)}ms; cache ${cacheHits}/${pageEntries.length}; concurrency ${concurrency}`,
    );
    // Covers are emitted here rather than only while a page is
    // post-processed: a cached page skips that pass entirely but its
    // HTML already points at these files, so they must always exist.
    const restored = await restoreCoverFiles({ outDir, cacheDir: coverCacheDir });
    if (restored > 0) logger.debug(`restored ${restored} card covers`);
}
