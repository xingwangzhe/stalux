import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { codeFontVariants } from "../src/internal/code-font";

const fontPath = Bun.fileURLToPath(
    new URL("../src/assets/fonts/GoogleSansCode.woff2", import.meta.url),
);

function includesPoint(ranges: readonly string[] | undefined, point: number): boolean {
    return (ranges ?? []).some((range) => {
        const [start, end = start] = range
            .slice(2)
            .split("-")
            .map((hex) => Number.parseInt(hex, 16));
        return start !== undefined && end !== undefined && start <= point && point <= end;
    });
}

describe("code font variants", () => {
    const logger = { warn: vi.fn() };
    let cacheDir: string;

    beforeEach(async () => {
        cacheDir = await mkdtemp(join(tmpdir(), "stalux-code-font-"));
        logger.warn.mockClear();
    });

    afterEach(async () => {
        await rm(cacheDir, { recursive: true, force: true });
    });

    it("serves common code glyphs from a smaller font and retains extended coverage", async () => {
        const variants = await codeFontVariants(fontPath, cacheDir, logger);
        expect(variants).toHaveLength(2);
        const [extended, common] = variants;
        expect(extended?.src).toEqual([fontPath]);
        expect(common).toBeDefined();
        if (!common) return;
        const subset = Bun.file(common.src[0]);
        expect(await subset.slice(0, 4).text()).toBe("wOF2");
        expect(subset.size).toBeLessThan(Bun.file(fontPath).size);
        for (const character of "A9→─é\u0301") {
            const point = character.codePointAt(0) ?? 0;
            expect(includesPoint(common.unicodeRange, point)).toBe(true);
            expect(includesPoint(extended?.unicodeRange, point)).toBe(false);
        }
        expect(includesPoint(extended?.unicodeRange, 0x112)).toBe(true);
        expect(includesPoint(common.unicodeRange, 0x112)).toBe(false);
        expect(includesPoint(extended?.unicodeRange, 0x4e2d)).toBe(false);
    });

    it("preserves a project override and falls back when the subset cache cannot be written", async () => {
        const override = Bun.fileURLToPath(
            new URL("../src/assets/fonts/GoogleSansCode-Italic.woff2", import.meta.url),
        );
        const original = (path: string) => [{ weight: "100 900", style: "normal", src: [path] }];
        expect(await codeFontVariants(override, cacheDir, logger)).toEqual(original(override));
        expect(logger.warn).not.toHaveBeenCalled();

        const blocked = join(cacheDir, "file-in-place-of-cache");
        await Bun.write(blocked, "not a directory");
        expect(await codeFontVariants(fontPath, blocked, logger)).toEqual(original(fontPath));
        expect(logger.warn).toHaveBeenCalledOnce();
    });
});
