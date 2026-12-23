import type { WalineComponentProps } from "../../../utils/waline";
import { webURL } from "./safe-url";

export const sortFields = {
    latest: "insertedAt_desc",
    oldest: "insertedAt_asc",
    hottest: "like_desc",
} as const;
export type SortOrder = keyof typeof sortFields;

const fields = ["nick", "mail", "link"] as const;
export type MetaField = (typeof fields)[number];

const defaultEmojis = [
    "https://unpkg.com/@waline/emojis@1.1.0/bilibili",
    "https://unpkg.com/@waline/emojis@1.1.0/bmoji",
];

const english = {
    nick: "Nickname",
    mail: "Email",
    link: "Website",
    placeholder: "Leave a comment",
    submit: "Submit",
    like: "Like",
    reply: "Reply",
    cancelReply: "Cancel",
    edit: "Edit",
    delete: "Delete",
    confirmDelete: "Delete this comment?",
    login: "Log in",
    logout: "Log out",
    loginRequired: "Log in to comment.",
    loginError: "Could not sign in.",
    popupBlocked: "Allow pop-ups to open Waline sign-in.",
    preview: "Preview",
    editMode: "Back to editor",
    emoji: "Emoji",
    uploadImage: "Add image",
    invalidImage: "Choose a JPEG, PNG, GIF, WebP or AVIF image up to 128 KiB.",
    oldest: "Oldest",
    latest: "Newest",
    hottest: "Most liked",
    comment: "Comments",
    sofa: "No comments yet.",
    more: "Load more",
    retry: "Retry",
    loading: "Loading comments…",
    loadError: "Could not load comments.",
    operationError: "Could not complete this action. Try again.",
    requiredField: "$0 is required.",
    invalidField: "Invalid $0.",
    pending: "Comment submitted for moderation.",
    posted: "Comment saved.",
    wordLimit: "Use $0–$1 words. Current count: $2.",
    replyTo: "Reply to",
    anonymous: "Anonymous",
    admin: "Admin",
    sticky: "Pin",
    cancelSticky: "Unpin",
    approve: "Approve",
    spam: "Mark as spam",
    waiting: "Pending",
    approved: "Approved",
    reactionTitle: "What do you think?",
    rss: "Subscribe to site comments",
    rssPost: "Subscribe to page comments",
    reaction0: "Like",
    reaction1: "Love",
    reaction2: "Wow",
    reaction3: "Funny",
    reaction4: "Sad",
    reaction5: "Angry",
};
type Messages = typeof english;
const chinese: Messages = {
    nick: "昵称",
    mail: "邮箱",
    link: "网址",
    placeholder: "欢迎评论",
    submit: "提交",
    like: "点赞",
    reply: "回复",
    cancelReply: "取消",
    edit: "编辑",
    delete: "删除",
    confirmDelete: "删除这条评论？",
    login: "登录",
    logout: "退出",
    loginRequired: "登录后可以评论。",
    loginError: "登录失败。",
    popupBlocked: "请允许弹出窗口以打开 Waline 登录页。",
    preview: "预览",
    editMode: "返回编辑",
    emoji: "表情",
    uploadImage: "添加图片",
    invalidImage: "请选择 128 KiB 以内的 JPEG、PNG、GIF、WebP 或 AVIF 图片。",
    oldest: "按正序",
    latest: "按倒序",
    hottest: "按热度",
    comment: "评论",
    sofa: "还没有评论。",
    more: "加载更多",
    retry: "重试",
    loading: "正在加载评论…",
    loadError: "评论加载失败。",
    operationError: "操作失败，请重试。",
    requiredField: "请填写$0。",
    invalidField: "$0格式不正确。",
    pending: "评论已提交，等待审核。",
    posted: "评论已保存。",
    wordLimit: "请填写 $0–$1 字，当前 $2 字。",
    replyTo: "回复",
    anonymous: "匿名",
    admin: "管理员",
    sticky: "置顶",
    cancelSticky: "取消置顶",
    approve: "通过审核",
    spam: "标为垃圾评论",
    waiting: "待审核",
    approved: "已通过",
    reactionTitle: "你觉得怎么样？",
    rss: "订阅本站评论",
    rssPost: "订阅本页评论",
    reaction0: "喜欢",
    reaction1: "喜爱",
    reaction2: "惊讶",
    reaction3: "好笑",
    reaction4: "难过",
    reaction5: "生气",
};

