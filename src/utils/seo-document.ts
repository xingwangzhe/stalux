import type { AuthorData, SiteData } from "@schemas/config";
import type { LinkTag, MetaTag, SEOProps, Twitter } from "astro-seo-kit/types";
import { langToOpenGraphLocale } from "./i18n";
import { getMarkdownPath, getRouteKind, normalizePublicPath, toPublicUrl } from "./public-routes";
import type { SocialImage } from "./social-image";

export type TwitterCardType = "summary" | "summary_large_image";

export interface SeoPageInput {
    title: string;
    description: string;
    cover?: string;
    socialImage?: SocialImage;
    isArticle?: boolean;
    date?: string | undefined;
    updated?: string | undefined;
    tags?: string[];
    categories?: string[];
    author?: string;
    noindex?: boolean;
}

export interface SeoDocumentInput {
    site: SiteData;
    author: AuthorData;
    mediaLinks: string[];
    page: SeoPageInput;
    pathname: string;
    exportMarkdown: boolean;
    version: string;
}

export interface SeoDocument {
    title: string;
    description: string;
    canonical: string;
    nofollow: boolean;
    noindex: boolean;
    openGraph: NonNullable<SEOProps["openGraph"]>;
    twitter: Twitter;
    links: LinkTag[];
    meta: MetaTag[];
    schema: Record<string, unknown>;
}

/** Keep HTML script tokens inert, including comment and double-escaped script states. */
export function serializeSeoSchema(schema: SeoDocument["schema"]): string {
    return JSON.stringify(schema).replace(/</gu, "\\u003c");
}

function normalizeSiteUrl(value: string): string {
    return new URL(value).href.replace(/\/+$/u, "");
}

function absoluteUrl(value: string, base: string): string {
    return new URL(value, `${base}/`).href;
}

