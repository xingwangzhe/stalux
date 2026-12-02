---
title: Footer Configuration Details
tags:
    - Configuration
    - Footer
categories:
    - Theme Config
date: "2025-05-10 15:00:00"
updated: "2026-07-22 12:00:00"
desc: Footer configuration from settings.footer — buildtime, copyright, badges, beian, and custom HTML.
abbrlink: dd30cf92
---

## Overview

Footer configuration is in `settings.footer`:

```ts title="stalux.config.ts · settings"
footer: {
    buildtime: "2025-05-01T10:00:00",
    copyright: {
        enabled: true,
        startYear: 2024,
        customText: ""
    },
    theme: {
        showPoweredBy: true,
        showThemeInfo: true
    },
    beian: {
        icp: {
            enabled: false,
            number: ""
        },
        security: {
            enabled: false,
            text: "Public Security Filing",
            number: "XXXXXXXXXXXX"
        }
    },
    badges: [
        {
            label: "Powered by",
            message: "Astro",
            color: "orange",
            style: "flat-square",
            href: "https://astro.build/"
        },
        {
            title: "Blog Community",
            collapsed: true,
            items: [
                {
                    label: "Community A",
                    message: "Community",
                    color: "green",
                    href: "https://example.com"
                },
                {
                    label: "Community B",
                    message: "Navigation",
                    color: "yellow",
                    href: "https://example.org"
                }
            ]
        }
    ],
    custom: "<div id=\"custom-footer-hook\"></div>\n"
},
```

## Badge Types

| Type        | Fields                                                     | Behavior                                              |
| ----------- | ---------------------------------------------------------- | ----------------------------------------------------- |
| Flat badge  | `label`, `message`, `color`, `style`, `alt`, `href`, `rel` | Renders a single badge                                |
| Badge group | `title`, `collapsed`, `items[]`                            | Collapsible `<details>` with localStorage persistence |

Badges with a `href` render as `target="_blank"` links. The `rel` value defaults to `noopener` (keeps `window.opener` safe, lets the target see the `Referer`); set `rel: ""` to drop it entirely, or override with `rel: "nofollow"` to withhold link equity.

## Common Operations

| Operation             | How                                           |
| --------------------- | --------------------------------------------- |
| Update filing numbers | Enable the toggle and fill in the number      |
| Simplify badges       | Remove items you don't need                   |
| Customize copyright   | Set `customText` or adjust `startYear`        |
| Add scripts           | Place them in `custom` (trusted scripts only) |
