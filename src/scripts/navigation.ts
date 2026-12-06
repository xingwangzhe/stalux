import { createClientLogger } from "./logger";

const logger = createClientLogger("navigation");

const siteNav = document.querySelector<HTMLElement>("[data-ref='stalux-site-nav']");
const siteHeader = document.querySelector<HTMLElement>(".stalux-site-header");
const navList = document.querySelector<HTMLElement>("[data-ref='stalux-nav-list']");
const navToggle = document.querySelector<HTMLButtonElement>("[data-ref='stalux-nav-toggle']");
const drawer = document.querySelector<HTMLDialogElement>("#stalux-mobile-navigation");
const panel = drawer?.querySelector("[data-ref='stalux-mobile-nav-panel']");
const mobileNav = window.matchMedia("(max-width: 600px)");
const searchLoading = document.querySelector<HTMLDialogElement>("[data-stalux-search-loading]");
const retrySearch = searchLoading?.querySelector<HTMLButtonElement>("[data-search-retry]");
const searchStatus = searchLoading?.querySelector<HTMLElement>("[data-search-status]");
let searchModule: typeof import("./search-dialog") | undefined;
let searchAttempt: AbortController | undefined;
let searchReady = false;

if (siteNav && siteHeader && navList && navToggle && drawer && panel) {
    const desktopContainer = navList.parentElement;
    const sentinel = document.querySelector("[data-stalux-nav-sentinel]");
    if (sentinel) {
        new IntersectionObserver(([entry]) => {
            if (!entry) return;
            siteNav.toggleAttribute("data-scrolled", !entry.isIntersecting);
            navToggle.toggleAttribute("data-scrolled", !entry.isIntersecting);
        }).observe(sentinel);
    }

    navToggle.addEventListener("click", () => {
        panel.append(navList);
        drawer.showModal();
        navToggle.setAttribute("aria-expanded", "true");
    });
    drawer.addEventListener("close", () => {
        if (drawer.open) return;
        desktopContainer?.append(navList);
        navToggle.setAttribute("aria-expanded", "false");
    });
    // The dialog fills the viewport; the panel is its only interactive child.
    // A pointer drag beginning inside the panel must not dismiss the dialog.
    let pressedOutside = false;
    drawer.addEventListener("pointerdown", (event) => {
        pressedOutside = event.target === drawer;
    });
    drawer.addEventListener("click", (event) => {
        if (pressedOutside && event.target === drawer) drawer.close();
        pressedOutside = false;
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
        if (height !== undefined) {
            const style = document.documentElement.style;
            style.setProperty("--stalux-site-header-height", `${Math.round(height)}px`);
            style.setProperty("--stalux-nav-offset", `${Math.round(height) + 16}px`);
        }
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

document.addEventListener("astro:after-swap", () => {
    drawer?.close();
    cancelSearch();
    searchLoading?.close();
    searchModule?.closeSearchDialog();
});
