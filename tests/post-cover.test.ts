import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HtmlImage } from "../src/internal/html-images";
import {
    COVER_DIR,
    type CoverVariant,
    coverMirrorPath,
    restoreCoverFiles,
    upgradeCoverImages,
    upgradeProseWebps,
} from "../src/internal/post-cover";

function image(src: string, marked = true): HtmlImage {
    const attributes = new Map<string, string>([["src", src]]);
    if (marked) attributes.set("data-stalux-cover", "");
    return {
        attributes,
        node: { attrs: [{ name: "src", value: src }] },
    } as unknown as HtmlImage;
}

function encoder(bytes = Buffer.from("encoded")) {
    const toBuffer = vi.fn(async () => bytes);
    const webp = vi.fn(() => ({ toBuffer }));
    const resize = vi.fn(() => ({ webp, toBuffer }));
    return { factory: vi.fn(() => ({ resize, webp, toBuffer })), resize, webp, toBuffer };
}

let root: string;
let outDir: string;
let cacheDir: string;

beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), "stalux-cover-"));
    outDir = path.join(root, "dist");
    cacheDir = path.join(root, "cache");
    mkdirSync(path.join(outDir, "images"), { recursive: true });
    writeFileSync(path.join(outDir, "images", "cover.png"), "source-bytes");
});
afterEach(() => vi.restoreAllMocks());

