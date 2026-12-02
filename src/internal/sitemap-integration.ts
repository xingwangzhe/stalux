import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import sitemap from "@astrojs/sitemap";
import type { AstroIntegration } from "astro";
import { parse as parseYaml } from "yaml";
import type { StaluxOptions } from "../config";
import { toRoutePath } from "../utils/public-routes";

export function createSitemapIntegrations(
    opt: StaluxOptions,
    hasTrailingSlash: () => boolean,
): AstroIntegration[] {
    const userSitemap = opt.sitemap === true || opt.sitemap === false ? undefined : opt.sitemap;
    const contentDir = opt.contentDir ?? "stalux";
    const promotePath = path.join(process.cwd(), contentDir, "config", "promote.yml");
    const promoteConfig = existsSync(promotePath)
        ? (parseYaml(readFileSync(promotePath, "utf8")) as { export_md?: boolean } | undefined)
        : undefined;
    const exportMarkdown = promoteConfig?.export_md === true;
    const sitePath = path.join(process.cwd(), contentDir, "config", "site.yml");
    const siteConfig = existsSync(sitePath)
        ? (parseYaml(readFileSync(sitePath, "utf8")) as { url?: string } | undefined)
        : undefined;
    const sitemapSite = opt.site ?? siteConfig?.url;
    const defaultFilter = (page: string) =>
        exportMarkdown || !new URL(page).pathname.endsWith(".md");
    const userFilter = userSitemap?.filter;
    const filter = userFilter
        ? (page: string) => defaultFilter(page) && userFilter(page)
        : defaultFilter;
    const customPages = [...(userSitemap?.customPages ?? [])];
    if (exportMarkdown) {
        const postsDir = path.resolve(process.cwd(), contentDir, "posts");
        if (existsSync(postsDir)) {
            for (const filename of readdirSync(postsDir)) {
                if (!(filename.endsWith(".md") || filename.endsWith(".mdx"))) {
                    continue;
                }
                const source = readFileSync(path.join(postsDir, filename), "utf8");
                const opening = source.startsWith("---\r\n")
                    ? 5
                    : source.startsWith("---\n")
                      ? 4
                      : 0;
                if (!opening) continue;
                const closing = source.indexOf("\n---", opening);
                if (closing < 0) continue;
                const frontmatterText = source.slice(opening, closing);
                const frontmatter = frontmatterText.endsWith("\r")
                    ? frontmatterText.slice(0, -1)
                    : frontmatterText;
                const postData = parseYaml(frontmatter) as
                    | { abbrlink?: string | number; draft?: boolean }
                    | undefined;
                if (postData?.draft || postData?.abbrlink == null) continue;
                if (!sitemapSite) continue;
                const normalizedSite = sitemapSite.endsWith("/")
                    ? sitemapSite.slice(0, -1)
                    : sitemapSite;
                const url = new URL(
                    `posts/${encodeURIComponent(String(postData.abbrlink))}.md`,
                    `${normalizedSite}/`,
                );
                customPages.push(url.href);
            }
        }
    }
    return [
        sitemap({
            ...userSitemap,
            customPages,
            filter,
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
                },
            },
        },
    ];
}
