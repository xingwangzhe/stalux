[English](./README.md) | 中文文档

[![CI](https://github.com/xingwangzhe/stalux/actions/workflows/ci.yml/badge.svg?branch=newMain)](https://github.com/xingwangzhe/stalux/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@xingwangzhe/stalux?color=EAB308&label=npm)](https://www.npmjs.com/package/@xingwangzhe/stalux)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

# Stalux

> **v1.70.0 破坏性更新（BREAKING CHANGE）。** 在 `astro.config.ts` 中将 `pagefind` 改为 `orama`，将 `searchCjk` 移到 `orama.cjk`。WebMCP 全文查询的 `source` 改为 `"orama+metadata"`。 [搜索迁移指南](./docs/SEARCH.md)

Astro 博客主题，内置中文字体子集、Orama 搜索、Markdown 渲染、Waline 评论和 Astro ClientRouter 导航。

[在线演示](https://stalux.needhelp.icu) · [完整文档](./docs/README.md) · [快速开始](#快速开始) · [问题反馈](https://github.com/xingwangzhe/stalux/issues)

<p align="center">
  <a href="https://stalux.needhelp.icu">
    <img src="./docs/assets/home.webp" alt="Stalux 首页：暗色玻璃拟态、极繁背景、打字机标题与作者信息" width="1200">
  </a>
</p>

## 快速开始

### 安装到 Astro 项目

```bash
bun create astro                    # 选择 minimal 空模板
cd myblog
bun add @xingwangzhe/stalux         # 主题及全部依赖
bunx stalux init                    # 生成 stalux.config.ts 与 Markdown 示例
```

配置 `astro.config.ts`：

```ts title="astro.config.ts"
import { defineConfig } from "astro/config";
import stalux from "@xingwangzhe/stalux";
import config from "./stalux.config";

export default defineConfig({
    output: "static",
    integrations: [stalux(config)],
});
```

创建 `src/content.config.ts`：

```ts title="src/content.config.ts"
import { defineCollections } from "@xingwangzhe/stalux/schemas/collections";

import config from "../stalux.config";

export const collections = defineCollections(config);
```

```bash
bun run dev   # http://localhost:4321
```

按实际部署域名填写项目配置中的站点地址。

### 从源码运行

```bash
git clone https://github.com/xingwangzhe/stalux.git my-blog
cd my-blog
bun install
bun run dev
```

> 需要 Node.js 26 或更高版本，推荐使用 Bun。完整步骤、插件选项和目录结构见 [快速开始](./docs/GETTING-STARTED.md)。

## 常用配置

在项目根目录创建共享配置。在 `settings.site.accentPreset` 选一个暗色背景用的强调色；不填仍为琥珀金。

```ts title="stalux.config.ts"
import { defineStaluxConfig } from "@xingwangzhe/stalux/config";

export default defineStaluxConfig({
    contentDir: "stalux",
    settings: {
        site: { title: "My blog", description: "Notes", url: "https://example.com", accentPreset: "amber", timezone: "Asia/Shanghai" },
        author: { name: "Alex", avatar: "/avatar.png", bio: "Writer" },
    },
});
```

可选 `amber`、`coral`、`jade`、`sky`、`violet`。正文、徽标和 Waline 使用同一强调色，代码块的语法色独立。其余字段见 [配置说明](./docs/CONFIGURATION.md)。

可单独安装兼容的主题包，并通过顶层 `theme` 切换布局。见[主题分发与覆写](./docs/COMPONENTS.md)。

## 部署

```bash
bun run build     # 生成静态站点到 dist/
bun run preview   # 本地预览生产产物
```

`dist/` 可直接部署到任意静态托管。仓库自带 EdgeOne Pages 配置（固定 Bun 1.4.5 + `--frozen-lockfile`）；缓存目录、产物检查和时区注意事项见 [部署](./docs/DEPLOYMENT.md)。

## 文档

| 文档 | 内容 |
| --- | --- |
| [快速开始](./docs/GETTING-STARTED.md) | 环境要求、两种安装方式、目录结构、开发命令、诊断日志 |
| [配置说明](./docs/CONFIGURATION.md) | `settings` 全量字段、主题色、天气、评论、AI 发现 |
| [功能行为](./docs/FEATURES.md) | 打字机、图注、灯箱、代码主题、归档、软导航、背景 |
| [字体](./docs/FONTS.md) | 中文按页字体子集、缓存、字体许可 |
| [搜索](./docs/SEARCH.md) | `orama` 配置、PT15 索引、`searchKeywords` 与升级迁移 |
| [统计](./docs/ANALYTICS.md) | Google Analytics、Clarity、Umami、Vercount |
| [性能与加载](./docs/PERFORMANCE.md) | 按可见性加载、首屏 CSS、路由预热、响应式背景与逐路由 Lighthouse 验收 |
| [部署](./docs/DEPLOYMENT.md) | 静态构建、EdgeOne、缓存目录、产物检查 |
| [WebMCP](./docs/WEBMCP.md) | 页面内 AI 工具、数据源、启停、polyfill |
| [文章分享卡片](./docs/SOCIAL-CARDS.md) | 头像默认图与文章 `og:image` 覆盖 |
| [组件覆盖](./docs/COMPONENTS.md) | Starlight 风格组件覆盖 |
| [许可](./docs/LICENSING.md) | 主题 MIT 与字体许可范围 |

完整索引与维护文档见 [docs/README.md](./docs/README.md)。

## 许可证

主题代码采用 [MIT License](LICENSE)。内置字体（LXGW WenKai、Google Sans Code、Latin Modern Math 等）保留各自许可，详见 [许可说明](./docs/LICENSING.md)。
