const PATTERN_COUNT = 42;
const FADE_DURATION_MS = 300;
const MOBILE_BACKGROUND = "(max-width: 600px) and (max-height: 950px)";

function pickPattern(style: CSSStyleDeclaration): string | undefined {
    if (style.getPropertyValue("--stalux-bg-image").trim()) return;
    const pattern = /\/background\/pattern-(?<index>\d+)\.min\.dark(?:\.mobile)?\.webp"\)$/u.exec(
        style.backgroundImage,
    )?.groups?.index;
    if (!pattern) return;
    const offset = 1 + Math.floor(Math.random() * (PATTERN_COUNT - 1));
    const index = ((Number(pattern) - 1 + offset) % PATTERN_COUNT) + 1;
    const size = window.matchMedia(MOBILE_BACKGROUND).matches ? ".mobile" : "";
    return `/background/pattern-${index}.min.dark${size}.webp`;
}

export function installRouteBackground(): (() => void) | undefined {
    const background = document.querySelector<HTMLElement>("[data-stalux-background]");
    const next = background?.querySelector<HTMLElement>("[data-stalux-background-next]");
    if (!(background && next)) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const reduceData = window.matchMedia("(prefers-reduced-data: reduce)");
    let latest = 0;
    let fading: Promise<void> | undefined;

    const switchPattern = async (revision: number) => {
        // Finish any visible crossfade before replacing its incoming image.
        if (fading) await fading;
        if (revision !== latest || reduceData.matches) return;

        const url = pickPattern(getComputedStyle(background));
        if (!url) return;
        const image = new Image();
        image.fetchPriority = "low";
        image.src = url;
        try {
            await image.decode();
        } catch {
            return;
        }
        if (revision !== latest || reduceData.matches) return;

        const cssImage = `url("${url}")`;
        const promote = () => background.style.setProperty("--stalux-bg-current", cssImage);
        if (reduceMotion.matches) {
            promote();
            return;
        }

        next.style.backgroundImage = cssImage;
        const animation = next.animate(
            { opacity: [0, 1] },
            {
                duration: FADE_DURATION_MS,
                easing: "ease-in-out",
                fill: "forwards",
            },
        );
        fading = animation.finished
            .then(promote, () => {
                // A canceled fade leaves the outgoing image in place.
            })
            .finally(() => {
                // Commit the fully opaque pattern before clearing the overlay.
                animation.cancel();
                next.style.removeProperty("background-image");
                fading = undefined;
            });
    };

    return () => {
        void switchPattern(++latest);
    };
}
