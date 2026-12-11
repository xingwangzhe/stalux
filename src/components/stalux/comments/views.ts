import type { CommentsConfig } from "./config";
import type { UserInfo, WalineComment } from "./protocol";
import { safeContent } from "./safe-content";
import { webURL } from "./safe-url";

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = "") {
    const element = document.createElement(tag);
    element.className = className;
    element.textContent = text;
    return element;
}

export function button(
    label: string,
    onClick: (button: HTMLButtonElement) => void,
    pressed?: boolean,
) {
    const element = node("button", "", label);
    element.type = "button";
    if (pressed !== undefined) element.setAttribute("aria-pressed", String(pressed));
    element.onclick = () => onClick(element);
    return element;
}

export function avatar(name: string, src: unknown) {
    const holder = node("span", "wc-avatar", [...name.trim()][0]?.toLocaleUpperCase() ?? "?");
    holder.setAttribute("aria-hidden", "true");
    const url = webURL(src, location.href);
    if (url) {
        const image = node("img");
        image.alt = "";
        image.width = 40;
        image.height = 40;
        image.loading = "lazy";
        image.decoding = "async";
        image.referrerPolicy = "no-referrer";
        const fallback = holder.textContent;
        image.onerror = () => {
            holder.textContent = fallback;
        };
        image.src = url.href;
        holder.replaceChildren(image);
    }
    return holder;
}

export function commentViews(
    config: CommentsConfig,
    user: UserInfo | undefined,
    actions: {
        liked: (id: string) => boolean;
        like: (comment: WalineComment, button: HTMLButtonElement) => void;
        reply: (comment: WalineComment) => void;
        edit: (comment: WalineComment) => void;
        remove: (comment: WalineComment, button: HTMLButtonElement) => void;
        moderate: (
            comment: WalineComment,
            button: HTMLButtonElement,
            change: "approved" | "spam" | "pin",
        ) => void;
    },
) {
    const { messages } = config;
    let formatDate: Intl.DateTimeFormat;
    try {
        formatDate = new Intl.DateTimeFormat(config.lang, {
            dateStyle: "medium",
            timeStyle: "short",
        });
    } catch {
        formatDate = new Intl.DateTimeFormat(undefined, {
            dateStyle: "medium",
            timeStyle: "short",
        });
    }

    function render(comment: WalineComment, isReply = false): HTMLElement {
        const id = String(comment.objectId);
        const card = node("article", "wc-card");
        card.id = `comment-${id}`;
        const name =
            typeof comment.nick === "string" && comment.nick.trim()
                ? comment.nick
                : messages.anonymous;
        const heading = node("header", "wc-row");
        const who = node("div", "wc-user");
        const href = webURL(
            comment.link?.startsWith("//")
                ? comment.link
                : comment.link?.includes("://")
                  ? comment.link
                  : comment.link
                    ? `https://${comment.link}`
                    : undefined,
            location.href,
        );
        const nick = href ? node("a", "", name) : node("strong", "", name);
        if (nick instanceof HTMLAnchorElement && href) {
            nick.href = href.href;
            nick.target = "_blank";
            nick.rel = "ugc nofollow noopener noreferrer";
        }
        who.append(avatar(name, comment.avatar), nick);
        heading.append(who);
        if (comment.label || comment.type === "administrator") {
            heading.append(node("small", "", comment.label || messages.admin));
        }
        if (Number.isFinite(comment.time)) {
            const timestamp = new Date(comment.time);
            if (Number.isFinite(timestamp.getTime())) {
                const time = node("time", "", formatDate.format(timestamp));
                time.dateTime = timestamp.toISOString();
                heading.append(time);
            }
        }
        if ("sticky" in comment && comment.sticky)
            heading.append(node("small", "", messages.sticky));
        const body = node("div", "wc-content");
        if ("reply_user" in comment && comment.reply_user?.nick) {
            body.append(node("p", "", `@${comment.reply_user.nick}`));
        }
        body.append(
            safeContent(typeof comment.comment === "string" ? comment.comment : "", location.href),
        );
        const footer = node("footer", "wc-row");
        footer.append(
            button(
                `${messages.like} ${Number(comment.like) || 0}`,
                (control) => actions.like(comment, control),
                actions.liked(id),
            ),
            button(messages.reply, () => actions.reply(comment)),
        );
        if (
            user &&
            (user.type === "administrator" || String(user.objectId) === String(comment.user_id))
        ) {
            if (typeof comment.orig === "string")
                footer.append(button(messages.edit, () => actions.edit(comment)));
            footer.append(button(messages.delete, (control) => actions.remove(comment, control)));
        }
        if (user?.type === "administrator") {
            if (comment.status === "waiting") footer.append(node("small", "", messages.waiting));
            if (comment.status !== "approved")
                footer.append(
                    button(messages.approve, (control) =>
                        actions.moderate(comment, control, "approved"),
                    ),
                );
            if (comment.status !== "spam")
                footer.append(
                    button(messages.spam, (control) => actions.moderate(comment, control, "spam")),
                );
            if ("sticky" in comment)
                footer.append(
                    button(comment.sticky ? messages.cancelSticky : messages.sticky, (control) =>
                        actions.moderate(comment, control, "pin"),
                    ),
                );
        }
        const metadata = [comment.addr, comment.browser, comment.os].filter(Boolean).join(" · ");
        if (metadata) footer.append(node("small", "", metadata));
        card.append(heading, body, footer);
        if (
            !isReply &&
            "children" in comment &&
            Array.isArray(comment.children) &&
            comment.children.length
        ) {
            const replies = node("div", "wc-replies");
            for (const child of comment.children) replies.append(render(child, true));
            card.append(replies);
        }
        return card;
    }
    return render;
}
