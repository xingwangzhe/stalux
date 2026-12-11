import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
    mount: undefined as undefined | (() => () => void),
    load: vi.fn(),
}));
vi.mock("../src/scripts/page-runtime", () => ({
    registerPageLifecycle: (_key: string, mount: () => () => void) => {
        state.mount = mount;
    },
}));
vi.mock("../src/components/stalux/comments/client", () => ({ mountWaline: state.load }));
async function setup({
    observerEnabled = true,
    config = '{"serverURL":"https://example.com"}',
} = {}) {
    vi.resetModules();
    state.load.mockReset();
    const destroy = vi.fn();
    state.load.mockReturnValue(destroy);
    const retry = Object.assign(new EventTarget(), { hidden: true });
    const feedback = { hidden: true };
    const readConfig = vi.fn(() => config);
    const container = {
        dataset: {
            get walineConfig() {
                return readConfig();
            },
        },
        querySelector: (s: string) => (s.includes("retry") ? retry : feedback),
        setAttribute: vi.fn(),
        removeAttribute: vi.fn(),
    };
    const element = { isConnected: true };
    let intersect: (entries: { isIntersecting: boolean }[]) => void = () => {};
    vi.stubGlobal("document", {
        querySelector: (s: string) => (s === "#waline-container" ? container : element),
    });
    const reload = vi.fn();
    vi.stubGlobal("window", {
        ...(observerEnabled && { IntersectionObserver: true }),
        get innerHeight() {
            throw new Error("Comment registration must not force viewport layout");
        },
        location: { reload },
    });
    vi.stubGlobal(
        "IntersectionObserver",
        class {
            constructor(callback: typeof intersect) {
                intersect = callback;
            }
            observe() {}
            disconnect = vi.fn();
        },
    );
    await import("../src/scripts/waline");
    const dispose = state.mount?.();
    return {
        retry,
        reload,
        feedback,
        destroy,
        dispose,
        readConfig,
        visible: () => intersect([{ isIntersecting: true }]),
    };
}
afterEach(() => vi.unstubAllGlobals());
describe("Waline page lifecycle", () => {
    it("initializes once for repeated viewport notifications and destroys before swap", async () => {
        const page = await setup();
        expect(page.readConfig).not.toHaveBeenCalled();
        page.visible();
        page.visible();
        await vi.dynamicImportSettled();
        page.visible();
        expect(page.readConfig).toHaveBeenCalledOnce();
        expect(state.load).toHaveBeenCalledTimes(1);
        expect(state.load).toHaveBeenCalledWith(
            { serverURL: "https://example.com" },
            expect.anything(),
        );
        page.dispose?.();
        expect(page.destroy).toHaveBeenCalledOnce();
    });
    it("does not mount a module that resolves after navigation", async () => {
        const page = await setup();
        page.visible();
        page.dispose?.();
        await vi.dynamicImportSettled();
        expect(page.readConfig).not.toHaveBeenCalled();
        expect(state.load).not.toHaveBeenCalled();
    });
    it("loads without waiting for viewport notifications when the observer is unavailable", async () => {
        const page = await setup({ observerEnabled: false });
        await vi.dynamicImportSettled();
        expect(state.load).toHaveBeenCalledOnce();
        page.dispose?.();
        expect(page.destroy).toHaveBeenCalledOnce();
    });
    it("offers retry when the emitted options cannot be decoded", async () => {
        const page = await setup({ config: "{" });
        page.visible();
        await vi.dynamicImportSettled();
        expect(state.load).not.toHaveBeenCalled();
        expect(page.retry.hidden).toBe(false);
        expect(page.feedback.hidden).toBe(false);
        page.readConfig.mockReturnValueOnce('{"serverURL":"https://example.com"}');
        page.retry.dispatchEvent(new Event("click"));
        await vi.dynamicImportSettled();
        expect(state.load).toHaveBeenCalledOnce();
        page.dispose?.();
    });
    it("retries after initialization failure and removes the retry listener on disposal", async () => {
        const page = await setup();
        state.load.mockImplementationOnce(() => {
            throw new Error("network");
        });
        page.visible();
        await vi.dynamicImportSettled();
        expect(page.retry.hidden).toBe(false);
        expect(page.feedback.hidden).toBe(false);
        page.retry.dispatchEvent(new Event("click"));
        await vi.dynamicImportSettled();
        expect(page.reload).not.toHaveBeenCalled();
        expect(state.load).toHaveBeenCalledTimes(2);
        page.dispose?.();
        page.retry.dispatchEvent(new Event("click"));
        await vi.dynamicImportSettled();
        expect(state.load).toHaveBeenCalledTimes(2);
    });
});
