import DOMPurify from "dompurify";
import { imageURL, webURL } from "./safe-url";

export function safeContent(html: string, base: string): DocumentFragment {
    if (!DOMPurify.isSupported) return document.createDocumentFragment();
    const fragment =
        DOMPurify.sanitize(html, {
            USE_PROFILES: { html: true, mathMl: true },
            FORBID_TAGS: [
                "form",
                "input",
                "textarea",
                "button",
                "select",
                "style",
                "template",
                "video",
                "audio",
                "picture",
                "source",
            ],
            FORBID_ATTR: [
                "style",
                "srcset",
                "id",
                "name",
                "ping",
                "autofocus",
                "tabindex",
                "class",
            ],
            ALLOW_DATA_ATTR: false,
            RETURN_DOM_FRAGMENT: true,
        }) ?? document.createDocumentFragment();

    for (const anchor of fragment.querySelectorAll("a")) {
        const href = webURL(anchor.getAttribute("href"), base);
        if (href) {
            anchor.href = href.href;
            anchor.rel = "ugc nofollow noopener noreferrer";
            anchor.target = "_blank";
        } else {
            anchor.removeAttribute("href");
            anchor.removeAttribute("target");
        }
    }
    for (const image of fragment.querySelectorAll("img")) {
        const source = imageURL(image.getAttribute("src") ?? "", base);
        if (!source) {
            image.replaceWith(image.alt);
            continue;
        }
        image.src = source;
        image.loading = "lazy";
        image.decoding = "async";
        image.referrerPolicy = "no-referrer";
    }
    return fragment;
}

export async function previewContent(markdown: string, base: string) {
    const { marked } = await import("marked");
    return safeContent(marked.parse(markdown, { async: false, gfm: true, breaks: true }), base);
}
