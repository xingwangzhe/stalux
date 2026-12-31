#!/usr/bin/env bun

/**
 * Stalux CLI — 主题初始化工具
 *
 * 用法：
 *   bunx stalux init              # 在当前目录初始化内容模板
 *   bunx stalux init my-blog      # 在子目录初始化项目
 *
 * 说明：
 *   - 只在 stalux/ 目录下生成内容配置文件和示例文章
 *   - 不会覆盖已有的 package.json、astro.config.ts、src/content.config.ts
 *   - 静默运行，无交互式问答
 *   - 静默运行，无交互式问答
 */

import { join, resolve } from "node:path";
import { formatInTimeZone, zonedCalendarParts } from "../src/utils/dayjs.ts";

// ---------------------------------------------------------------------------
// 默认内容模板数据
// ---------------------------------------------------------------------------

// 与下方模板的 site.timezone 保持一致；初始化产物不得依赖 CLI 运行机器的本地时区。
const DEFAULT_SITE_TIMEZONE = "Asia/Shanghai";

function timestamp(): string {
    return formatInTimeZone(new Date(), DEFAULT_SITE_TIMEZONE, "yyyy-MM-dd HH:mm:ss");
}

function getConfigTemplate(): string {
    return `import { defineStaluxConfig } from "@xingwangzhe/stalux/config";

export default defineStaluxConfig({
    contentDir: "stalux",
    settings: {
    "site": {
        "lang": "en",
        "title": "My Blog",
        "description": "A blog built with Stalux theme",
        "accentPreset": "amber",
        "url": "https://example.com",
        "timezone": "${DEFAULT_SITE_TIMEZONE}"
    },
    "author": {
        "name": "Your Name",
        "avatar": "/avatar.png",
        "bio": "Blogger & Developer"
    },
    "navs": {
        "items": [
            {
                "title": "Home",
                "link": "/",
                "icon": "house"
            },
            {
                "title": "Archives",
                "link": "/archives",
                "icon": "archive"
            },
            {
                "title": "Tags",
                "link": "/tags",
                "icon": "tag"
            },
            {
                "title": "Categories",
                "link": "/categories",
                "icon": "folder"
            },
            {
                "title": "Words",
                "link": "/words",
                "icon": "quote"
            },
            {
                "title": "Links",
                "link": "/links",
                "icon": "link"
            }
        ]
    },
    "head": {},
    "footer": {
        "buildtime": "${new Date().toISOString()}",
        "copyright": {
            "enabled": true,
            "startYear": ${zonedCalendarParts(new Date(), DEFAULT_SITE_TIMEZONE).year},
            "customText": ""
        },
        "theme": {
            "showPoweredBy": true,
            "showThemeInfo": true
        },
        "beian": {
            "icp": {
                "enabled": false,
                "number": ""
            },
            "security": {
                "enabled": false,
                "text": "",
                "number": ""
            }
        },
        "badges": [
            {
                "label": "Powered by",
                "message": "Astro",
                "color": "orange",
                "style": "flat-square",
                "href": "https://astro.build/"
            }
        ],
        "custom": "<div id="custom-footer-hook"></div>\n"
    },
    "media-links": {
        "items": [
            {
                "icon": "github",
                "link": "https://github.com/yourname"
            }
        ]
    },
    "links": {
        "title": "Links",
        "description": "Friends & Resources",
        "sites": [
            {
                "name": "Astro",
                "description": "The web framework for content-driven websites",
                "link": "https://astro.build",
                "icon": "https://astro.build/favicon.svg"
            }
        ]
    },
    "comment": {
        "enabled": false
    },
    "promote": {
        "export_md": false
    },
    "ai-discovery": {
        "conformance": "disabled"
    },
    "typetexts": {
        "items": [
            "Free for free, not free for charge!",
            "Where's the any key?",
            "Press F12?",
            "Hello World!"
        ]
    }
}
});
`;
}

