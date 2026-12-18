import sitemap from "@astrojs/sitemap";
import type { AstroIntegration } from "astro";
import type { StaluxOptions } from "../config";
import { toRoutePath } from "../utils/public-routes";
import { isSitemapPage } from "./sitemap-policy";

export function createSitemapIntegrations(
    opt: StaluxOptions,
    hasTrailingSlash: () => boolean,
    excludedPages: ReadonlySet<string>,
): AstroIntegration[] {
    const userSitemap = opt.sitemap === true || opt.sitemap === false ? undefined : opt.sitemap;
    let site: string | undefined;
    let basePath = "/";
    return [
        sitemap({
            ...userSitemap,
            filter: (page) =>
                isSitemapPage(page, excludedPages, basePath) &&
                (userSitemap?.filter?.(page) ?? true),
            async serialize(item) {
                const next = userSitemap?.serialize ? await userSitemap.serialize(item) : item;
                if (!next) return next;
                const url = new URL(next.url);
                url.pathname = toRoutePath(url.pathname, hasTrailingSlash());
                next.url = url.href;
                return next;
            },
        }),
        {
            name: "stalux/sitemap-alias",
            hooks: {
                "astro:config:done": ({ config }) => {
                    site = config.site ? new URL(config.base, config.site).href : undefined;
                    basePath = config.base.endsWith("/") ? config.base : config.base + "/";
                },
                // Run after @astrojs/sitemap has written its output.
                "astro:build:done": async ({ dir, logger }) => {
                    const base = userSitemap?.filenameBase ?? "sitemap";
                    const source = new URL(`${base}-0.xml`, dir);
                    if (!(await Bun.file(source).exists())) return;
                    const sourceXml = await Bun.file(source).text();
                    // Keep every URL discoverable when a site uses multiple chunks.
                    const index = new URL(`${base}-index.xml`, dir);
                    const indexXml = await Bun.file(index).text();
                    const hasMultipleSitemaps = (indexXml.match(/<sitemap>/gu)?.length ?? 0) > 1;
                    await Bun.write(
                        new URL("sitemap.xml", dir),
                        hasMultipleSitemaps ? indexXml : sourceXml,
                    );
                    logger.info("Generated sitemap.xml");
                    const robots = new URL("robots.txt", dir);
                    if (site && !(await Bun.file(robots).exists())) {
                        const sitemapUrl = new URL(
                            "sitemap.xml",
                            site.endsWith("/") ? site : site + "/",
                        );
                        await Bun.write(
                            robots,
                            `User-agent: *\nAllow: /\n\nSitemap: ${sitemapUrl.href}\n`,
                        );
                    }
                },
            },
        },
    ];
}
