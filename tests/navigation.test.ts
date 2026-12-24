// @vitest-environment happy-dom

import { afterEach, beforeEach, expect, it, vi } from "vitest";

const search = vi.hoisted(() => ({
    closeSearchDialog: vi.fn(),
    openSearchDialog: vi.fn(async () => undefined),
}));
vi.mock("../src/scripts/search-dialog", () => search);

let onResize: ResizeObserverCallback;

beforeEach(async () => {
    vi.resetModules();
    vi.clearAllMocks();
    // A fresh document is needed because navigation binds to the retained shell once.
    document.body.innerHTML = `
        <header class="stalux-site-header">
            <nav data-ref="stalux-site-nav">
                <button data-ref="stalux-nav-toggle"></button>
                <div>
                    <ul data-ref="stalux-nav-list"><li><button data-ref="stalux-search-btn"></button></li></ul>
                </div>
                <dialog id="stalux-mobile-navigation" closedby="any"></dialog>
            </nav>
        </header>
        <template data-stalux-search></template>
        <dialog data-stalux-search-loading>
            <p data-search-status data-loading="Loading" data-error="Search failed"></p>
            <button data-search-dismiss></button>
            <button data-search-retry hidden></button>
        </dialog>`;
    vi.stubGlobal(
        "ResizeObserver",
        class {
            constructor(cb: ResizeObserverCallback) {
                onResize = cb;
            }
            observe() {}
        },
    );
    await import("../src/scripts/navigation");
});

afterEach(() => {
    document.body.replaceChildren();
    document.documentElement.removeAttribute("style");
    vi.unstubAllGlobals();
});

it("moves the same list into the native dialog and restores it on close", () => {
    const list = document.querySelector("[data-ref='stalux-nav-list']");
    const container = list?.parentElement;
    const toggle = document.querySelector<HTMLButtonElement>("[data-ref='stalux-nav-toggle']");
    const dialog = document.querySelector<HTMLDialogElement>("dialog");
    toggle?.click();
    expect(dialog?.open).toBe(true);
    expect(dialog?.contains(list ?? null)).toBe(true);
    expect(toggle?.getAttribute("aria-expanded")).toBe("true");
    document.dispatchEvent(new Event("astro:after-swap"));
    dialog?.dispatchEvent(new Event("close"));
    expect(dialog?.open).toBe(false);
    expect(list?.parentElement).toBe(container);
    expect(toggle?.getAttribute("aria-expanded")).toBe("false");
});

it("publishes the actual header height for CSS offsets", () => {
    const header = document.querySelector("header");
    onResize(
        [
            {
                target: header,
                borderBoxSize: [{ blockSize: 62, inlineSize: 300 }],
                contentBoxSize: [],
                contentRect: new DOMRect(),
                devicePixelContentBoxSize: [],
            },
        ] as ResizeObserverEntry[],
        {} as ResizeObserver,
    );
    expect(document.documentElement.style.getPropertyValue("--stalux-site-header-height")).toBe(
        "62px",
    );
});

it("responds immediately to a cold search and cancels it on navigation", async () => {
    const button = document.querySelector<HTMLButtonElement>("[data-ref='stalux-search-btn']")!;
    const loading = document.querySelector<HTMLDialogElement>("[data-stalux-search-loading]")!;
    button.click();
    expect(loading.open).toBe(true);
    expect(loading.textContent).toContain("Loading");
    document.dispatchEvent(new Event("astro:before-swap"));
    // Close and cancel before Astro detaches the persistent header.
    expect(loading.open).toBe(false);
    document.dispatchEvent(new Event("astro:after-swap"));
    await vi.dynamicImportSettled();
    expect(search.openSearchDialog).not.toHaveBeenCalled();
});

it("shows a retry when the index fails, without rendering an empty search", async () => {
    search.openSearchDialog.mockRejectedValueOnce(new Error("offline"));
    const button = document.querySelector<HTMLButtonElement>("[data-ref='stalux-search-btn']")!;
    const loading = document.querySelector<HTMLDialogElement>("[data-stalux-search-loading]")!;
    const retry = loading.querySelector<HTMLButtonElement>("[data-search-retry]")!;
    button.click();
    await vi.waitFor(() => expect(retry.hidden).toBe(false));
    expect(loading.textContent).toContain("Search failed");
    retry.click();
    await vi.waitFor(() => expect(loading.open).toBe(false));
    expect(search.openSearchDialog).toHaveBeenCalledTimes(2);
});
