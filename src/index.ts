/// <reference path="./env.d.ts" />
import { readBuildSettings } from "./internal/build-settings";
import { codeFontVariants } from "./internal/code-font";
import { compactStylesPlugin } from "./internal/compact-styles.ts";
import { modernCssTargets } from "./internal/modern-css.ts";
import { nativeMarkdownPlugin } from "./internal/native-markdown.ts";
import { createSitemapIntegrations } from "./internal/sitemap-integration";
import { optimizeStaticOutput } from "./internal/static-output";
import { styleNames } from "./internal/style-names.generated.ts";
import { swupDebugPlugin } from "./internal/swup-debug-plugin.ts";
/**
 * Stalux — Astro 博客主题集成入口
 *
 * 可作为：
 * 1. Astro Integration（插件模式）：`integrations: [stalux()]`
 * 2. 源码模板（Template 模式）：额外提供 create-stalux CLI 脚手架
 *
 * 基于 Astro 7.1.3 Integration API（astro:config:setup / injectRoute / injectScript）
 */

import path from "node:path";
import { mermaidHast, mermaidMdast } from "@xingwangzhe/satteri-mermaid";
import { photoswipe } from "@xingwangzhe/satteri-photoswipe";
import type { AstroIntegration, AstroIntegrationLogger } from "astro";
import { fontProviders } from "astro/config";
import type { StaluxOptions } from "./config";
import { expressiveCode } from "./expressive-code";
import { staluxComponentsAlias } from "./internal/components-plugin";
import { resolveFontInputs } from "./internal/font-slices";
import { createInjectedRoutes } from "./internal/injected-routes";
import { markdownPropagationPlugin } from "./internal/markdown-propagation";
import { isPluginProject } from "./internal/project-mode";
import { syncBackgroundSvgs, syncFontAssets } from "./internal/public-assets";
import { createRuntimeCacheKey } from "./internal/runtime-cache-key";
import {
    appendUniquePlugin,
    collectPluginNames,
    prepareSatteriProcessor,
} from "./internal/satteri-config";
import { createViteAliases } from "./internal/vite-aliases";
import { featureFlagsHast, featureFlagsMdast } from "./plugins/feature-flags";
import { imageCaptions } from "./plugins/image-captions";
import { imageDimensions } from "./plugins/image-dimensions";
import { temml } from "./plugins/satteri-temml";
import { describeError } from "./utils/diagnostics";

// 代码字体通过 Astro Fonts API 注入；正文字体由 native N-API 生成共享壳层与页面子集。
async function buildFontsConfig(
    logger: AstroIntegrationLogger,
    cacheDir: string,
    codeNormal: string,
    codeItalic?: string,
) {
    const normal = await codeFontVariants(codeNormal, cacheDir, logger);
    return [
        {
            provider: fontProviders.local(),
            name: "Google Sans Code",
            cssVariable: "--font-code",
            display: "optional" as const,
            fallbacks: ["JetBrains Mono", "Fira Code", "Consolas", "Courier New", "monospace"],
            optimizedFallbacks: true,
            options: {
                variants: [
                    ...normal,
                    ...(codeItalic
                        ? [{ weight: "100 900", style: "italic", src: [codeItalic] }]
                        : []),
                ],
            },
        },
    ];
}

// ---------------------------------------------------------------------------
// 集成入口
// ---------------------------------------------------------------------------

/**
 * Stalux 博客主题集成
 *
 * @example
 * ```ts
 * // astro.config.mjs
 * import { defineConfig } from "astro/config";
 * import stalux from "stalux";
 *
 * export default defineConfig({
 *   integrations: [stalux({ contentDir: "./content" })]
 * });
 * ```
 */
