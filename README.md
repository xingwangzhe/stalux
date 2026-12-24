[中文文档](./README_CN.md) | English

[![CI](https://github.com/xingwangzhe/stalux/actions/workflows/ci.yml/badge.svg?branch=newMain)](https://github.com/xingwangzhe/stalux/actions/workflows/ci.yml)
[![npm version](https://img.shields.io/npm/v/@xingwangzhe/stalux?color=EAB308&label=npm)](https://www.npmjs.com/package/@xingwangzhe/stalux)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

# Stalux

Astro blog theme with CJK font subsetting, Orama search, Markdown rendering, Waline comments and Astro ClientRouter navigation.

> **BREAKING CHANGE in v1.70.0.** In `astro.config.ts`, replace `pagefind` with `orama` and move `searchCjk` to `orama.cjk`. WebMCP now reports `source: "orama+metadata"` for full-text search. [Search migration guide](./docs/SEARCH.md)

[Live demo](https://stalux.needhelp.icu) · [Documentation](./docs/README.md) · [Quick start](#quick-start) · [Issues](https://github.com/xingwangzhe/stalux/issues)

<p align="center">
  <a href="https://stalux.needhelp.icu">
    <img src="./docs/assets/home.webp" alt="Stalux homepage: dark glassmorphism, maximalist background, typewriter heading and author card" width="1200">
  </a>
</p>

## Quick start

### Install in an Astro project

```bash
bun create astro                    # Choose the minimal template
cd myblog
bun add @xingwangzhe/stalux         # Theme and all dependencies
bunx stalux init                    # Generate stalux.config.ts and sample Markdown
```

Configure `astro.config.ts`:

```ts title="astro.config.ts"
import { defineConfig } from "astro/config";
import stalux from "@xingwangzhe/stalux";
import config from "./stalux.config";

export default defineConfig({
    output: "static",
    integrations: [stalux(config)],
});
```

Create `src/content.config.ts`:

```ts title="src/content.config.ts"
import { defineCollections } from "@xingwangzhe/stalux/schemas/collections";

import config from "../stalux.config";

export const collections = defineCollections(config);
```

```bash
bun run dev   # http://localhost:4321
```

Edit the generated project configuration and keep its site URL aligned with your deployment URL.

### Run from source

```bash
git clone https://github.com/xingwangzhe/stalux.git my-blog
cd my-blog
bun install
bun run dev
```

> Requires Node.js 26 or newer; Bun is recommended. See [Getting started](./docs/GETTING-STARTED.md) for complete steps, integration options and the content layout.

## Configuration

Create the shared module at the project root. Choose an optional dark-canvas palette in `settings.site.accentPreset`.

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

Choose `amber` (default), `coral`, `jade`, `sky` or `violet` for prose, badges and Waline. The code-block palette stays independent. See [Configuration](./docs/CONFIGURATION.md) for every field.

Install a compatible theme package and pass its export as the top-level `theme` option. See [Theme layouts and overrides](./docs/COMPONENTS.md).

## Deployment

```bash
bun run build     # Build the static site into dist/
bun run preview   # Preview the production build locally
```

`dist/` can be deployed to any static host. The repository ships an EdgeOne Pages configuration (pinned Bun 1.4.5 + `--frozen-lockfile`); cache directories, output checks and timezone notes are covered in [Deployment](./docs/DEPLOYMENT.md).

## Documentation

The detailed documentation is currently maintained in Chinese.

| Document | Contents |
| --- | --- |
| [Getting started](./docs/GETTING-STARTED.md) | Requirements, both install modes, layout, commands, diagnostics |
| [Configuration](./docs/CONFIGURATION.md) | Every `settings` field, color, weather, comments, AI discovery |
| [Features](./docs/FEATURES.md) | Typewriter, captions, lightbox, code theme, archives, soft navigation, backgrounds |
| [Fonts](./docs/FONTS.md) | Per-page CJK subsets, caches, font licenses |
| [Search](./docs/SEARCH.md) | `orama` settings, PT15 index, `searchKeywords` and migration |
| [Analytics](./docs/ANALYTICS.md) | Google Analytics, Clarity, Umami, Vercount |
| [Performance](./docs/PERFORMANCE.md) | Visibility-based loading, first-screen CSS, route preload, responsive backgrounds and Lighthouse checks |
| [Deployment](./docs/DEPLOYMENT.md) | Static build, EdgeOne, caches, output checks |
| [WebMCP](./docs/WEBMCP.md) | In-page AI tools, data sources, enable/disable, polyfill |
| [Social cards](./docs/SOCIAL-CARDS.md) | Author avatar and per-post `og:image` override |
| [Components](./docs/COMPONENTS.md) | Starlight-style component overrides |
| [License](./docs/LICENSING.md) | MIT theme code and font license scope |

The full index, including maintainer docs, is in [docs/README.md](./docs/README.md).

## License

Theme code is [MIT licensed](LICENSE). Bundled fonts (LXGW WenKai, Google Sans Code, Latin Modern Math and others) keep their own licenses; see [Licensing](./docs/LICENSING.md).
