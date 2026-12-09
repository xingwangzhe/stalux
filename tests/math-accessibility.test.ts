import { afterEach, expect, it, vi } from "vitest";
import { mountMathAccessibility } from "../src/scripts/math-accessibility";

afterEach(() => vi.unstubAllGlobals());

it("makes only visible overflowing formulas keyboard reachable and cleans up owned tab stops", () => {
    let intersect: IntersectionObserverCallback | undefined;
    let resized: ResizeObserverCallback | undefined;
    const io = { observe: vi.fn(), disconnect: vi.fn() };
    const ro = { observe: vi.fn(), unobserve: vi.fn(), disconnect: vi.fn() };
    vi.stubGlobal(
        "IntersectionObserver",
        class {
            readonly observe = io.observe;
            readonly disconnect = io.disconnect;
            constructor(callback: IntersectionObserverCallback) {
                intersect = callback;
            }
        },
    );
    vi.stubGlobal(
        "ResizeObserver",
        class {
            readonly observe = ro.observe;
            readonly unobserve = ro.unobserve;
            readonly disconnect = ro.disconnect;
            constructor(callback: ResizeObserverCallback) {
                resized = callback;
            }
        },
    );

    const operations: string[] = [];
    const makeEquation = (initial?: string) => {
        const attributes = new Map(initial === undefined ? [] : [["tabindex", initial]]);
        return {
            clientWidth: 100,
            get scrollWidth() {
                operations.push("read");
                return 180;
            },
            hasAttribute: (name: string) => attributes.has(name),
            getAttribute: (name: string) => attributes.get(name),
            setAttribute: (name: string, value: string) => {
                operations.push("write");
                attributes.set(name, value);
            },
            removeAttribute: (name: string) => attributes.delete(name),
        };
    };
    const automatic = makeEquation();
    const author = makeEquation("-1");
    const small = { ...makeEquation(), scrollWidth: 100 };
    const fakeDocument = {
        querySelector: () => ({ querySelectorAll: () => [automatic, author, small] }),
    };

    const dispose = mountMathAccessibility(fakeDocument as unknown as Document);
    expect(io.observe).toHaveBeenCalledTimes(3);
    expect(automatic.getAttribute("tabindex")).toBeUndefined();
    operations.length = 0;
    const entries = [automatic, author, small].map((target) => ({ target, isIntersecting: true }));
    intersect?.(
        entries as unknown as IntersectionObserverEntry[],
        io as unknown as IntersectionObserver,
    );
    expect(operations).toEqual(["read", "read", "write"]);
    expect(automatic.getAttribute("tabindex")).toBe("0");
    expect(author.getAttribute("tabindex")).toBe("-1");
    expect(small.getAttribute("tabindex")).toBeUndefined();

    automatic.clientWidth = 200;
    resized?.(
        [{ target: automatic }] as unknown as ResizeObserverEntry[],
        ro as unknown as ResizeObserver,
    );
    expect(automatic.getAttribute("tabindex")).toBeUndefined();

    automatic.clientWidth = 100;
    resized?.(
        [{ target: automatic }] as unknown as ResizeObserverEntry[],
        ro as unknown as ResizeObserver,
    );
    dispose?.();
    expect(automatic.getAttribute("tabindex")).toBeUndefined();
    expect(author.getAttribute("tabindex")).toBe("-1");
    expect(io.disconnect).toHaveBeenCalledOnce();
    expect(ro.disconnect).toHaveBeenCalledOnce();
});
