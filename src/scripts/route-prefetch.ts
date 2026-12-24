/**
 * Desktop hover, focus and individual touch links are handled by Astro.
 * On touch-only homepages, opening the menu may warm its first destination.
 * An idle homepage does not download any other documents.
 */
import { prefetch } from "astro/virtual-modules/prefetch.js";
import { registerPageLifecycle } from "./page-runtime";

export function collectMainRouteUrls(
    documentLike: Pick<Document, "querySelectorAll"> = document,
    current = new URL(window.location.href),
): string[] {
    const urls = new Set<string>();
    for (const anchor of documentLike.querySelectorAll<HTMLAnchorElement>(
        'a[data-ref="stalux-nav-link"]',
    )) {
        let url: URL;
        try {
            url = new URL(anchor.href, current);
        } catch {
            continue;
        }
        if (url.origin !== current.origin) continue;
        if (url.pathname === current.pathname && url.search === current.search) continue;
        urls.add(`${url.pathname}${url.search}`);
    }
    return [...urls];
}

export function mountRoutePrefetch(): (() => void) | undefined {
    if (typeof window === "undefined" || typeof document === "undefined") return;
    if (document.documentElement.dataset.staluxRoute !== "home") return;
    if (window.matchMedia?.("(prefers-reduced-data: reduce)")?.matches) return;
    if (!window.matchMedia?.("(hover: none) and (pointer: coarse)")?.matches) return;
    const menu = document.querySelector('[data-ref="stalux-nav-toggle"]');
    if (!menu) return;

    let cancelled = false;
    let stopIdle: (() => void) | undefined;
    const run = () => {
        if (cancelled || document.hidden) return;
        const [url] = collectMainRouteUrls();
        if (!url) return;
        // Optional warming must not interfere with a reader clicking a link.
        void Promise.resolve()
            .then<unknown>(() => !cancelled && prefetch(url))
            .catch(() => undefined);
    };
    const schedule = () => {
        if (typeof window.requestIdleCallback === "function") {
            const id = window.requestIdleCallback(run, { timeout: 2000 });
            stopIdle = () => window.cancelIdleCallback?.(id);
        } else {
            const id = setTimeout(run, 1);
            stopIdle = () => clearTimeout(id);
        }
    };
    menu.addEventListener("click", schedule, { once: true });
    return () => {
        cancelled = true;
        menu.removeEventListener("click", schedule);
        stopIdle?.();
    };
}

registerPageLifecycle("route-prefetch", mountRoutePrefetch);
