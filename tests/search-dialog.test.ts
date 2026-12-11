// @vitest-environment happy-dom

import { expect, it, vi } from "vitest";
import { openSearchDialog } from "../src/scripts/search-dialog";

const setup = vi.hoisted(() => ({
    ready: vi.fn(async () => {}),
    searchPreview: vi.fn(async (_term: string) => []),
    defineCustomElement: vi.fn(),
}));
vi.mock("../src/scripts/orama-client", () => ({
    createOramaSearch: () => ({ ready: setup.ready, searchPreview: setup.searchPreview }),
}));
vi.mock("@orama/wc-components/dist/components/orama-search-box.js", () => ({
    defineCustomElement: setup.defineCustomElement,
}));

it("opens exactly one official Orama modal without a wrapper", async () => {
    document.body.innerHTML = `<template data-stalux-search data-search-dictionary='{"searchPlaceholder":"Localized search","noResultsFound":"Localized empty state"}'><orama-search-box data-stalux-search></orama-search-box></template>`;
    const signal = new AbortController().signal;
    await Promise.all([openSearchDialog(signal), openSearchDialog(signal)]);
    expect(document.querySelectorAll("orama-search-box")).toHaveLength(1);
    expect(document.querySelector("orama-search-box")).toMatchObject({
        layout: "modal",
        open: true,
        colorScheme: "dark",
        themeConfig: {
            colors: {
                dark: {
                    "--background-color-accent": "var(--stalux-prose-surface)",
                    "--border-color-accent": "var(--tag-bg)",
                    "--text-color-accent": "var(--accent-text)",
                },
            },
        },
        dictionary: {
            searchPlaceholder: "Localized search",
            noResultsFound: "Localized empty state",
        },
    });
    expect(document.querySelector("dialog")).toBeNull();
    expect(setup.ready).not.toHaveBeenCalled();
    expect(setup.searchPreview).not.toHaveBeenCalled();
    expect(setup.defineCustomElement).toHaveBeenCalledTimes(1);
});

it("starts searching after a nonblank query and allows another query after a failure", async () => {
    document.body.innerHTML =
        "<template data-stalux-search><orama-search-box data-stalux-search></orama-search-box></template>";
    await openSearchDialog(new AbortController().signal);
    const box = document.querySelector<
        HTMLElement & {
            oramaCoreClientInstance: {
                search(options: { term?: string }): Promise<{ count: number; hits: unknown[] }>;
            };
        }
    >("orama-search-box");
    expect(box).not.toBeNull();
    const client = box?.oramaCoreClientInstance;
    expect(await client?.search({})).toEqual({ count: 0, hits: [] });
    expect(await client?.search({ term: ' "　 " ' })).toEqual({ count: 0, hits: [] });
    expect(setup.searchPreview).not.toHaveBeenCalled();

    setup.searchPreview.mockRejectedValueOnce(new Error("Index unavailable"));
    await expect(client?.search({ term: '"Bun runtime"' })).rejects.toThrow("Index unavailable");
    await expect(client?.search({ term: "Astro" })).resolves.toEqual({ count: 0, hits: [] });
    expect(setup.searchPreview.mock.calls).toEqual([['"Bun runtime"'], ["Astro"]]);
});

it("keeps a dialog closed when opening was cancelled by navigation", async () => {
    document.body.innerHTML = "<template data-stalux-search></template>";
    const signal = AbortSignal.abort();
    await openSearchDialog(signal);
    expect(document.querySelector("orama-search-box")).toBeNull();
});
