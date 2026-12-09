import { defineStaluxConfig } from "./src/config.ts";

export default defineStaluxConfig({
    contentDir: "stalux",
    settings: {
        promote: {
            // Optional llm_promote text accepts {author}, {url}, {title}, and {cc}. Leave it empty to disable.
            export_md: true,
        },
        author: {
            name: "xingwangzhe",
            avatar: "/avatar.png",
            bio: "Blog Theme Stalux",
        },
        head: {
            // Use a Clarity project ID here. For GA4 set googleAnalyticsId (G-XXXXXXXXXX). Umami takes both id and url.
            bingClarityId: "xzof1nwskv",
            // Custom HTML inserted into the document head.
            anyhead: "",
        },
        links: {
            description: "Connect and share with the community",
            sites: [
                {
                    description:
                        "A powerful JavaScript animation library for creating complex animation effects.",
                    icon: "https://animejs.com/assets/images/favicon.png",
                    link: "https://animejs.com/",
                    name: "animejs",
                },
                {
                    description:
                        "A modern static site generator for building content-rich websites.",
                    icon: "https://astro.build/favicon.svg",
                    link: "https://astro.build/",
                    name: "Astro",
                },
                {
                    description:
                        "A clean and beautiful open-source icon library for various design projects.",
                    icon: "https://feathericons.com/favicon.ico",
                    link: "https://feathericons.com/",
                    name: "feather-icons",
                },
                {
                    description:
                        "Provides open, detailed, and easy-to-understand information about web standards.",
                    icon: "https://developer.mozilla.org/favicon.ico",
                    link: "https://developer.mozilla.org/",
                    name: "MDN",
                },
                {
                    description:
                        "An open-source icon library with thousands of brand icons for web and app design.",
                    icon: "https://simpleicons.org/icons/simpleicons.svg",
                    link: "https://simpleicons.org/",
                    name: "simple-icons",
                },
            ],
            title: "Helpful Links",
        },
        typetexts: {
            items: [
                "Free for free, not free for charge!",
                "Where's the any key?",
                "Press F12?",
                "Hello World!",
            ],
        },
        footer: {
            badges: [
                {
                    alt: "Powered by Astro",
                    color: "orange",
                    href: "https://astro.build/",
                    label: "Powered by",
                    message: "Astro",
                    style: "flat-square",
                },
                {
                    alt: "Theme: Stalux",
                    color: "blueviolet",
                    href: "https://github.com/xingwangzhe/stalux",
                    label: "Theme",
                    message: "Stalux",
                },
                {
                    alt: "Built with Love",
                    color: "red",
                    href: "https://github.com/xingwangzhe",
                    label: "Built with",
                    message: "❤",
                    style: "for-the-badge",
                },
                {
                    alt: "License: MIT",
                    color: "blue",
                    href: "https://github.com/xingwangzhe/stalux/blob/main/LICENSE",
                    label: "license",
                    message: "MIT",
                },
                {
                    alt: "Software Copyright Registration No. 2025SR2258474",
                    color: "yellowgreen",
                    href: "/copyright-certificate.pdf",
                    label: "Software Copyright",
                    message: "Reg# 2025SR2258474",
                },
                {
                    alt: "Alibaba Cloud ESA",
                    color: "brightgreen",
                    href: "https://www.aliyun.com/product/esa",
                    label: "Alibaba ESA",
                    message: "Powered",
                },
                {
                    alt: "Sitemap XML",
                    color: "orange",
                    href: "/sitemap-index.xml",
                    label: "Sitemap",
                    message: "XML",
                },
                {
                    alt: "RSS Feed",
                    color: "orange",
                    href: "/rss.xml",
                    label: "RSS",
                    message: "Feed",
                },
                {
                    alt: "Atom Feed",
                    color: "orange",
                    href: "/atom.xml",
                    label: "Atom",
                    message: "Feed",
                },
                {
                    alt: "LLM Dataset",
                    color: "blue",
                    href: "/llms.txt",
                    label: "LLMs",
                    message: "Dataset",
                },
                {
                    alt: "LLM Full Dataset",
                    color: "blue",
                    href: "/llms-full.txt",
                    label: "LLMs-Full",
                    message: "Full",
                },
                {
                    collapsed: true,
                    items: [
                        {
                            alt: "Community Site A",
                            color: "green",
                            href: "https://example.com",
                            label: "Community A",
                            message: "Community",
                        },
                        {
                            alt: "Community Site B",
                            color: "yellow",
                            href: "https://example.org",
                            label: "Community B",
                            message: "Navigation",
                        },
                    ],
                    title: "Blog Community",
                },
            ],
            beian: {
                icp: {
                    enabled: false,
                    number: "",
                },
                security: {
                    enabled: false,
                    number: "",
                    text: "",
                },
            },
            buildtime: "2025-05-01T10:00:00",
            copyright: {
                customText: "",
                enabled: true,
                startYear: 2024,
            },
            custom: "<!-- footer custom slot example, can place stats, widgets, etc. -->\n<div id=\"custom-footer-hook\"></div>\n<script>console.log('Custom footer loaded');</script>\n",
            theme: {
                showPoweredBy: true,
                showThemeInfo: true,
            },
        },
        site: {
            lang: "en",
            title: "Stalux Blog Theme",
            url: "https://stalux.needhelp.icu",
            description:
                "Blog theme Stalux - A professional display platform for content creators, supporting various customization features including comment system integration, friend link management, social media sharing, and rich SEO optimization options to make your content more attractive and discoverable.",
            // Dark-canvas accent shared by the site and Waline.
            accentPreset: "amber",
            timezone: "Asia/Shanghai",
            favicon: "/stalux.ico",
            canonical: "https://stalux.needhelp.icu",
            // Optional visitor IP weather. Omit to disable.
            weather: {
                enabled: true,
            },
        },
        "ai-discovery": {
            // essential, recommended and complete emit both llms.txt files; disabled turns discovery off.
            conformance: "essential",
        },
        // Navigation icons use Lucide names, e.g. arrow-down-0-1.
        navs: {
            items: [
                {
                    icon: "house",
                    link: "/",
                    title: "Home",
                },
                {
                    icon: "archive",
                    link: "/archives",
                    title: "Posts",
                },
                {
                    icon: "folder",
                    link: "/categories",
                    title: "Categories",
                },
                {
                    icon: "tag",
                    link: "/tags",
                    title: "Tags",
                },
                {
                    icon: "quote",
                    link: "/words",
                    title: "Words",
                },
                {
                    icon: "link",
                    link: "/links",
                    title: "Links",
                },
                {
                    icon: "user",
                    link: "/about",
                    title: "About",
                },
                {
                    icon: "train-front",
                    link: "https://www.travellings.cn/go",
                    title: "Travellings",
                },
            ],
        },
        comment: {
            enabled: false,
            waline: {
                serverURL: "https://walines.xingwangzhe.fun",
                lang: "zh-CN",
                login: "force",
                recaptchaV3Key: "",
                turnstileKey: "",
                dark: true,
                reaction: false,
                meta: ["nick", "mail", "link"],
                requiredMeta: [],
                commentSorting: "latest",
                wordLimit: 200,
                pageSize: 10,
            },
        },
        "media-links": {
            items: [
                {
                    icon: "bilibili",
                    link: "https://bilibili.com/",
                },
                {
                    icon: "github",
                    link: "https://github.com/xingwangzhe/stalux",
                },
                {
                    icon: "juejin",
                    link: "https://juejin.cn/",
                },
                {
                    icon: "maildotru",
                    link: "mailto:xingwangzhe@outlook.com",
                },
                {
                    icon: "telegram",
                    link: "https://t.me/",
                },
                {
                    icon: "X",
                    link: "https://x.com",
                },
                {
                    icon: "zhihu",
                    link: "https://www.zhihu.com/",
                },
            ],
        },
    },
});
