import path from "node:path";
import type { HtmlImage } from "./html-images";

/** Public directory holding the generated covers, relative to the build output. */
export const COVER_DIR = "stalux-covers";
export const COVER_MIRROR_DIR = "stalux-cover-mirrors";

/** Opt-in snapshots under public; builds never make outbound image requests. */
export function coverMirrorPath(src: string): string | undefined {
    try {
        const url = new URL(src);
        if (url.protocol !== "https:" || url.username || url.password) return;
        const key = new Bun.CryptoHasher("sha256").update(url.href).digest("hex");
        return `/${COVER_MIRROR_DIR}/${key}.webp`;
    } catch {
        return undefined;
    }
}

// Post cards render at 640x360 and are shown on 2x screens, so 1280 is the
// widest useful source. Bigger originals only cost bytes.
const MAX_WIDTH = 1280;
const QUALITY = 82;
// Bump when any encoder input above changes, so cached files are not reused.
const RECIPE = "v1";

/** Formats worth re-encoding. Vector and icon sources stay untouched. */
const CONVERTIBLE = /\.(?:png|jpe?g|avif|tiff?|bmp|webp)$/iu;
const WEBP_CARD_WIDTH = 768;
const WEBP_CARD_QUALITY = 78;
const WEBP_MIN_BYTES = 48 * 1024;
const LINK_ICON_PIXELS = 240; // 80 CSS px at 3x density
const LINK_ICON_QUALITY = 82;
const LINK_ICON_MIN_BYTES = 8 * 1024;

interface SharpPipeline {
    metadata(): Promise<{ width?: number; pages?: number }>;
    resize(options: Record<string, unknown>): SharpPipeline;
    webp(options: Record<string, unknown>): SharpPipeline;
    toBuffer(): Promise<Buffer>;
}
type SharpFactory = (input: Buffer) => SharpPipeline;

/**
 * `sharp` ships as a dependency of Astro itself and as an optional dependency of the
 * theme, so it is present in practice — but it must never become a hard
 * requirement, because a project using another image service would otherwise
 * fail to build at all. Loaded through `require` because the Vite module runner
 * is already closed by the time `astro:build:done` runs.
 */
export function loadCoverEncoder(
    require: (id: string) => unknown,
    logger?: { warn: (message: string) => void },
): SharpFactory | undefined {
    try {
        const loaded = require("sharp") as { default?: unknown };
        const factory = (loaded?.default ?? loaded) as unknown;
        return typeof factory === "function" ? (factory as SharpFactory) : undefined;
    } catch {
        logger?.warn("封面转 WebP 已跳过：未找到 sharp，卡片继续使用原图");
        return undefined;
    }
}

export interface CoverContext {
    outDir: string;
    cacheDir: string;
    sharp: SharpFactory;
    conversions?: Map<string, Promise<CoverVariant | undefined>>;
    /** Source files this page depends on, so editing a cover invalidates it. */
    dependencies?: Set<string>;
    logger?: { warn: (message: string) => void };
}

export interface CoverVariant {
    filename: string;
    originalWidth?: number;
}

const digest = (parts: readonly (string | Buffer | Uint8Array)[]): string => {
    const hash = new Bun.CryptoHasher("sha256");
    for (const part of parts) hash.update(part).update("\0");
    return hash.digest("hex");
};

/**
 * Rewrites marked card covers and oversized local friend-link icons to WebP.
 *
 * The name is content-addressed, so an unchanged cover keeps the same URL across
 * builds and stays cacheable at the CDN, while an edited one gets a new name
 * instead of a stale hit. The encoded file is kept in a cache directory outside
 * the build output; `restoreCoverFiles` copies those back in at the end of every
 * build, which is what keeps them present when a page was served from the
 * page-output cache and this per-page pass never ran for it.
 */
export async function upgradeCoverImages(
    images: readonly HtmlImage[],
    context: CoverContext,
): Promise<number> {
    const root = path.resolve(context.outDir);
    const cacheDir = path.join(context.cacheDir, RECIPE);
    let converted = 0;
    for (const image of images) {
        const linkIcon = image.attributes.has("data-stalux-link-icon");
        if (!(linkIcon || image.attributes.has("data-stalux-cover"))) continue;
        const sourceAttribute = linkIcon ? "data-src" : "src";
        const src = image.attributes.get(sourceAttribute);
        if (!src) continue;
        const original = image.node.attrs.find((entry) => entry.name === sourceAttribute);
        if (!original) continue;
        if (src.startsWith("https://")) {
            if (linkIcon) continue;
            const mirror = coverMirrorPath(src);
            if (!mirror) continue;
            const source = path.resolve(root, `.${mirror}`);
            // Track even an absent file, so adding a snapshot invalidates old HTML.
            context.dependencies?.add(source);
            let conversion = context.conversions?.get(source);
            if (!conversion) {
                conversion = cacheCoverMirror(source, cacheDir);
                context.conversions?.set(source, conversion);
            }
            const variant = await conversion;
            if (!variant) continue;
            original.value = `/${COVER_DIR}/${variant.filename}`;
            converted++;
            continue;
        }
        if (!src.startsWith("/") || src.startsWith("//")) continue;
        let pathname: string;
        try {
            pathname = decodeURIComponent(new URL(src, "https://stalux.invalid").pathname);
        } catch {
            continue;
        }
        if (!CONVERTIBLE.test(pathname)) continue;
        const source = path.resolve(root, `.${pathname}`);
        if (!source.startsWith(`${root}${path.sep}`)) continue;
        context.dependencies?.add(source);
        const conversionKey = linkIcon ? `icon:${source}` : source;
        let conversion = context.conversions?.get(conversionKey);
        if (!conversion) {
            conversion = encodeCover(source, pathname, cacheDir, context, linkIcon);
            context.conversions?.set(conversionKey, conversion);
        }
        const variant = await conversion;
        if (!variant) continue;
        original.value = `/${COVER_DIR}/${variant.filename}`;
        converted++;
    }
    return converted;
}

