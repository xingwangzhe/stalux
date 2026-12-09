/** Preserve EC's keyboard scroll access when an offscreen code subtree becomes rendered. */
export function mountCodeAccessibility(target: Document = document): (() => void) | undefined {
    const selector = "code[data-stalux-offscreen-code]";
    const codes = new Set(target.querySelectorAll<HTMLElement>(selector));
    if (!codes.size) return;
    const overflowingPre = (code: Element): HTMLElement | undefined => {
        if (!code.isConnected) return;
        const pre = code.parentElement;
        if (pre?.tagName !== "PRE" || pre.hasAttribute("tabindex")) return;
        if (
            typeof code.checkVisibility === "function" &&
            !code.checkVisibility({ contentVisibilityAuto: true })
        )
            return;
        return pre.scrollWidth > pre.clientWidth ? pre : undefined;
    };
    const enableKeyboardScroll = (pre: HTMLElement | undefined) => {
        if (!pre) return;
        pre.setAttribute("tabindex", "0");
        if (!pre.hasAttribute("role")) pre.setAttribute("role", "region");
    };
    const reveal = (event: Event) => {
        if ((event as Event & { skipped?: boolean }).skipped) return;
        if (event.target instanceof HTMLElement && codes.has(event.target))
            enableKeyboardScroll(overflowingPre(event.target));
    };
    let observer: IntersectionObserver | undefined;
    if (typeof IntersectionObserver === "function") {
        observer = new IntersectionObserver((entries, currentObserver) => {
            const visible = entries.filter((entry) => entry.isIntersecting);
            const overflowing = visible.map(({ target }) => overflowingPre(target));
            for (const pre of overflowing) enableKeyboardScroll(pre);
            for (const { target } of visible) currentObserver.unobserve(target);
        });
        for (const code of codes) observer.observe(code);
    } else {
        for (const pre of Array.from(codes, overflowingPre)) enableKeyboardScroll(pre);
    }
    target.addEventListener("contentvisibilityautostatechange", reveal, true);
    return () => {
        observer?.disconnect();
        target.removeEventListener("contentvisibilityautostatechange", reveal, true);
    };
}
