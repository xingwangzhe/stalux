---
title: Waline Comment System Configuration
tags:
    - Configuration
    - Comments
    - Waline
categories:
    - Theme Config
date: "2025-05-10 16:00:00"
updated: "2026-07-22 00:00:00"
desc: Comment system configuration from settings.comment — enable/disable toggle and Waline integration settings.
abbrlink: f4442947
---

## settings.comment — Comment System

Property in `stalux.config.ts`: `settings.comment`

```ts title="stalux.config.ts · settings"
comment: {
    enabled: false,
    waline: {
        serverURL: "https://walines.xingwangzhe.fun",
        lang: "zh-CN",
        login: "force",
        dark: true,
        reaction: false,
        meta: [
            "nick",
            "mail",
            "link"
        ],
        requiredMeta: [],
        commentSorting: "latest",
        wordLimit: 200,
        pageSize: 10,
        recaptchaV3Key: "",
        turnstileKey: ""
    }
},
```

### Key Fields

| Field                 | Description                                                                         |
| --------------------- | ----------------------------------------------------------------------------------- |
| `enabled`             | Global toggle. Set to `true` to enable comments on all pages                        |
| `waline.serverURL`    | **Required** for Waline to work. Points to your Waline server                       |
| `waline.login`        | `"enable"` — allow anyone; `"force"` — require login; `"disable"` — no login needed |
| `waline.meta`         | User info fields collected from commenters                                          |
| `waline.requiredMeta` | Fields that must be filled in (subset of `meta`)                                    |

### Getting Started

1. Deploy a Waline server (see [Waline docs](https://waline.js.org/))
2. Set `enabled: true` and fill in `waline.serverURL`
3. Adjust other settings as needed
4. Test by leaving a comment on any post

### Common Modifications

| Operation              | How                                                            |
| ---------------------- | -------------------------------------------------------------- |
| Toggle comments on/off | Change `enabled`                                               |
| Switch Waline server   | Update `serverURL`                                             |
| Enable anti-spam       | Set `recaptchaV3Key` or `turnstileKey`                         |
| Change sort order      | Set `commentSorting` to `"latest"`, `"oldest"`, or `"hottest"` |