export interface CommentsProps extends WalineComponentProps {
    path?: string;
    title?: string;
}

export function normalizeConfig(props: CommentsProps, defaults: { path: string; lang: string }) {
    const server = webURL(props.serverURL);
    if (!server || server.search || server.hash) return;
    const lang = props.lang || defaults.lang;
    let locale: Partial<Messages> | undefined;
    if (props.locale && typeof props.locale === "object") {
        const overrides = props.locale as Record<string, unknown>;
        for (const key of Object.keys(english) as (keyof Messages)[]) {
            const value = overrides[key];
            if (typeof value === "string") {
                locale ??= {};
                locale[key] = value;
            }
        }
    }
    const meta = fields.filter((field) => props.meta?.includes(field) ?? true);
    const sort = props.commentSorting;
    const [min, max] = Array.isArray(props.wordLimit)
        ? props.wordLimit
        : [0, props.wordLimit === false ? 0 : (props.wordLimit ?? 200)];
    const path = props.path || defaults.path;
    let commentPath = path;
    try {
        commentPath = decodeURI(path);
    } catch {
        // A literal percent sign may be present in an externally supplied path.
    }
    return {
        serverURL: server.href.replace(/\/+$/u, ""),
        path: commentPath,
        lang,
        ...(locale && { locale }),
        meta,
        requiredMeta: meta.filter((field) => props.requiredMeta?.includes(field)),
        wordMin: Math.max(0, Math.floor(min)),
        wordMax: Math.max(0, Math.floor(max)),
        pageSize: Number.isFinite(props.pageSize)
            ? Math.max(1, Math.floor(props.pageSize ?? 10))
            : 10,
        sort: sort === "oldest" || sort === "hottest" ? sort : ("latest" as SortOrder),
        login: props.login === "force" || props.login === "disable" ? props.login : "enable",
        dark: props.dark ?? true,
        noCopyright: props.noCopyright ?? false,
        noRss: props.noRss ?? false,
        emoji:
            props.emoji === false ? [] : Array.isArray(props.emoji) ? props.emoji : defaultEmojis,
        imageUploader: props.imageUploader !== false,
        reaction: Array.isArray(props.reaction)
            ? props.reaction
            : props.reaction
              ? ["👍", "❤️", "😮", "😂", "😢", "😠"]
              : [],
        recaptchaV3Key: props.recaptchaV3Key ?? "",
        turnstileKey: props.turnstileKey ?? "",
    };
}

export type CommentsOptions = NonNullable<ReturnType<typeof normalizeConfig>>;
export type CommentsConfig = CommentsOptions & { messages: Messages };

export function resolveMessages({ lang, locale }: Pick<CommentsOptions, "lang" | "locale">) {
    return { ...(/^zh\b/iu.test(lang) ? chinese : english), ...locale };
}

// Preserve Waline's existing limit semantics, including a Latin word as one unit.
export function countWords(value: string): number {
    const latin = value.match(/[\w\s,.\u00c0-\u024f\u0400-\u04ff]+/giu) ?? [];
    const words = latin.reduce((sum, group) => {
        const trimmed = group.trim();
        return sum + (["", ",", "."].includes(trimmed) ? 0 : trimmed.split(/\s+/u).length);
    }, 0);
    return words + (value.match(/[\u4e00-\u9fd5]/gu)?.length ?? 0);
}