function getExamplePost(): string {
    const date = timestamp();
    return `---
title: Hello Stalux!
abbrlink: hello-stalux
date: "${date}"
tags: [Stalux, Getting Started]
categories: [Blog]
desc: Welcome to Stalux!
cc: CC-BY-NC-SA-4.0
---

Welcome to **Stalux**!

This is your first post. Edit or delete it, then start writing your own content.

## Features

- 🌙 Dark mode with elegant glassmorphism design
- 🔤 Per-route font subsetting — each page loads only needed characters
- 🔍 Full-text search (Orama)
- 📡 RSS & Atom feeds
- 💬 Comment system (Waline)
- 📊 Mermaid diagrams
- 📐 Math formula rendering
- 🖼️ PhotoSwipe lightbox

For more details, visit [Stalux documentation](https://stalux.needhelp.icu).
`;
}

function getAboutMd(): string {
    return `---
title: About Me
description: About this blog and the author
---

Hello! Welcome to my blog.

This is my personal space where I share technology, life, and thoughts.

## About This Site

- Built with [Astro](https://astro.build) + [Stalux](https://stalux.needhelp.icu)
- Content licensed under CC-BY-NC-SA-4.0
- Source code hosted on GitHub
`;
}

function getWordsTemplate(): string {
    const date = timestamp();
    return `---
source: "Author Name"
link: "https://example.com"
sourceDate: ""
date: "${date}"
---

> A quote or short note...
`;
}

function getWordsExample(): string {
    const date = timestamp();
    return `---
source: "Albert Einstein"
link: "https://example.com"
sourceDate: ""
date: "${date}"
---

> Imagination is more important than knowledge.
`;
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

async function writeIfMissing(filePath: string, label: string, content: string): Promise<void> {
    if (await Bun.file(filePath).exists()) {
        console.log(`  ⏭  ${label} (exists, skipped)`);
        return;
    }

    await Bun.write(filePath, content);
    console.log(`  ✅  ${label}`);
}

async function main([command, targetArg = "."]: string[] = Bun.argv.slice(2)): Promise<void> {
    if (!command || command === "--help" || command === "-h") {
        printHelp();
        return;
    }

    if (command !== "init") {
        console.error(`❌ Unknown command: ${command}`);
        printHelp();
        process.exitCode = 1;
        return;
    }

    const targetPath = resolve(process.cwd(), targetArg);
    const contentRoot = join(targetPath, "stalux");
    console.log(`📦 Initializing Stalux content in ${targetPath}...\n`);

    await writeIfMissing(
        join(targetPath, "stalux.config.ts"),
        "stalux.config.ts",
        getConfigTemplate(),
    );
    const files = {
        "posts/hello-stalux.md": getExamplePost(),
        "about/index.md": getAboutMd(),
        "words/_template.md": getWordsTemplate(),
        "words/einstein-imagination.md": getWordsExample(),
    };
    for (const [file, content] of Object.entries(files)) {
        await writeIfMissing(join(contentRoot, file), `stalux/${file}`, content);
    }

    console.log("\n  ✅  Done! Stalux content initialized.\n");
    printNextSteps();
}

function printHelp() {
    console.log(`
  Stalux — Modern Astro Blog Theme

  Usage:
    stalux init          Initialize Stalux content (configs, posts, pages)
    stalux init my-blog  Initialize in a subdirectory

  What it does:
    - Creates stalux.config.ts (typed site settings)
    - Creates stalux/posts/hello-stalux.md (example post)
    - Creates stalux/about/index.md (about page)
    - Creates stalux/words/ (example quotes)
    - Does NOT overwrite existing files

  Prerequisites:
    1. Create an Astro project:  bun create astro
    2. Install stalux:           bun add @xingwangzhe/stalux
    3. Run init:                 bunx stalux init
`);
}

function printNextSteps() {
    console.log("  📝  Next Steps:");
    console.log("");
    console.log("    1. Add stalux to your astro.config.ts:");
    console.log('       import stalux from "@xingwangzhe/stalux";');
    console.log('       import config from "./stalux.config";  // integrations: [stalux(config)]');
    console.log("");
    console.log("    2. Add content collections to src/content.config.ts:");
    console.log(
        '       import { defineCollections } from "@xingwangzhe/stalux/schemas/collections";',
    );
    console.log(
        '       import config from "../stalux.config";  // export const collections = defineCollections(config);',
    );
    console.log("");
    console.log("    3. Start writing content in stalux/posts/");
    console.log("    4. Run: bun run dev");
    console.log("");
    console.log("  📖  Docs: https://stalux.needhelp.icu");
    console.log("");
}

await main();
