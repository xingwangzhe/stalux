import type { ComponentOverrideMap } from "./config.ts";
import type { SocialImage } from "./utils/social-image.ts";

/** Astro component entrypoints relative to the site root, or exported by an installed package. */
export interface StaluxTheme {
    layouts?: Partial<Record<"Layout" | "HomeLayout" | "PostLayout", string>>;
    components?: ComponentOverrideMap;
}

/** Declare a reusable preset in a site config or a separate theme package. */
export function defineTheme(theme: StaluxTheme): StaluxTheme {
    return theme;
}

export interface HomeLayoutProps {
    title: string;
    description: string;
    lang: string;
    exportMarkdown: boolean;
}

export interface LayoutProps {
    title: string;
    description: string;
    cover?: string | undefined;
    socialImage?: SocialImage | undefined;
    isArticle?: boolean;
    date?: string | undefined;
    updated?: string | undefined;
    tags?: string[] | undefined;
    categories?: string[] | undefined;
    author?: string | undefined;
    noindex?: boolean;
}

export interface PostLayoutProps {
    title: string;
    description?: string;
    date?: string;
    updated?: string | undefined;
    readingMinutes?: number;
    wordCount?: number;
    tags?: string[] | undefined;
    categories?: string[] | undefined;
    headings?: Array<{ depth: number; slug: string; text: string }>;
    author?: string;
    authorAvatar?: string;
    prev?: { url: string; title: string } | undefined;
    next?: { url: string; title: string } | undefined;
    cc?: string | undefined;
    hasImage?: boolean | undefined;
}
