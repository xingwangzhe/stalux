const CONTAINER = "[data-stalux-reveal]";
const MAX_CONTAINERS = 48;

export function mountListReveal(): (() => void) | undefined {
    const html = document.documentElement;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (
        document.hidden ||
        preference.matches ||
        html.dataset.staluxVtPreset === "restore" ||
        typeof IntersectionObserver !== "function"
    )
        return;
    const containers = [...document.querySelectorAll(CONTAINER)]
        .filter(
            (element) =>
                element.hasAttribute("data-stalux-shell-fresh") ||
                !element.closest("[data-astro-transition-persist]"),
        )
        .slice(0, MAX_CONTAINERS);
    if (!containers.length) return;

    const animated = new Set<Element>();
    const observer = new IntersectionObserver(
        (entries) => {
            for (const { isIntersecting, target } of entries) {
                if (!isIntersecting) continue;
                observer.unobserve(target);
                // The route cue owns rows already visible at the swap. Rows below
                // the fold still unroll once when the reader scrolls to them.
                if (document.hidden || preference.matches || html.dataset.staluxVtPreset) continue;
                target.setAttribute("data-stalux-revealing", "");
                animated.add(target);
            }
        },
        { threshold: 0.05 },
    );
    for (const container of containers) observer.observe(container);

    return () => {
        observer.disconnect();
        for (const container of animated) container.removeAttribute("data-stalux-revealing");
    };
}
