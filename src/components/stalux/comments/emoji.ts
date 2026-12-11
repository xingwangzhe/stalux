import { webURL } from "./safe-url";
import { button, node } from "./views";

export function expandEmoji(markdown: string, urls: ReadonlyMap<string, string>) {
    return markdown.replaceAll(/:([^:\s]+):/gu, (placeholder, name: string) => {
        const url = urls.get(name);
        return url ? `![${name}](<${url}>)` : placeholder;
    });
}

export async function loadEmoji(
    element: HTMLElement,
    sources: string[],
    urls: Map<string, string>,
    insert: (value: string) => void,
    signal: AbortSignal,
) {
    const packs = await Promise.allSettled(
        sources.map(async (source) => {
            const base = webURL(source);
            if (!base) throw new Error("Invalid emoji URL");
            base.pathname = `${base.pathname.replace(/\/+$/u, "")}/`;
            const response = await fetch(new URL("info.json", base), {
                signal,
                credentials: "omit",
            });
            if (!response.ok) throw new Error("Emoji pack unavailable");
            const data = (await response.json()) as {
                name?: string;
                items?: string[];
                prefix?: string;
                type?: string;
            };
            if (!Array.isArray(data.items)) throw new Error("Invalid emoji pack");
            const group = node("div", "wc-row");
            group.setAttribute("role", "group");
            group.setAttribute("aria-label", data.name ?? source);
            const prefix = /^[\w-]*$/u.test(data.prefix ?? "") ? (data.prefix ?? "") : "";
            const extension = /^(?:png|webp|gif|jpe?g|avif|svg)$/iu.test(data.type ?? "")
                ? data.type
                : "png";
            for (const item of data.items) {
                if (typeof item !== "string" || !/^[\p{L}\p{N}_-]+$/u.test(item)) continue;
                const name = `${prefix}${item}`;
                const image = node("img");
                image.src = new URL(`${encodeURIComponent(name)}.${extension}`, base).href;
                image.alt = name;
                image.width = 24;
                image.height = 24;
                image.loading = "lazy";
                image.referrerPolicy = "no-referrer";
                urls.set(name, image.src);
                const choose = button("", () => {
                    insert(`:${name}:`);
                    element.hidePopover();
                });
                choose.title = name;
                choose.append(image);
                group.append(choose);
            }
            return group;
        }),
    );
    signal.throwIfAborted();
    const groups = packs.flatMap((pack) => (pack.status === "fulfilled" ? [pack.value] : []));
    if (!groups.length) throw new Error("Emoji packs unavailable");
    element.replaceChildren(...groups);
}
