import { createClientLogger } from "./logger";

const logger = createClientLogger("navigation");

const siteNav = document.querySelector<HTMLElement>("[data-ref='stalux-site-nav']");
const siteHeader = document.querySelector<HTMLElement>(".stalux-site-header");
const navList = document.querySelector<HTMLElement>("[data-ref='stalux-nav-list']");
const navToggle = document.querySelector<HTMLButtonElement>("[data-ref='stalux-nav-toggle']");
const drawer = document.querySelector<HTMLDialogElement>("#stalux-mobile-navigation");
const mobileNav = window.matchMedia("(max-width: 600px)");
const searchLoading = document.querySelector<HTMLDialogElement>("[data-stalux-search-loading]");
const retrySearch = searchLoading?.querySelector<HTMLButtonElement>("[data-search-retry]");
const searchStatus = searchLoading?.querySelector<HTMLElement>("[data-search-status]");
let searchModule: typeof import("./search-dialog") | undefined;
let searchAttempt: AbortController | undefined;
let searchReady = false;

if (siteNav && siteHeader && navList && navToggle && drawer) {
    const desktopContainer = navList.parentElement;
    const sentinel = document.querySelector("[data-stalux-nav-sentinel]");
    // Scroll-driven CSS owns the visual state where supported. The observer
    // supplies the same state on older browsers.
    const cssScrollState =
        typeof CSS !== "undefined" &&
        CSS.supports("animation-timeline", "scroll(root block)") &&
        CSS.supports("animation-range", "23px 24px");
    if (sentinel && !cssScrollState && typeof IntersectionObserver === "function") {
        new IntersectionObserver(([entry]) => {
            if (!entry) return;
            siteNav.toggleAttribute("data-scrolled", !entry.isIntersecting);
        }).observe(sentinel);
    }

    navToggle.addEventListener("click", () => {
        drawer.append(navList);
        drawer.showModal();
        navToggle.setAttribute("aria-expanded", "true");
    });
    drawer.addEventListener("close", () => {
        if (drawer.open) return;
        desktopContainer?.append(navList);
        navToggle.setAttribute("aria-expanded", "false");
    });
    if (!("closedBy" in HTMLDialogElement.prototype)) {
        const isOutside = ({ clientX, clientY }: MouseEvent) => {
            const { left, right, top, bottom } = drawer.getBoundingClientRect();
            return clientX < left || clientX >= right || clientY < top || clientY >= bottom;
        };
        let pressedOutside = false;
        drawer.addEventListener("pointerdown", (event) => {
            pressedOutside = isOutside(event);
        });
        drawer.addEventListener("click", (event) => {
            if (pressedOutside && isOutside(event)) drawer.close();
            pressedOutside = false;
        });
    }
    drawer.addEventListener("click", (event) => {
        if (event.target instanceof Element) {
            const link = event.target.closest<HTMLAnchorElement>("a[data-ref='stalux-nav-link']");
            if (link?.pathname === location.pathname) drawer.close();
        }
    });
    mobileNav.addEventListener("change", () => {
        if (!mobileNav.matches) drawer.close();
    });

    const resize = new ResizeObserver((entries) => {
        const header = entries.find(({ target }) => target === siteHeader);
        const height = header?.borderBoxSize[0]?.blockSize;
        if (height === undefined) return;

        const property = "--stalux-site-header-height";
        const measured = `${Math.round(height)}px`;
        const root = document.documentElement;
        // Registered lengths resolve rem to px. Avoid invalidating styles for an unchanged offset.
        if (getComputedStyle(root).getPropertyValue(property).trim() !== measured)
            root.style.setProperty(property, measured);
    });
    resize.observe(siteHeader, { box: "border-box" });
}

function showSearchLoading() {
    if (searchReady || !searchLoading) return;
    if (retrySearch) retrySearch.hidden = true;
    if (searchStatus) searchStatus.textContent = searchStatus.dataset.loading ?? "";
    if (!searchLoading.open) searchLoading.showModal();
}

async function openSearch() {
    if (searchAttempt) return;
    drawer?.close();
    const attempt = new AbortController();
    searchAttempt = attempt;
    showSearchLoading();

    try {
        searchModule ??= await import("./search-dialog");
        if (attempt.signal.aborted) return;
        await searchModule.openSearchDialog(attempt.signal);
        if (attempt.signal.aborted) return;
        searchReady = true;
        searchLoading?.close();
    } catch (error) {
        if (attempt.signal.aborted) return;
        searchReady = false;
        if (searchStatus) searchStatus.textContent = searchStatus.dataset.error ?? "";
        if (retrySearch) retrySearch.hidden = false;
        logger.error("search dialog failed to open; next click can retry", error);
    } finally {
        if (searchAttempt === attempt) searchAttempt = undefined;
    }
}

function cancelSearch() {
    searchAttempt?.abort();
    searchAttempt = undefined;
}

document.querySelector("[data-ref='stalux-search-btn']")?.addEventListener("click", openSearch);
retrySearch?.addEventListener("click", openSearch);
searchLoading?.addEventListener("cancel", cancelSearch);
searchLoading?.querySelector("[data-search-dismiss]")?.addEventListener("click", cancelSearch);

document.addEventListener("astro:before-swap", () => {
    // Astro moves the persistent header through a disconnected body. Orama's
    // custom element cannot survive that move; retain the search engine cache,
    // not a broken modal host. A fresh host is created on the next click.
    cancelSearch();
    searchLoading?.close();
    searchModule?.closeSearchDialog();
});
document.addEventListener("astro:after-swap", () => drawer?.close());