describe("card cover output", () => {
    it("rewrites a marked raster cover to a content-addressed webp", async () => {
        const sharp = encoder();
        const cover = image("/images/cover.png");
        const converted = await upgradeCoverImages([cover], {
            outDir,
            cacheDir,
            sharp: sharp.factory as never,
        });
        expect(converted).toBe(1);
        expect(sharp.resize).toHaveBeenCalledWith({ width: 1280, withoutEnlargement: true });
        expect(sharp.webp).toHaveBeenCalledWith({ quality: 82, effort: 5 });
        expect(cover.node.attrs[0]?.value).toMatch(
            new RegExp(`^/${COVER_DIR}/[a-f0-9]{16}\\.webp$`, "u"),
        );
        expect(readdirSync(path.join(cacheDir, "v1"))).toHaveLength(1);
    });

    it("reuses the cached file instead of encoding the same source twice", async () => {
        const first = encoder();
        await upgradeCoverImages([image("/images/cover.png")], {
            outDir,
            cacheDir,
            sharp: first.factory as never,
        });
        const second = encoder();
        const cover = image("/images/cover.png");
        await upgradeCoverImages([cover], { outDir, cacheDir, sharp: second.factory as never });
        // Same bytes, same name, so nothing is re-encoded.
        expect(second.factory).not.toHaveBeenCalled();
        expect(cover.node.attrs[0]?.value).toMatch(/\.webp$/u);
    });

    it("shares an in-flight conversion across pages while tracking both dependencies", async () => {
        const sharp = encoder();
        const context = {
            outDir,
            cacheDir,
            sharp: sharp.factory as never,
            conversions: new Map<string, Promise<CoverVariant | undefined>>(),
        };
        const pages = [1, 2].map(() => ({
            cover: image("/images/cover.png"),
            dependencies: new Set<string>(),
        }));
        await Promise.all(
            pages.map(({ cover, dependencies }) =>
                upgradeCoverImages([cover], { ...context, dependencies }),
            ),
        );
        expect(sharp.factory).toHaveBeenCalledTimes(1);
        expect(pages[0]?.cover.node.attrs[0]?.value).toBe(pages[1]?.cover.node.attrs[0]?.value);
        for (const { dependencies } of pages) {
            expect(dependencies).toEqual(new Set([path.join(outDir, "images/cover.png")]));
        }
    });

    it("reduces oversized static WebP covers and preserves animation and smaller originals", async () => {
        const input = Buffer.alloc(64 * 1024);
        writeFileSync(path.join(outDir, "images", "large.webp"), input);
        writeFileSync(path.join(outDir, "images", "small.webp"), Buffer.alloc(1024));
        writeFileSync(
            path.join(outDir, "images", "animated.webp"),
            Buffer.concat([input, Buffer.of(1)]),
        );
        writeFileSync(
            path.join(outDir, "images", "larger-output.webp"),
            Buffer.concat([input, Buffer.of(2)]),
        );
        const sharp = encoder();
        const larger = encoder(Buffer.alloc(80 * 1024));
        const factory = vi.fn((bytes: Buffer) => ({
            ...(bytes.at(-1) === 2 ? larger.factory() : sharp.factory()),
            metadata: async () => ({ width: 1080, pages: bytes.at(-1) === 1 ? 2 : 1 }),
        }));
        const images = ["large", "small", "animated", "larger-output"].map((name) =>
            image(`/images/${name}.webp`),
        );
        expect(
            await upgradeCoverImages(images, { outDir, cacheDir, sharp: factory as never }),
        ).toBe(1);
        expect(sharp.resize).toHaveBeenCalledExactlyOnceWith({
            width: 768,
            withoutEnlargement: true,
        });
        expect(images[0]?.node.attrs[0]?.value).toContain(COVER_DIR);
        for (const entry of images.slice(1)) {
            expect(entry.node.attrs[0]?.value).toBe(entry.attributes.get("src"));
        }
    });

    it("leaves vectors, remote URLs and unmarked images alone", async () => {
        writeFileSync(path.join(outDir, "images", "logo.svg"), "<svg/>");
        const sharp = encoder();
        const images = [
            image("/images/logo.svg"),
            image("https://cdn.example.com/a.png"),
            image("/images/cover.png", false),
        ];
        const converted = await upgradeCoverImages(images, {
            outDir,
            cacheDir,
            sharp: sharp.factory as never,
        });
        expect(converted).toBe(0);
        expect(sharp.factory).not.toHaveBeenCalled();
        for (const entry of images) expect(entry.node.attrs[0]?.value).not.toContain(COVER_DIR);
    });

    it("only rewrites a large static local avatar and keeps its lazy placeholder", async () => {
        const icon = (src: string) => {
            const result = image("data:image/gif;base64,placeholder", false);
            result.attributes.set("data-src", src);
            result.attributes.set("data-stalux-link-icon", "");
            result.node.attrs.push({ name: "data-src", value: src });
            return result;
        };
        writeFileSync(path.join(outDir, "images", "big.webp"), Buffer.alloc(50_000));
        writeFileSync(path.join(outDir, "images", "anim.webp"), Buffer.alloc(50_000, 1));
        const sharp = encoder();
        const factory = (bytes: Buffer) => ({
            ...sharp.factory(),
            metadata: async () => ({ width: 840, pages: bytes[0] ? 2 : 1 }),
        });
        const srcs = [
            "/images/big.webp",
            "/images/anim.webp",
            "/images/cover.png",
            "https://example.com/a.png",
        ];
        const images = srcs.map(icon);
        expect(
            await upgradeCoverImages(images, { outDir, cacheDir, sharp: factory as never }),
        ).toBe(1);
        expect(sharp.resize).toHaveBeenCalledExactlyOnceWith({
            width: 240,
            height: 240,
            fit: "inside",
            withoutEnlargement: true,
        });
        expect(images[0]?.node.attrs[0]?.value).toBe("data:image/gif;base64,placeholder");
        expect(images[0]?.node.attrs[1]?.value).toMatch(/^\/stalux-covers\/[a-f0-9]{16}\.webp$/u);
        expect(images.slice(1).map((item) => item.node.attrs[1]?.value)).toEqual(srcs.slice(1));
    });

    it("serves explicitly provided local snapshots without fetching external images", async () => {
        const remote = "https://cdn.example.com/cover.png";
        const mirror = coverMirrorPath(remote);
        if (!mirror) throw new Error("Expected a snapshot path");
        const local = path.join(outDir, mirror);
        mkdirSync(path.dirname(local), { recursive: true });
        writeFileSync(local, "RIFF1234WEBPsnapshot");
        const cover = image(remote);
        const absent = image("https://cdn.example.com/missing.jpg");
        const dependencies = new Set<string>();
        const sharp = encoder();
        expect(
            await upgradeCoverImages([cover, absent], {
                outDir,
                cacheDir,
                sharp: sharp.factory as never,
                dependencies,
            }),
        ).toBe(1);
        expect(cover.node.attrs[0]?.value).toMatch(/^\/stalux-covers\/[a-f0-9]{16}\.webp$/u);
        expect(await restoreCoverFiles({ outDir, cacheDir })).toBe(1);
        const oldUrl = cover.node.attrs[0]?.value;
        writeFileSync(local, "RIFF1234WEBPnew-snapshot");
        const edited = image(remote);
        await upgradeCoverImages([edited], { outDir, cacheDir, sharp: sharp.factory as never });
        expect(edited.node.attrs[0]?.value).not.toBe(oldUrl);
        expect(absent.node.attrs[0]?.value).toBe(absent.attributes.get("src"));
        expect(dependencies).toContain(local);
        expect(dependencies.size).toBe(2);
        expect(sharp.factory).not.toHaveBeenCalled();
    });

    it("keeps the original source when the encoder fails", async () => {
        const failing = {
            factory: vi.fn(() => ({
                resize: () => ({
                    webp: () => ({ toBuffer: async () => Promise.reject(new Error("boom")) }),
                }),
            })),
        };
        const cover = image("/images/cover.png");
        const warn = vi.fn();
        const converted = await upgradeCoverImages([cover], {
            outDir,
            cacheDir,
            sharp: failing.factory as never,
            logger: { warn },
        });
        expect(converted).toBe(0);
        expect(cover.node.attrs[0]?.value).toBe("/images/cover.png");
        expect(warn).toHaveBeenCalledOnce();
    });

    it("restores cached covers into the output for pages served from cache", async () => {
        mkdirSync(path.join(cacheDir, "v1"), { recursive: true });
        writeFileSync(path.join(cacheDir, "v1", "abc.webp"), "x");
        const copied = await restoreCoverFiles({ outDir, cacheDir });
        expect(copied).toBe(1);
        expect(readdirSync(path.join(outDir, COVER_DIR))).toEqual(["abc.webp"]);
        // Nothing to restore is not an error.
        expect(await restoreCoverFiles({ outDir, cacheDir: path.join(root, "absent") })).toBe(0);
    });
});