export function stalux(options: StaluxOptions = {}): AstroIntegration[] {
    if ("pagefind" in options || "searchCjk" in options) {
        throw new Error("Stalux 1.70: replace pagefind with orama and searchCjk with orama.cjk");
    }
    const searchEnabled = options.orama !== false;
    const searchCjk = typeof options.orama === "object" ? (options.orama.cjk ?? true) : true;
    const opt: StaluxOptions = {
        contentDir: options.contentDir ?? "stalux",
        devToolbar: options.devToolbar ?? true,
        sitemap: options.sitemap ?? true,
        expressiveCode: options.expressiveCode ?? true,
        ...options,
    };

    let publicDir = "";
    let cacheDir = "";

    let trailingSlash = false;
    const excludedPages = new Set<string>();
    let siteOrigin: string | undefined;
    let bodyFont: Buffer | undefined;

    const coreIntegration: AstroIntegration = {
        name: "stalux",
        hooks: {
            "astro:config:setup": async ({
                injectRoute,
                injectScript,
                updateConfig,
                addDevToolbarApp,
                addMiddleware,
                config,
                command,
                logger,
            }) => {
                trailingSlash = config.trailingSlash === "always";
                const started = performance.now();
                const isPluginMode = isPluginProject(config.root, new URL("../", import.meta.url));
                const configLogger = logger.fork("stalux/config");
                const routesLogger = logger.fork("stalux/routes");
                const markdownLogger = logger.fork("stalux/markdown");
                const fontsLogger = logger.fork("stalux/fonts");
                configLogger.debug(`setup started; mode=${isPluginMode ? "plugin" : "source"}`);
                const srcDir = Bun.fileURLToPath(new URL(".", import.meta.url));
                const runtimeCacheKey = await createRuntimeCacheKey(
                    path.join(srcDir, "scripts"),
                    path.resolve(srcDir, "../package.json"),
                    path.join(srcDir, "styles"),
                    JSON.stringify([styleNames, modernCssTargets, trailingSlash, opt.settings]) +
                        (await Bun.file(path.join(srcDir, "internal/compact-styles.ts")).text()) +
                        (await Bun.file(path.join(srcDir, "internal/offscreen-layout.ts")).text()),
                    opt.settings
                        ? undefined
                        : path.resolve(
                              Bun.fileURLToPath(config.root),
                              opt.contentDir ?? "stalux",
                              "config",
                          ),
                );

                // 1. 注入 Vite 别名 + 组件覆盖插件
                updateConfig({
                    // Reuse shared theme CSS across routes instead of embedding the full bundle.
                    // Respect callers that explicitly request inline styles.
                    build: {
                        inlineStylesheets:
                            config.build.inlineStylesheets === "always" ? "always" : "never",
                    },
                    vite: {
                        optimizeDeps: {
                            exclude: ["@w3c/webmcp-polyfill"],
                            // Discover lazy page features before the first visit:
                            // Vite re-optimization would otherwise reload the
                            // entire document midway through a Swup navigation.
                            include: [
                                "swup",
                                "@swup/a11y-plugin",
                                "@swup/body-class-plugin",
                                "@swup/fragment-plugin",
                                "@swup/parallel-plugin",
                                "@swup/route-name-plugin",
                                "@swup/scripts-plugin",
                                "@swup/head-plugin",
                                "@swup/js-plugin",
                                "@swup/preload-plugin",
                                "@swup/scroll-plugin",
                                "@microsoft/clarity",
                                "@xingwangzhe/tags-cloud",
                                "photoswipe",
                                "photoswipe/lightbox",
                            ].map((id) => (isPluginMode ? `@xingwangzhe/stalux > ${id}` : id)),
                        },
                        css: { lightningcss: { targets: modernCssTargets } },
                        build: {
                            target: config.vite.build?.target ?? "esnext",
                            cssMinify: "lightningcss",
                            // 默认不产出 sourcemap；消费方显式开启时（如 SONDA=1 做体积分析）尊重其设置
                            sourcemap: config.vite.build?.sourcemap ?? false,
                        },
                        resolve: {
                            alias: createViteAliases(
                                srcDir,
                                Bun.fileURLToPath(config.root),
                                opt.theme,
                                opt.components,
                            ),
                        },
                        plugins: [
                            swupDebugPlugin(command === "dev" || Bun.env.STALUX_SWUP_DEBUG === "1"),
                            ...(command === "build"
                                ? [
                                      nativeMarkdownPlugin(srcDir),
                                      markdownPropagationPlugin(),
                                      compactStylesPlugin(srcDir),
                                  ]
                                : []),
                            staluxComponentsAlias(opt.components, logger.fork("stalux/components")),
                        ],
                        define: {
                            "import.meta.env.STALUX_SWUP_DEBUG": JSON.stringify(
                                Bun.env.STALUX_SWUP_DEBUG === "1",
                            ),
                            __STALUX_TRAILING_SLASH__: JSON.stringify(trailingSlash),
                            __STALUX_ORAMA_ENABLED__: JSON.stringify(searchEnabled),
                            __STALUX_SEARCH_CJK__: JSON.stringify(searchCjk),
                            __STALUX_COMPACT_STYLES__: JSON.stringify(command === "build"),
                            __STALUX_DEBUG__: JSON.stringify(
                                Bun.env.STALUX_DEBUG === "1" || Bun.argv.includes("--verbose"),
                            ),
                            __STALUX_RUNTIME_CACHE_KEY__: JSON.stringify(runtimeCacheKey),
                        },
                    },
                });

                injectScript("page", `import "${srcDir}/scripts/core-runtime.ts";`);

                if (searchEnabled) {
                    injectRoute({
                        pattern: "/orama/[artifact].bin",
                        entrypoint: new URL("./internal/orama-search-endpoint.ts", import.meta.url),
                        prerender: true,
                    });
                }

                // 3. 注入所有页面路由（仅插件模式，源码模式下使用文件路由）
                if (isPluginMode) {
                    const routes = createInjectedRoutes(new URL(".", import.meta.url));
                    for (const route of routes) {
                        injectRoute(route);
                    }
                    routesLogger.debug(`injected ${routes.length} routes`);
                    for (const route of routes) routesLogger.debug(`route=${route.pattern}`);
                } else {
                    routesLogger.debug("source mode; file-based routing active");
                }

                // 4. 可选：添加 Dev Toolbar 应用
                if (opt.devToolbar) {
                    addDevToolbarApp({
                        id: "stalux",
                        name: "Stalux",
                        icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>',
                        entrypoint: Bun.fileURLToPath(
                            new URL("./internal/dev-toolbar.ts", import.meta.url),
                        ),
                    });
                }

                configLogger.debug(
                    `contentDir=${opt.contentDir}; toolbar=${opt.devToolbar}; orama=${searchEnabled}`,
                );

                // 5. 注入 satteri 插件（Mermaid/字数统计/特性标记/数学公式/PhotoSwipe），按插件 name 去重
                // 两种模式都由集成补齐默认插件。Astro 7 的 markdown.processor 默认为 satteri()，
                // 消费方即使完全不配置 processor，这里也会对默认 processor 的 options 做幂等合并：
                //   - features：默认开启 math / frontmatter / gfm / smartPunctuation（用户显式 false 则尊重）
                //   - mdastPlugins：mermaidMdast + temml（数学公式）+ featureFlagsMdast（字数统计）
                //   - hastPlugins：photoswipe（图片灯箱）+ imageCaptions（图注）+ mermaidHast + featureFlagsHast
                // 去重是必须的：重复注册 Mermaid 或 featureFlagsMdast 会导致渲染异常或字数统计翻倍。
                try {
                    const processorOptions = prepareSatteriProcessor(config.markdown?.processor);
                    if (processorOptions) {
                        const seen = collectPluginNames(processorOptions);
                        appendUniquePlugin(processorOptions.mdastPlugins, mermaidMdast(), seen);
                        appendUniquePlugin(
                            processorOptions.mdastPlugins,
                            temml(undefined, markdownLogger),
                            seen,
                        );
                        appendUniquePlugin(processorOptions.mdastPlugins, featureFlagsMdast, seen);
                        appendUniquePlugin(
                            processorOptions.hastPlugins,
                            mermaidHast({
                                responsive: true,
                                theme: "dark",
                                themeVariables: { background: "transparent" },
                                themeOverrides: { clusterBorder: "#cccccc" },
                            }),
                            seen,
                        );
                        // Dimensions must land before PhotoSwipe copies them onto the link.
                        appendUniquePlugin(processorOptions.hastPlugins, imageDimensions, seen);
                        appendUniquePlugin(processorOptions.hastPlugins, photoswipe(), seen);
                        appendUniquePlugin(processorOptions.hastPlugins, imageCaptions, seen);
                        appendUniquePlugin(processorOptions.hastPlugins, featureFlagsHast, seen);
                        markdownLogger.debug(
                            "injected satteri plugins (mermaid/temml/photoswipe/image-captions/feature-flags)",
                        );
                    } else {
                        markdownLogger.warn(
                            "markdown.processor 不是 satteri，无法注入字数统计/数学公式/PhotoSwipe 插件。" +
                                "请在 astro.config 中配置 `processor: satteri({...})`。",
                        );
                    }
                } catch (error) {
                    markdownLogger.warn(`注入 markdown 插件失败: ${describeError(error)}`);
                }

                const settingsUrl = readBuildSettings(
                    opt,
                    Bun.fileURLToPath(config.root),
                ).site?.url.replace(/\/+$/u, "");
                if (settingsUrl) {
                    const configuredSite = config.site?.replace(/\/+$/u, "");
                    if (!configuredSite || configuredSite === "https://example.com") {
                        updateConfig({ site: settingsUrl });
                    } else if (configuredSite !== settingsUrl) {
                        logger.warn(
                            `astro.config site (${configuredSite}) differs from Stalux settings.site.url (${settingsUrl})`,
                        );
                    }
                }

                // 7. 字体：生产构建生成共享壳层与页面子集，dev 只处理当前 HTML 请求。
                try {
                    const sliced = await resolveFontInputs(
                        Bun.fileURLToPath(config.root),
                        fontsLogger,
                    );
                    if (sliced) {
                        bodyFont = sliced.fontBuffer;
                        updateConfig({
                            fonts: await buildFontsConfig(
                                fontsLogger,
                                Bun.fileURLToPath(new URL("stalux-code-fonts/", config.cacheDir)),
                                sliced.codeNormal,
                                sliced.codeItalic,
                            ),
                        });
                        if (command === "dev") {
                            const entrypoint = new URL(
                                "./internal/dev-page-font.ts",
                                import.meta.url,
                            );
                            // Both entries are development-only: the font handler serves the same
                            // content-addressed files produced by the HTML middleware.
                            addMiddleware({ entrypoint, order: "pre" });
                            injectRoute({
                                pattern: "/_stalux-dev-fonts/[font].woff2",
                                entrypoint,
                                prerender: false,
                            });
                            updateConfig({
                                vite: {
                                    define: {
                                        __STALUX_DEV_FONT_CONFIG__: JSON.stringify({
                                            source: sliced.fontPath,
                                            cache: path.join(
                                                Bun.fileURLToPath(config.cacheDir),
                                                "stalux-dev-page-fonts",
                                            ),
                                        }),
                                    },
                                },
                            });
                        }
                        fontsLogger.debug(
                            "injected code font via Astro Fonts API; page body subsets use native N-API",
                        );
                    }
                } catch (error) {
                    fontsLogger.warn(`font injection failed: ${describeError(error)}`);
                }
                configLogger.info(`initialized in ${(performance.now() - started).toFixed(1)}ms`);
            },

            // Read final paths after every integration has finished updating configuration.
            // Public assets must exist before Astro creates its Vite server/build asset pipeline.
            "astro:config:done": async ({ config, logger }) => {
                trailingSlash = config.trailingSlash === "always";
                siteOrigin = config.site ? new URL(config.site).origin : undefined;
                const srcDir = Bun.fileURLToPath(new URL(".", import.meta.url));
                publicDir = Bun.fileURLToPath(config.publicDir);
                cacheDir = Bun.fileURLToPath(config.cacheDir);
                const assetsLogger = logger.fork("stalux/assets");
                try {
                    await syncFontAssets(srcDir, publicDir);
                    const { copied, skipped } = await syncBackgroundSvgs(srcDir, publicDir);
                    if (copied > 0) {
                        assetsLogger.info(`同步背景 SVG ${copied} 个（跳过 ${skipped} 个不变）`);
                    } else if (skipped > 0) {
                        assetsLogger.debug(`背景 SVG 无变化（跳过 ${skipped} 个）`);
                    }
                } catch (error) {
                    assetsLogger.warn(`同步主题静态资源失败: ${describeError(error)}`);
                }
            },

            "astro:build:done": async ({ dir, logger }) => {
                excludedPages.clear();
                await optimizeStaticOutput({
                    excludedPages,
                    outDir: Bun.fileURLToPath(dir),
                    publicDir,
                    cacheDir,
                    siteOrigin,
                    trailingSlash,
                    bodyFont,
                    logger: logger.fork("stalux/build"),
                });
            },
        },
    };

    // 打包内置集成：Astro 的 integrations 配置支持嵌套数组并自动展平（schema 里 val.flat(Infinity)），
    // 因此这里返回 [coreIntegration, sitemap, expressiveCode]，让消费方一行 `integrations: [stalux()]` 即可完成配置。
    const bundled: AstroIntegration[] = [coreIntegration];

    if (opt.sitemap !== false) {
        bundled.push(...createSitemapIntegrations(opt, () => trailingSlash, excludedPages));
    }

    if (opt.expressiveCode !== false) {
        const ecOptions = opt.expressiveCode === true ? undefined : opt.expressiveCode;
        bundled.push(expressiveCode(ecOptions));
    }

    return bundled;
}

/** @alias Public default-import form of the named integration export. */
export default stalux;

// 便捷导出：带默认行号的 Expressive Code 集成（也可从 @xingwangzhe/stalux/expressive-code 导入）
export { expressiveCode } from "./expressive-code";
export {
    defineTheme,
    type HomeLayoutProps,
    type LayoutProps,
    type PostLayoutProps,
    type StaluxTheme,
} from "./theme";
