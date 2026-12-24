// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";

vi.mock(
    "astro:transitions/client",
    () => import("astro/virtual-modules/transitions-swap-functions.js"),
);
vi.mock("../src/scripts/navigation-font", () => ({ prepareNavigationFont: vi.fn() }));
vi.mock("../src/scripts/back-to-top", () => ({ installBackToTop: vi.fn() }));

import "../src/scripts/view-transitions";

function prepare(loader = async () => {}) {
    const controller = new AbortController();
    const event = Object.assign(new Event("astro:before-preparation", { cancelable: true }), {
        signal: controller.signal,
        from: new URL("https://example.org/posts/a"),
        to: new URL("https://example.org/posts/b"),
        navigationType: "traverse",
        newDocument: new DOMParser().parseFromString(
            '<head><title>B</title></head><body><main><aside data-astro-transition-persist="sidebar"><div data-stalux-shell-slot="toc">new</div></aside><article id="stalux-article" data-stalux-route-fragment="article">B</article></main></body>',
            "text/html",
        ),
        loader,
    });
    document.dispatchEvent(event);
    return { controller, event };
}
it("clears busy state only for the current visit", async () => {
    const a = prepare(),
        b = prepare();
    a.controller.abort();
    await a.event.loader();
    expect(document.documentElement.hasAttribute("aria-busy")).toBe(true);
    b.controller.abort();
    expect(document.documentElement.hasAttribute("aria-busy")).toBe(false);
});
it("refreshes only article and TOC, keeps SDK styles and skips history animation", async () => {
    document.body.innerHTML =
        '<main><aside data-astro-transition-persist="sidebar"><div data-stalux-shell-slot="toc">old</div></aside><article id="stalux-article" data-stalux-route-fragment="article">A</article></main>';
    const aside = document.querySelector("aside");
    const style = document.head.appendChild(document.createElement("style"));
    const { event } = prepare();
    await event.loader();
    const skipTransition = vi.fn();
    const scroll = vi.spyOn(window, "scrollTo");
    const swap = Object.assign(new Event("astro:before-swap"), {
        from: event.from,
        to: event.to,
        newDocument: event.newDocument,
        signal: event.signal,
        viewTransition: { skipTransition, ready: Promise.resolve(), finished: Promise.resolve() },
        swap: vi.fn(),
    });
    document.dispatchEvent(swap);
    swap.swap();
    document.dispatchEvent(new Event("astro:after-swap"));
    expect(document.title).toBe("B");
    expect(document.querySelector("article")?.textContent).toBe("B");
    expect(document.querySelector("aside")).toBe(aside);
    expect(aside?.textContent).toBe("new");
    expect(style.isConnected).toBe(true);
    expect(skipTransition).toHaveBeenCalledOnce();
    expect(scroll).toHaveBeenCalledWith({ top: 0, left: 0, behavior: "instant" });
    scroll.mockRestore();
});

it("ends delayed progress even when the Astro loader rejects", async () => {
    vi.useFakeTimers();
    try {
        const { event } = prepare(async () => {
            throw new Error("network");
        });
        const html = document.documentElement;
        expect(html.hasAttribute("data-stalux-loading")).toBe(false);
        vi.advanceTimersByTime(81);
        expect(html.hasAttribute("data-stalux-loading")).toBe(true);
        await expect(event.loader()).rejects.toThrow("network");
        expect(html.hasAttribute("aria-busy")).toBe(false);
        expect(html.hasAttribute("data-stalux-loading")).toBe(false);
    } finally {
        vi.useRealTimers();
    }
});
it("does not swap a prepared document after another navigation starts", async () => {
    const { event, controller } = prepare();
    await event.loader();
    const fallback = vi.fn();
    const swap = Object.assign(new Event("astro:before-swap"), {
        from: event.from,
        to: event.to,
        newDocument: event.newDocument,
        signal: event.signal,
        viewTransition: {
            skipTransition: vi.fn(),
            ready: Promise.resolve(),
            finished: Promise.resolve(),
        },
        swap: fallback,
    });
    document.dispatchEvent(swap);
    controller.abort();
    const current = prepare();
    const body = document.body.innerHTML;
    swap.swap();
    expect(document.body.innerHTML).toEqual(body);
    expect(fallback).not.toHaveBeenCalled();
    expect(document.documentElement.getAttribute("aria-busy")).toBe("true");
    current.controller.abort();
});
