/**
 * Stalux 集成配置选项
 *
 * 用户在 astro.config.mjs 中传入这些选项来自定义主题行为。
 */

import type { SitemapOptions } from "@astrojs/sitemap";

import type { ExpressiveCodeOptions } from "./expressive-code.ts";
import type { StaluxComponentKey } from "./internal/override.ts";
import type { StaluxTheme } from "./theme.ts";

/** 用户可覆盖的组件映射 */
export type ComponentOverrideMap = Partial<Record<StaluxComponentKey, string>>;

/** 内容集合路径配置 */
export interface ContentPaths {
    /** 内容根目录，默认为 "stalux" */
    root?: string;
    /** 文章目录，相对于 root */
    posts?: string;
    /** 配置目录，相对于 root */
    config?: string;
    /** 关于页面目录，相对于 root */
    about?: string;
    /** 随想目录，相对于 root */
    words?: string;
}

/** Analytics 配置 */
export interface AnalyticsConfig {
    googleAnalyticsId?: string;
    bingClarityId?: string;
    umami?: {
        id: string;
        url: string;
    };
}

/** Stalux 集成选项 */
export interface StaluxOptions {
    /** Reusable layout and component preset. Site component overrides take precedence. */
    theme?: StaluxTheme;

    /** Settings supplied to the Astro content loader in place of YAML files. */
    settings?: StaluxSettings;
    /** 内容目录路径（默认 "stalux"） */
    contentDir?: string;

    /** 内容子目录路径覆盖 */
    contentPaths?: ContentPaths;

    /** 组件覆盖映射 */
    components?: ComponentOverrideMap;

    /** Analytics 配置 */
    analytics?: AnalyticsConfig;

    /** Orama search settings. Pass false to disable search. */
    orama?: boolean | { cjk?: boolean };

    /** 开发工具栏应用（默认 true） */
    devToolbar?: boolean;

    /** 站点 URL（默认从 astro.config 读取） */
    site?: string;

    /**
     * 是否自动打包 @astrojs/sitemap（默认 true）。
     * 传 false 关闭；传对象自定义选项（filter 会与默认的 .md 源码端点过滤叠加）。
     */
    sitemap?: boolean | SitemapOptions;

    /**
     * 是否自动打包 Expressive Code（默认 true，带代码块行号插件，固定 dark-plus 暗色主题）。
     * 传 false 关闭；传对象自定义主题/样式等选项。
     */
    expressiveCode?: boolean | ExpressiveCodeOptions;
}

type ConfigInput = import("astro/zod").z.input<typeof import("./schemas/config.ts").configSchema>;
type SettingSections = {
    [Key in ConfigInput["id"]]: Omit<Extract<ConfigInput, { id: Key }>, "id">;
};

/** Site and author are required by the layout. Other sections enable additional features. */
export type StaluxSettings = Pick<SettingSections, "site" | "author"> &
    Partial<Omit<SettingSections, "site" | "author">>;

/** Share one configuration between the Astro integration and content collections. */
export function defineStaluxConfig(
    options: StaluxOptions & { settings: StaluxSettings },
): StaluxOptions & { settings: StaluxSettings };
export function defineStaluxConfig(options: StaluxOptions): StaluxOptions;
export function defineStaluxConfig(options: StaluxOptions): StaluxOptions {
    return options;
}