it("offers smaller prose variants without replacing originals or authored sizes", async () => {
    writeFileSync(path.join(outDir, "images", "lead.webp"), Buffer.alloc(64 * 1024));
    const first = image("/images/lead.webp", false);
    first.body = 1;
    first.node.attrs.push({ name: "width", value: "900" });
    const second = image("/images/lead.webp", false);
    second.body = 1;
    second.node.attrs.push({ name: "width", value: "1320" });
    const marked = image("/images/lead.webp", false);
    marked.body = 1;
    marked.node.attrs.push({ name: "sizes", value: "42vw" });
    const invalid = image("/images/%zz.webp", false);
    invalid.body = 1;
    const sharp = encoder();
    const context = {
        outDir,
        cacheDir,
        conversions: new Map<string, Promise<CoverVariant | undefined>>(),
        sharp: (() => ({
            ...sharp.factory(),
            metadata: async () => ({ width: 1320, pages: 1 }),
        })) as never,
        dependencies: new Set<string>(),
    };
    await upgradeProseWebps([invalid, first, second, marked], context);
    const attrs = Object.fromEntries(first.node.attrs.map(({ name, value }) => [name, value]));
    expect(attrs.src).toBe("/images/lead.webp");
    expect(attrs.srcset).toMatch(
        /^\/stalux-covers\/[a-f\d]+\.webp 768w, \/images\/lead\.webp 1320w$/u,
    );
    expect(attrs.sizes).toContain("768px");
    expect(second.node.attrs.find(({ name }) => name === "srcset")?.value).toBe(attrs.srcset);
    expect(marked.node.attrs).toHaveLength(2);
    expect(invalid.node.attrs).toHaveLength(1);
    expect(sharp.toBuffer).toHaveBeenCalledOnce();
    expect(sharp.webp).toHaveBeenCalledWith({ quality: 78, effort: 5 });
    expect(context.dependencies).toContain(path.join(outDir, "images/lead.webp"));
});
