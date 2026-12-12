import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/scripts/page-runtime", () => ({ registerPageLifecycle: vi.fn() }));
vi.mock("../src/scripts/logger", () => ({
    createClientLogger: () => ({ debug: vi.fn(), warn: vi.fn() }),
}));

import { collectMainRouteUrls, mountRoutePrefetch } from "../src/scripts/route-prefetch";

function documentWith(hrefs: string[]) {
    return {
        querySelectorAll: () => hrefs.map((href) => ({ href })),
    } as unknown as Pick<Document, "querySelectorAll">;
}

describe("main route prefetch URLs", () => {
    it("keeps internal navigation routes and removes the current page", () => {
        const current = new URL("https://example.org/");
        const urls = collectMainRouteUrls(
            documentWith([
                "https://example.org/",
                "https://example.org/archives/",
                "https://example.org/tags/",
                "https://example.org/about/#contact",
                "https://external.example/blog",
                "mailto:someone@example.org",
            ]),
            current,
        );
        expect(urls).toEqual(["/archives/", "/tags/", "/about/"]);
    });

    it("deduplicates repeated links and preserves query strings", () => {
        const current = new URL("https://example.org/");
        const urls = collectMainRouteUrls(
            documentWith([
                "https://example.org/archives/",
                "https://example.org/archives/",
                "https://example.org/categories/?view=grid",
            ]),
            current,
        );
        expect(urls).toEqual(["/archives/", "/categories/?view=grid"]);
    });

    it("skips malformed navigation links without aborting the rest", () => {
        const current = new URL("https://example.org/");
        const urls = collectMainRouteUrls(
            documentWith(["http://[invalid", "https://example.org/words/"]),
            current,
        );
        expect(urls).toEqual(["/words/"]);
    });
});

afterEach(() => vi.unstubAllGlobals());

it("does not prefetch on a touch-only homepage until the menu is opened", async () => {
    const menu = new EventTarget();
    const preload = vi.fn(async () => undefined);
    const idle = vi.fn((callback: () => void) => {
        callback();
        return 1;
    });
    vi.stubGlobal("window", {
        location: { href: "https://example.org/" },
        matchMedia: (query: string) => ({ matches: query.includes("pointer: coarse") }),
        requestIdleCallback: idle,
        cancelIdleCallback: vi.fn(),
        swup: { preload },
    });
    vi.stubGlobal("document", {
        ...documentWith(["https://example.org/archives/", "https://example.org/tags/"]),
        documentElement: { dataset: { staluxRoute: "home" } },
        querySelector: () => menu,
        readyState: "complete",
    });
    const dispose = mountRoutePrefetch();
    expect(idle).not.toHaveBeenCalled();
    expect(preload).not.toHaveBeenCalled();
    menu.dispatchEvent(new Event("click"));
    await vi.waitFor(() => expect(preload).toHaveBeenCalledOnce());
    expect(preload).toHaveBeenCalledWith("/archives/", { priority: false });
    dispose?.();
});

it("does not schedule speculative navigation from an idle desktop homepage", () => {
    const idle = vi.fn();
    const preload = vi.fn();
    const querySelector = vi.fn();
    vi.stubGlobal("window", {
        matchMedia: () => ({ matches: false }),
        requestIdleCallback: idle,
        swup: { preload },
    });
    vi.stubGlobal("document", {
        documentElement: { dataset: { staluxRoute: "home" } },
        readyState: "complete",
        querySelector,
    });
    expect(mountRoutePrefetch()).toBeUndefined();
    expect(querySelector).not.toHaveBeenCalled();
    expect(idle).not.toHaveBeenCalled();
    expect(preload).not.toHaveBeenCalled();
});