/**
 * Serve smaller local WebP variants throughout the prose, not just on the first
 * image. Leave author-supplied responsive markup and the full gallery URL alone.
 */
export async function upgradeProseWebps(
    images: readonly HtmlImage[],
    context: CoverContext,
): Promise<void> {
    const root = path.resolve(context.outDir);
    const cacheDir = path.join(context.cacheDir, RECIPE);
    for (const image of images) {
        if (image.body === undefined) continue;
        const { attrs, parentNode } = image.node;
        if (parentNode && "tagName" in parentNode && parentNode.tagName === "picture") continue;
        if (attrs.some(({ name }) => name === "srcset" || name === "sizes")) continue;
        const src = image.attributes.get("src");
        if (!(src && /^\/(?![/\\])[^,\s]+\.webp$/iu.test(src))) continue;
        let source: string;
        try {
            source = path.resolve(root, `.${decodeURIComponent(src)}`);
        } catch {
            continue;
        }
        if (!source.startsWith(`${root}${path.sep}`)) continue;
        context.dependencies?.add(source);
        let conversion = context.conversions?.get(source);
        if (!conversion) {
            conversion = encodeCover(source, src, cacheDir, context);
            context.conversions?.set(source, conversion);
        }
        const variant = await conversion;
        if (variant?.originalWidth === undefined) continue;
        attrs.push(
            {
                name: "srcset",
                value: `/${COVER_DIR}/${variant.filename} ${WEBP_CARD_WIDTH}w, ${src} ${variant.originalWidth}w`,
            },
            { name: "sizes", value: "(max-width: 768px) calc(100vw - 4rem), 100vw" },
        );
    }
}

async function cacheCoverMirror(
    source: string,
    cacheDir: string,
): Promise<CoverVariant | undefined> {
    try {
        const input = Bun.file(source);
        if (!(await input.exists())) return;
        const bytes = Buffer.from(await input.bytes());
        if (bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP")
            return;
        const filename = `${digest([RECIPE, "cover-mirror", bytes]).slice(0, 16)}.webp`;
        const target = path.join(cacheDir, filename);
        if (!(await Bun.file(target).exists())) await Bun.write(target, bytes);
        return { filename };
    } catch {
        // Snapshots are optional. A missing or unreadable one keeps the original URL.
        return undefined;
    }
}

async function encodeCover(
    source: string,
    pathname: string,
    cacheDir: string,
    context: CoverContext,
    linkIcon = false,
): Promise<CoverVariant | undefined> {
    const webp = /\.webp$/iu.test(pathname);
    const input = Bun.file(source);
    if (!(await input.exists())) return;
    if (linkIcon ? input.size < LINK_ICON_MIN_BYTES : webp && input.size < WEBP_MIN_BYTES) return;

    let bytes: Buffer;
    try {
        bytes = Buffer.from(await input.bytes());
    } catch {
        return;
    }
    const width = linkIcon ? LINK_ICON_PIXELS : webp ? WEBP_CARD_WIDTH : MAX_WIDTH;
    const quality = linkIcon ? LINK_ICON_QUALITY : webp ? WEBP_CARD_QUALITY : QUALITY;
    const hash = digest([
        RECIPE,
        linkIcon ? "link-icon" : "webp",
        String(width),
        String(quality),
        bytes,
    ]);
    const filename = `${hash.slice(0, 16)}.webp`;
    const cached = path.join(cacheDir, filename);
    try {
        const exists = await Bun.file(cached).exists();
        if (exists && !webp) return { filename };
        const pipeline = context.sharp(bytes);
        let originalWidth: number | undefined;
        if (linkIcon && ((await pipeline.metadata()).pages ?? 1) > 1) return;
        if (webp && !linkIcon) {
            const metadata = await pipeline.metadata();
            if (!metadata.width || metadata.width <= width || (metadata.pages ?? 1) > 1) return;
            originalWidth = metadata.width;
        }
        if (!exists) {
            const encoded = await pipeline
                .resize(
                    linkIcon
                        ? { width, height: width, fit: "inside", withoutEnlargement: true }
                        : { width, withoutEnlargement: true },
                )
                .webp({ quality, effort: 5 })
                .toBuffer();
            if ((webp || linkIcon) && encoded.length >= bytes.length) return;
            await Bun.write(cached, encoded);
        }
        return originalWidth === undefined ? { filename } : { filename, originalWidth };
    } catch (error) {
        // One malformed source must not fail the page it appears on.
        context.logger?.warn(`封面转 WebP 失败（${pathname}）：${String(error)}`);
        return undefined;
    }
}

/** Copy every cached cover into the build output so cached pages still resolve. */
export async function restoreCoverFiles(context: {
    outDir: string;
    cacheDir: string;
}): Promise<number> {
    const cacheDir = path.join(context.cacheDir, RECIPE);
    let names: string[];
    try {
        names = [...new Bun.Glob("*.webp").scanSync({ cwd: cacheDir, onlyFiles: true })];
    } catch {
        return 0;
    }
    const target = path.join(context.outDir, COVER_DIR);
    await Promise.all(
        names.map((name) =>
            Bun.write(path.join(target, name), Bun.file(path.join(cacheDir, name))),
        ),
    );
    return names.length;
}
