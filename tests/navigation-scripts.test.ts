// @vitest-environment happy-dom
import { swapFunctions } from "astro/virtual-modules/transitions-swap-functions.js";
import { expect, it } from "vitest";

it("uses Astro script identity across swaps and respects explicit reruns", () => {
    const make = () =>
        new DOMParser().parseFromString(
            '<script type="module" src="/a.js"></script><script>init()</script><script data-astro-rerun>init()</script>',
            "text/html",
        );
    const first = make(),
        second = make();
    swapFunctions.deselectScripts(first);
    expect(first.querySelectorAll("[data-astro-exec]")).toHaveLength(0);
    swapFunctions.deselectScripts(second);
    expect(Array.from(second.scripts, (s) => s.hasAttribute("data-astro-exec"))).toEqual([
        true,
        true,
        false,
    ]);
});
