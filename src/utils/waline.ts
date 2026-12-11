import type { CommentData } from "@schemas/config";

export interface WalineComponentProps {
    serverURL?: string | undefined;
    lang?: string;
    locale?: unknown;
    emoji?: string[] | boolean;
    requiredMeta?: string[];
    reaction?: boolean | string[];
    meta?: string[];
    wordLimit?: number | [number, number] | false;
    pageSize?: number;
    login?: string;
    recaptchaV3Key?: string | undefined;
    turnstileKey?: string | undefined;
    dark?: string | boolean;
    noCopyright?: boolean;
    noRss?: boolean;
    commentSorting?: string;
    imageUploader?: unknown;
    highlighter?: unknown;
    texRenderer?: unknown;
    search?: unknown;
}

type WalineSection = NonNullable<CommentData["waline"]>;

/** Build the one typed component boundary shared by article and About comments. */
export function buildWalineProps(config: WalineSection): WalineComponentProps {
    return {
        serverURL: config.serverURL,
        lang: config.lang,
        locale: config.locale,
        emoji: config.emoji,
        requiredMeta: config.requiredMeta,
        reaction: config.reaction,
        meta: config.meta,
        wordLimit: config.wordLimit,
        pageSize: config.pageSize,
        login: config.login,
        recaptchaV3Key: config.recaptchaV3Key,
        turnstileKey: config.turnstileKey,
        dark: config.dark,
        noCopyright: config.noCopyright,
        noRss: config.noRss,
        commentSorting: config.commentSorting,
        imageUploader: config.imageUploader,
        highlighter: config.highlighter,
        texRenderer: config.texRenderer,
        search: config.search,
    };
}
