import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defineStaluxConfig, type StaluxSettings } from "../src/config";
import { readBuildSettings } from "../src/internal/build-settings";
import { configSchema } from "../src/schemas/config";

const settings: StaluxSettings = {
    site: { title: "Blog", url: "https://example.org", description: "Notes" },
    author: { name: "Ada", avatar: "/avatar.png", bio: "Writer" },
};

describe("typed settings", () => {
    it("validates inputs and applies site defaults from the collection schema", () => {
        expect(configSchema.parse({ id: "site", ...settings.site })).toMatchObject({
            timezone: "Asia/Shanghai",
            lang: "zh-CN",
        });
        expect(
            configSchema.safeParse({ id: "site", ...settings.site, url: "invalid" }).success,
        ).toBe(false);
    });
    it("rejects invalid field types at compile time", () => {
        expect(defineStaluxConfig({ settings }).settings).toBe(settings);
        // @ts-expect-error the author section is required
        defineStaluxConfig({ settings: { site: settings.site } });
        defineStaluxConfig({
            // @ts-expect-error RSS limit must be numeric
            settings: { ...settings, site: { ...settings.site, rss: { limit: "3" } } },
        });
        // @ts-expect-error unknown section
        defineStaluxConfig({ settings: { ...settings, authors: [] } });
    });
    it("uses legacy YAML only when no settings are configured", () => {
        const root = mkdtempSync(path.join(tmpdir(), "stalux-settings-"));
        try {
            const dir = path.join(root, "content/config");
            mkdirSync(dir, { recursive: true });
            writeFileSync(path.join(dir, "site.yml"), "url: https://legacy.example\n");
            writeFileSync(path.join(dir, "promote.yml"), "export_md: true\n");
            expect(readBuildSettings({ contentDir: "content" }, root)).toEqual({
                site: { url: "https://legacy.example" },
                promote: { export_md: true },
            });
            expect(
                readBuildSettings(defineStaluxConfig({ contentDir: "content", settings }), root),
            ).toBe(settings);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});
