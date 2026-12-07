import { initTocScrollSpy } from "../utils/toc-scrollspy";
import { registerPageLifecycle } from "./page-runtime";

/** Observe the TOC itself before inspecting article headings. Hidden sidebars
 *  never need heading observation, and a desktop resize can reveal the TOC. */
registerPageLifecycle("toc-scrollspy", () => {
    const container = document.querySelector<HTMLElement>("[data-toc-active-class]");
    const activeClass = container?.dataset.tocActiveClass;
    if (!container) return;
    if (!activeClass || typeof IntersectionObserver !== "function") return;

    let cleanup: (() => void) | undefined;
    let disposed = false;
    let watching = false;
    const observer = new IntersectionObserver(([entry]) => {
        if (disposed || !entry) return;
        if (entry.isIntersecting && !watching) {
            watching = true;
            cleanup = initTocScrollSpy(activeClass);
        } else if (!entry.isIntersecting && watching) {
            watching = false;
            cleanup?.();
            cleanup = undefined;
        }
    });
    observer.observe(container);

    return () => {
        disposed = true;
        observer.disconnect();
        cleanup?.();
    };
});
