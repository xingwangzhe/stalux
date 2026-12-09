/** CSS handles the threshold without DOM mutations on browsers supporting both primitives. */
export function installBackToTop(): void {
    if (
        typeof CSS !== "undefined" &&
        CSS.supports("container-type", "scroll-state") &&
        CSS.supports("animation-timeline", "scroll(root block)") &&
        CSS.supports("animation-range", "241px 242px")
    )
        return;

    const sentinel = document.querySelector("[data-stalux-scroll-sentinel]");
    const link = document.querySelector<HTMLAnchorElement>("[data-stalux-back-to-top]");
    if (!(sentinel && link)) return;

    if (typeof IntersectionObserver !== "function") {
        link.toggleAttribute("data-stalux-back-to-top-visible", true);
        return;
    }
    new IntersectionObserver(([entry]) => {
        if (entry) link.toggleAttribute("data-stalux-back-to-top-visible", !entry.isIntersecting);
    }).observe(sentinel);
}