export function buildSeoDocument(input: SeoDocumentInput): SeoDocument {
    const { site, author, page, pathname, exportMarkdown, version } = input;
    const routeKind = getRouteKind(pathname);
    const siteUrl = normalizeSiteUrl(site.canonical ?? site.url);
    const normalizedPath = normalizePublicPath(pathname);
    const canonical = toPublicUrl(siteUrl, normalizedPath);
    const title = routeKind === "home" && site.seoTitle ? site.seoTitle : page.title;
    const siteName = site.title;
    const siteTitleSuffix = ` | ${site.title}`;
    const contentTitle =
        siteTitleSuffix && title.endsWith(siteTitleSuffix)
            ? title.slice(0, -siteTitleSuffix.length)
            : title;
    const notFound = routeKind === "not-found";
    const taxonomy = routeKind.startsWith("tags-") || routeKind.startsWith("categories-");
    const noindex = Boolean(site.noindex) || notFound || taxonomy || Boolean(page.noindex);
    const nofollow = Boolean(site.nofollow) || notFound;
    const favicon = site.favicon;
    const image = absoluteUrl(page.socialImage?.url ?? author.avatar, siteUrl);
    const isArticle = page.isArticle ?? false;
    const isCollection =
        routeKind === "archive" ||
        routeKind === "words" ||
        routeKind === "links" ||
        routeKind.endsWith("-index") ||
        routeKind.endsWith("-detail");

    const openGraph: NonNullable<SEOProps["openGraph"]> = {
        title: contentTitle,
        type: isArticle ? "article" : "website",
        url: canonical,
        description: page.description,
        locale: langToOpenGraphLocale(site.lang),
        siteName,
        images: [
            {
                url: image,
                alt: page.socialImage?.url ? contentTitle : author.name,
                ...(page.socialImage?.width ? { width: page.socialImage.width } : {}),
                ...(page.socialImage?.height ? { height: page.socialImage.height } : {}),
                ...(page.socialImage?.type ? { type: page.socialImage.type } : {}),
            },
        ],
    };
    if (isArticle) {
        openGraph.article = {
            ...(page.date ? { publishedTime: page.date } : {}),
            ...(page.updated ? { modifiedTime: page.updated } : {}),
            ...(page.author === author.name ? { authors: [toPublicUrl(siteUrl, "/about")] } : {}),
            ...(page.categories?.length ? { section: page.categories[0] } : {}),
            ...(page.tags?.length ? { tags: page.tags } : {}),
        };
    }

    const twitter = {
        card: (page.socialImage?.url ? "summary_large_image" : "summary") as TwitterCardType,
        title: contentTitle,
        description: page.description,
        image,
        imageAlt: page.socialImage?.url ? contentTitle : author.name,
        ...(site.twitterSite ? { site: site.twitterSite } : {}),
    };
    const links: LinkTag[] = [
        { rel: "icon", href: favicon },
        {
            rel: "alternate",
            type: "application/rss+xml",
            title: site.title,
            href: "/rss.xml",
        },
    ];
    const markdownPath = exportMarkdown ? getMarkdownPath(pathname) : undefined;
    if (markdownPath) {
        links.push({
            rel: "alternate",
            type: "text/markdown",
            title: "Markdown source",
            href: markdownPath,
        });
    }

    const meta = [
        { name: "viewport", content: "width=device-width, initial-scale=1" },
        { name: "color-scheme", content: "dark" },
        { name: "generator", content: "Stalux" },
        { name: "theme", content: "Stalux" },
        { name: "stalux-version", content: version },
        ...(noindex
            ? []
            : [
                  {
                      name: "googlebot",
                      content: "max-image-preview:large, max-snippet:-1, max-video-preview:-1",
                  },
              ]),
    ];

    const sameAs = input.mediaLinks.filter((link) => /^https?:\/\//iu.test(link));
    const authorImage = absoluteUrl(author.avatar, siteUrl);
    const authorEntity = {
        "@type": "Person",
        "@id": `${siteUrl}/#author`,
        name: author.name,
        // Route URLs carry a trailing slash everywhere else (canonical,
        // og:url, sitemap, feeds). Structured data must match.
        url: toPublicUrl(siteUrl, "/about"),
        image: authorImage,
        ...(sameAs.length ? { sameAs } : {}),
        ...(author.jobTitle ? { jobTitle: author.jobTitle } : {}),
    };
    const publisher = {
        "@type": "Organization",
        "@id": `${siteUrl}/#publisher`,
        name: siteName,
        url: toPublicUrl(siteUrl, "/"),
        logo: authorImage,
    };
    const websiteEntity = {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: toPublicUrl(siteUrl, "/"),
        name: siteName,
        description: site.description,
        inLanguage: site.lang,
        publisher: { "@id": `${siteUrl}/#publisher` },
    };
    const breadcrumbItems: Record<string, unknown>[] = [
        { "@type": "ListItem", position: 1, name: siteName, item: toPublicUrl(siteUrl, "/") },
    ];
    if (isArticle && page.categories?.[0]) {
        breadcrumbItems.push({
            "@type": "ListItem",
            position: breadcrumbItems.length + 1,
            name: page.categories[0],
            item: toPublicUrl(siteUrl, `/categories/${encodeURIComponent(page.categories[0])}`),
        });
    }
    if (routeKind !== "home") {
        breadcrumbItems.push({
            "@type": "ListItem",
            position: breadcrumbItems.length + 1,
            name: contentTitle,
            item: canonical,
        });
    }
    const breadcrumbEntity = {
        "@type": "BreadcrumbList",
        "@id": `${canonical}#breadcrumb`,
        itemListElement: breadcrumbItems,
    };

    const pageEntity = {
        "@type": isCollection ? "CollectionPage" : routeKind === "about" ? "AboutPage" : "WebPage",
        "@id": canonical,
        url: canonical,
        name: contentTitle,
        description: page.description,
        inLanguage: site.lang,
        isPartOf: { "@id": websiteEntity["@id"] },
        breadcrumb: { "@id": breadcrumbEntity["@id"] },
        ...(routeKind === "about" ? { mainEntity: { "@id": authorEntity["@id"] } } : {}),
    };

    let schema: Record<string, unknown>;
    if (isArticle) {
        schema = {
            "@context": "https://schema.org",
            "@graph": [
                websiteEntity,
                authorEntity,
                publisher,
                breadcrumbEntity,
                { ...pageEntity, mainEntity: { "@id": `${canonical}#article` } },
                {
                    "@type": "BlogPosting",
                    "@id": `${canonical}#article`,
                    headline: contentTitle,
                    description: page.description,
                    url: canonical,
                    image: page.cover ? absoluteUrl(page.cover, siteUrl) : image,
                    ...(page.date ? { datePublished: page.date } : {}),
                    ...(page.updated || page.date
                        ? { dateModified: page.updated || page.date }
                        : {}),
                    ...(page.tags?.length ? { keywords: page.tags.join(", ") } : {}),
                    ...(page.categories?.length ? { articleSection: page.categories } : {}),
                    author:
                        page.author && page.author !== author.name
                            ? { "@type": "Person", name: page.author }
                            : { "@id": authorEntity["@id"] },
                    publisher: { "@id": `${siteUrl}/#publisher` },
                    isPartOf: { "@id": `${siteUrl}/#website` },
                    inLanguage: site.lang,
                    mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
                },
            ],
        };
    } else if (routeKind === "home") {
        schema = {
            "@context": "https://schema.org",
            "@graph": [websiteEntity, authorEntity, publisher],
        };
    } else {
        schema = {
            "@context": "https://schema.org",
            "@graph": [websiteEntity, authorEntity, publisher, breadcrumbEntity, pageEntity],
        };
    }

    return {
        title,
        description: page.description,
        canonical,
        nofollow,
        noindex,
        openGraph,
        twitter,
        links,
        meta,
        schema,
    };
}
