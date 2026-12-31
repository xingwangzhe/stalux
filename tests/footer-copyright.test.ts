import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { zonedCalendarParts } from "../src/utils/dayjs";

/**
 * 页脚版权年份时区回归（2027-01-01 跨年事故）：
 * 北京 2027-01-01 00:20 = UTC 2026-12-31 16:20，
 * EdgeOne Pages 构建机为 UTC，裸 new Date().getFullYear() 会得到 2026，
 * 导致页脚版权年份停留在上一年。年份必须取站点时区（默认 Asia/Shanghai）的日历字段。
 */
describe("footer copyright year", () => {
    it("resolves 2027 for a UTC build instant at the Asia/Shanghai new year", () => {
        const instant = new Date(Date.UTC(2026, 11, 31, 16, 20));
        expect(zonedCalendarParts(instant, "UTC").year).toBe(2026);
        expect(zonedCalendarParts(instant, "Asia/Shanghai").year).toBe(2027);
    });

    it("computes the copyright year from the site timezone, not the machine timezone", () => {
        const source = readFileSync(
            resolve(import.meta.dirname, "../src/components/stalux/footer/FooterCopyright.astro"),
            "utf8",
        );
        expect(source).toContain('import { zonedCalendarParts } from "@utils/dayjs";');
        expect(source).toMatch(
            /zonedCalendarParts\(new Date\(\),\s*siteConfig\.timezone\s*\|\|\s*"Asia\/Shanghai"\)\.year/u,
        );
        expect(source).not.toContain("new Date().getFullYear()");
    });
});
