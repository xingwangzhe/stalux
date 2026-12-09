import { afterEach, expect, it, vi } from "vitest";
import { installBackToTop } from "../src/scripts/back-to-top";

afterEach(() => vi.unstubAllGlobals());

it("only observes the threshold to control the native link's visibility", () => {
    const link = { toggleAttribute: vi.fn() };
    const sentinel = {};
    const observe = vi.fn();
    let deliver: IntersectionObserverCallback;
    vi.stubGlobal("document", {
        querySelector: (selector: string) =>
            selector === "[data-stalux-back-to-top]" ? link : sentinel,
    });
    vi.stubGlobal(
        "IntersectionObserver",
        class {
            constructor(callback: IntersectionObserverCallback) {
                deliver = callback;
            }
            observe = observe;
        },
    );
    installBackToTop();
    expect(observe).toHaveBeenCalledExactlyOnceWith(sentinel);
    deliver!([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(link.toggleAttribute).toHaveBeenLastCalledWith("data-stalux-back-to-top-visible", true);
    deliver!([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(link.toggleAttribute).toHaveBeenLastCalledWith("data-stalux-back-to-top-visible", false);
});

it("does not query the DOM or create an observer when the CSS path is supported", () => {
    const querySelector = vi.fn();
    const supports = vi.fn(() => true);
    vi.stubGlobal("document", { querySelector });
    vi.stubGlobal("CSS", { supports });
    installBackToTop();
    expect(supports).toHaveBeenCalledTimes(3);
    expect(querySelector).not.toHaveBeenCalled();
});
