import { verifyCaptcha } from "./captcha";
import {
    type CommentsConfig,
    type CommentsOptions,
    countWords,
    resolveMessages,
    type SortOrder,
} from "./config";
import { expandEmoji, loadEmoji } from "./emoji";
import {
    type UserInfo,
    type WalineComment,
    type WalineCommentData,
    WalineError,
    walineClient,
} from "./protocol";
import { previewContent } from "./safe-content";
import { imageLimit, webURL } from "./safe-url";
import { browserStorage, popupCredentials } from "./session";
import { avatar, button, commentViews, node } from "./views";

export function mountWaline(options: CommentsOptions | CommentsConfig, root: HTMLElement) {
    // Cached HTML from 1.82.1 can still carry the resolved messages.
    const messages = "messages" in options ? options.messages : resolveMessages(options);
    const config = { ...options, messages };
    const controller = new AbortController();
    const { signal } = controller;
    const api = walineClient(config, signal);
    const serverOrigin = new URL(config.serverURL).origin;
    const key = `stalux:waline:${config.serverURL}`;
    const persistent = browserStorage("localStorage", `${key}:token`);
    const temporary = browserStorage("sessionStorage", `${key}:token`);
    const likes = browserStorage("localStorage", `${key}:likes`);
    const liked = new Set((likes.read() ?? "").split(",").filter(Boolean));
    const read = <T extends HTMLElement>(selector: string) => {
        const element = root.querySelector<T>(selector);
        if (!element) throw new Error(`Missing comment element: ${selector}`);
        return element;
    };
    const form = read<HTMLFormElement>("form");
    const editor = read<HTMLFieldSetElement>("[data-editor]");
    const textarea = read<HTMLTextAreaElement>("textarea");
    const guest = read<HTMLFieldSetElement>("[data-guest]");
    const profile = read("[data-profile]");
    const loginRequired = read("[data-login-required]");
    const login = root.querySelector<HTMLButtonElement>("[data-login]");
    const loginLabel = login?.querySelector<HTMLElement>("[data-login-label]");
    const submitButton = root.querySelector<HTMLButtonElement>(".wc-submit");
    const identity = root.querySelector<HTMLElement>(".wc-identity");
    const operation = read("[data-operation]");
    const preview = read("[data-preview]");
    const previewButton = read<HTMLButtonElement>("[data-toggle-preview]");
    const count = read<HTMLOutputElement>("[data-count]");
    const status = read("[data-status]");
    const total = read("[data-total]");
    const list = read("[data-list]");
    const listHeader = read("[data-list-header]");
    const feedback = read("[data-waline-feedback]");
    const retry = read<HTMLButtonElement>("[data-waline-retry]");
    const more = read<HTMLButtonElement>("[data-more]");
    const emojiURLs = new Map<string, string>();
    const sortButtons = [...root.querySelectorAll<HTMLButtonElement>("[data-order]")];
    let user: UserInfo | undefined;
    let target: { kind: "edit" | "reply"; comment: WalineComment; draft: string } | undefined;
    let popup: Window | null = null;
    let order = config.sort;
    let page = 0;
    let failedPage = 1;
    let limit = 0;
    let loadRequest: AbortController | undefined;
    let submitting = false;

    const showError = (error: unknown) => {
        if (!signal.aborted) {
            const validation = error instanceof WalineError ? error.validation : undefined;
            const labels: Record<string, string> = {
                comment: messages.comment,
                nick: messages.nick,
                mail: messages.mail,
                email: messages.mail,
                link: messages.link,
            };
            const label = validation?.field ? labels[validation.field] : undefined;
            status.textContent = label
                ? (validation?.rule === "required"
                      ? messages.requiredField
                      : messages.invalidField
                  ).replace("$0", label)
                : error instanceof WalineError && error.message
                  ? error.message
                  : messages.operationError;
        }
    };
    const setPreview = (shown: boolean) => {
        preview.hidden = !shown;
        textarea.hidden = shown;
        previewButton.setAttribute("aria-pressed", String(shown));
        previewButton.textContent = shown ? messages.editMode : messages.preview;
    };
    const updateCount = () => {
        const words = countWords(textarea.value);
        count.value = config.wordMax ? `${words} / ${config.wordMax}` : String(words);
        textarea.setCustomValidity(
            words < config.wordMin || (config.wordMax > 0 && words > config.wordMax)
                ? messages.wordLimit
                      .replace("$0", String(config.wordMin))
                      .replace("$1", String(config.wordMax))
                      .replace("$2", String(words))
                : "",
        );
    };
    const renderForm = () => {
        const locked = config.login === "force" && !user;
        guest.hidden = !config.meta.length || Boolean(user) || locked;
        guest.disabled = guest.hidden || submitting;
        editor.disabled = locked || submitting;
        loginRequired.hidden = !locked;
        profile.hidden = !user;
        if (identity) identity.hidden = !(user || locked);
        if (user)
            profile.replaceChildren(
                avatar(user.display_name, user.avatar),
                node("strong", "", user.display_name),
            );
        else profile.replaceChildren();
        if (login) {
            (loginLabel ?? login).textContent = user ? messages.logout : messages.login;
            login.dataset.authenticated = String(Boolean(user));
            login.disabled = submitting;
        }
        if (submitButton) submitButton.disabled = locked || submitting;
    };

    async function load(requestedPage = 1) {
        loadRequest?.abort();
        const current = new AbortController();
        loadRequest = current;
        retry.hidden = true;
        list.setAttribute("aria-busy", "true");
        more.disabled = true;
        feedback.textContent = messages.loading;
        feedback.hidden = false;
        try {
            const result = await api.list(requestedPage, order, user?.token, current.signal);
            current.signal.throwIfAborted();
            signal.throwIfAborted();
            const render = commentViews(config, user, {
                liked: (id) => liked.has(id),
                like,
                reply: (comment) => operate("reply", comment),
                edit: (comment) => operate("edit", comment),
                remove,
                moderate,
            });
            const cards = result.data.map((item) => render(item));
            if (requestedPage === 1) list.replaceChildren(...cards);
            else list.append(...cards);
            page = requestedPage;
            limit = result.totalPages;
            if (!result.count) list.replaceChildren(node("p", "", messages.sofa));
            total.textContent = `${result.count} ${messages.comment}`;
            for (const control of sortButtons)
                control.setAttribute("aria-pressed", String(control.dataset.order === order));
            listHeader.hidden = false;
            feedback.hidden = true;
            if (location.hash.startsWith("#comment-") && requestedPage === 1) {
                document
                    .getElementById(location.hash.slice(1))
                    ?.scrollIntoView({ block: "center" });
            }
        } catch {
            if (signal.aborted || current.signal.aborted) return;
            feedback.textContent = messages.loadError;
            failedPage = requestedPage;
            retry.hidden = false;
        } finally {
            if (!signal.aborted && loadRequest === current) {
                list.removeAttribute("aria-busy");
                more.disabled = false;
                more.hidden = page >= limit;
            }
        }
    }

    async function restoreProfile(token: string, remember: boolean) {
        try {
            const info = await api.profile(token);
            signal.throwIfAborted();
            if (
                !info?.objectId ||
                typeof info.display_name !== "string" ||
                (info.type !== "guest" && info.type !== "administrator")
            )
                return false;
            user = { ...info, token };
            (remember ? persistent : temporary).write(token);
            (remember ? temporary : persistent).write(null);
            renderForm();
            return true;
        } catch {
            return false;
        }
    }

    login?.addEventListener(
        "click",
        () => {
            if (submitting) return;
            if (user) {
                temporary.write(null);
                persistent.write(null);
                user = undefined;
                resetTarget();
                list.replaceChildren();
                renderForm();
                void load();
                return;
            }
            const url = new URL(`${config.serverURL}/ui/login`);
            url.searchParams.set("lng", config.lang);
            popup?.close();
            popup = window.open(url, "_blank", "popup,width=720,height=650");
            if (!popup) status.textContent = messages.popupBlocked;
        },
        { signal },
    );
    window.addEventListener(
        "message",
        async (event) => {
            const auth = popupCredentials(event, serverOrigin, popup);
            if (!auth) return;
            popup?.close();
            popup = null;
            if (await restoreProfile(auth.token, auth.remember)) {
                status.textContent = "";
                void load();
            } else if (!signal.aborted) status.textContent = messages.loginError;
        },
        { signal },
    );

    function resetTarget() {
        if (target) textarea.value = target.draft;
        target = undefined;
        operation.hidden = true;
        setPreview(false);
        updateCount();
    }
    function operate(kind: "edit" | "reply", comment: WalineComment) {
        if (submitting) return;
        if (editor.disabled) {
            login?.focus();
            return;
        }
        const draft = target?.draft ?? textarea.value;
        target = { kind, comment, draft };
        textarea.value = kind === "edit" ? comment.orig : "";
        read("[data-operation-label]").textContent =
            `${kind === "edit" ? messages.edit : messages.replyTo} · ${comment.nick}`;
        operation.hidden = false;
        status.textContent = "";
        setPreview(false);
        updateCount();
        textarea.focus();
        textarea.scrollIntoView({ block: "center", behavior: "instant" });
    }
    function insert(value: string) {
        setPreview(false);
        textarea.setRangeText(value, textarea.selectionStart, textarea.selectionEnd, "end");
        textarea.focus();
        updateCount();
    }

    async function like(comment: WalineComment, control: HTMLButtonElement) {
        const id = String(comment.objectId);
        const add = !liked.has(id);
        await mutate(control, async () => {
            const updated = await api.update(comment.objectId, { like: add }, user?.token);
            if (add) liked.add(id);
            else liked.delete(id);
            likes.write([...liked].join(","));
            control.setAttribute("aria-pressed", String(add));
            control.textContent = `${messages.like} ${updated?.like ?? Math.max(0, (comment.like ?? 0) + (add ? 1 : -1))}`;
            comment.like = Number(updated?.like) || 0;
        });
    }
    async function mutate(control: HTMLButtonElement, action: () => Promise<void>) {
        control.disabled = true;
        try {
            await action();
        } catch (error) {
            showError(error);
        } finally {
            control.disabled = false;
        }
    }
    function remove(comment: WalineComment, control: HTMLButtonElement) {
        const token = user?.token;
        if (token && window.confirm(messages.confirmDelete)) {
            void mutate(control, async () => {
                await api.remove(comment.objectId, token);
                if (target?.comment.objectId === comment.objectId) resetTarget();
                await load();
            });
        }
    }
    function moderate(
        comment: WalineComment,
        control: HTMLButtonElement,
        change: "approved" | "spam" | "pin",
    ) {
        const token = user?.token;
        if (!token) return;
        void mutate(control, async () => {
            await api.update(
                comment.objectId,
                change === "pin"
                    ? { sticky: "sticky" in comment && comment.sticky ? 0 : 1 }
                    : { status: change },
                token,
            );
            await load();
        });
    }

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        if (submitting || editor.disabled || !textarea.value.trim()) return;
        setPreview(false);
        updateCount();
        if (!form.reportValidity()) return;
        const fields = new FormData(form);
        const field = (name: string) => String(fields.get(name) ?? "").trim();
        const markdown = expandEmoji(textarea.value.trim(), emojiURLs);
        const payload: WalineCommentData = {
            nick: user?.display_name || field("nick") || messages.anonymous,
            mail: user?.email ?? field("mail"),
            link: user?.url ?? field("link"),
            comment: markdown,
            url: config.path,
            ua: navigator.userAgent,
        };
        if (target?.kind === "reply") {
            const reply = target.comment;
            payload.pid = reply.objectId;
            payload.rid = "rid" in reply ? reply.rid : reply.objectId;
            payload.at = reply.nick;
        }
        submitting = true;
        status.textContent = "";
        renderForm();
        try {
            const captcha = await verifyCaptcha(
                config,
                root.querySelector("[data-captcha]"),
                signal,
            );
            signal.throwIfAborted();
            const result =
                target?.kind === "edit"
                    ? await api.update(
                          target.comment.objectId,
                          { comment: payload.comment, ...captcha },
                          user?.token,
                      )
                    : await api.post({ ...payload, ...captcha }, user?.token);
            signal.throwIfAborted();
            textarea.value = "";
            resetTarget();
            status.textContent =
                result?.status && result.status !== "approved" ? messages.pending : messages.posted;
            await load();
        } catch (error) {
            showError(error);
        } finally {
            submitting = false;
            renderForm();
        }
    }

    form.addEventListener("submit", submit, { signal });
    textarea.addEventListener("input", updateCount, { signal });
    read("[data-cancel]").addEventListener("click", resetTarget, { signal });
    previewButton.addEventListener(
        "click",
        async () => {
            if (!preview.hidden) {
                setPreview(false);
                textarea.focus();
                return;
            }
            previewButton.disabled = true;
            try {
                const current = textarea.value;
                const fragment = await previewContent(
                    expandEmoji(current, emojiURLs),
                    location.href,
                );
                if (!signal.aborted && textarea.value === current) {
                    preview.replaceChildren(fragment);
                    setPreview(true);
                }
            } catch (error) {
                showError(error);
            } finally {
                previewButton.disabled = false;
            }
        },
        { signal },
    );

    let emojiLoaded = false;
    let emojiLoading = false;
    const popover = root.querySelector<HTMLElement>("#wc-emoji");
    popover?.addEventListener(
        "beforetoggle",
        async (event) => {
            if ((event as ToggleEvent).newState !== "open" || emojiLoaded || emojiLoading) return;
            emojiLoading = true;
            popover.textContent = messages.loading;
            try {
                await loadEmoji(
                    popover,
                    config.emoji,
                    emojiURLs,
                    insert,
                    AbortSignal.any([signal, AbortSignal.timeout(12000)]),
                );
                emojiLoaded = true;
            } catch {
                if (!signal.aborted) popover.textContent = messages.operationError;
            } finally {
                emojiLoading = false;
            }
        },
        { signal },
    );

    const picker = root.querySelector<HTMLInputElement>("[data-file]");
    async function addImage(file: File) {
        if (
            !(/^image\/(?:png|jpeg|gif|webp|avif)$/iu.test(file.type) && file.size) ||
            file.size > imageLimit
        ) {
            status.textContent = messages.invalidImage;
            return;
        }
        try {
            const data = new Uint8Array(await file.arrayBuffer()).toBase64();
            signal.throwIfAborted();
            insert(`![image](data:${file.type};base64,${data})`);
        } catch (error) {
            showError(error);
        }
    }
    root.querySelector("[data-image]")?.addEventListener("click", () => picker?.click(), {
        signal,
    });
    picker?.addEventListener(
        "change",
        () => {
            const file = picker.files?.[0];
            if (file) void addImage(file);
            picker.value = "";
        },
        { signal },
    );
    if (picker)
        textarea.addEventListener(
            "paste",
            (event) => {
                const image = [...(event.clipboardData?.files ?? [])].find((file) =>
                    file.type.startsWith("image/"),
                );
                if (image) {
                    event.preventDefault();
                    void addImage(image);
                }
            },
            { signal },
        );

    for (const control of sortButtons)
        control.addEventListener(
            "click",
            () => {
                const selected = control.dataset.order as SortOrder;
                if (order === selected && !page) return;
                order = selected;
                void load();
            },
            { signal },
        );
    // The bootstrap owns retries until mount succeeds. Only API failures reach this listener.
    retry.addEventListener(
        "click",
        () => {
            if (list.getAttribute("aria-busy") !== "true") void load(failedPage);
        },
        { signal },
    );
    more.addEventListener(
        "click",
        () => {
            if (!more.disabled && page < limit) void load(page + 1);
        },
        { signal },
    );

    const reactions = read("[data-reactions]");
    if (config.reaction.length) {
        const store = browserStorage("localStorage", `${key}:reaction:${config.path}`);
        const reactionTypes = config.reaction.map((_, index) => `reaction${index}`);
        let active = store.read();
        async function renderReactions() {
            const [counts] = await api.counters(reactionTypes.join(","));
            signal.throwIfAborted();
            const label = node("strong", "", messages.reactionTitle);
            reactions.replaceChildren(label);
            for (const [index, icon] of config.reaction.entries()) {
                const type = reactionTypes[index];
                if (!type) continue;
                const caption = messages[type as keyof typeof messages] ?? `${index + 1}`;
                const control = button(
                    `${caption} ${counts?.[type] ?? 0}`,
                    () => {
                        for (const item of reactions.querySelectorAll("button"))
                            item.disabled = true;
                        void mutate(control, async () => {
                            const previous = active;
                            if (previous) {
                                await api.vote(previous, "desc");
                                active = null;
                                store.write(null);
                            }
                            if (previous !== type) {
                                await api.vote(type, "inc");
                                active = type;
                                store.write(type);
                            }
                        })
                            .then(() => renderReactions())
                            .catch((error) => {
                                for (const item of reactions.querySelectorAll("button"))
                                    item.disabled = false;
                                showError(error);
                            });
                    },
                    active === type,
                );
                control.className = "wc-reaction";
                const src = webURL(icon);
                if (src) {
                    const image = node("img");
                    image.src = src.href;
                    image.alt = "";
                    image.loading = "lazy";
                    image.referrerPolicy = "no-referrer";
                    control.prepend(image, " ");
                } else control.prepend(`${icon} `);
                reactions.append(control);
            }
            reactions.hidden = false;
        }
        void renderReactions().catch(showError);
    }

    if (typeof config.dark === "string" && config.dark !== "auto") {
        const update = () => {
            try {
                root.dataset.dark = String(Boolean(root.closest(config.dark as string)));
            } catch {
                root.dataset.dark = "auto";
            }
        };
        const dark = new MutationObserver(update);
        for (
            let element: HTMLElement | null = root.parentElement;
            element;
            element = element.parentElement
        ) {
            dark.observe(element, { attributes: true });
        }
        signal.addEventListener("abort", () => dark.disconnect(), { once: true });
        update();
    }
    const persistentProfile =
        config.login === "disable"
            ? undefined
            : (temporary.read() ?? persistent.read() ?? undefined);
    form.hidden = false;
    renderForm();
    updateCount();
    if (persistentProfile)
        void restoreProfile(persistentProfile, !temporary.read()).then(() => {
            if (!signal.aborted) void load();
        });
    else void load();
    return () => {
        controller.abort();
        popup?.close();
    };
}
