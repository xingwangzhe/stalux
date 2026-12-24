import {
    swapFunctions,
    type TransitionBeforePreparationEvent,
    type TransitionBeforeSwapEvent,
} from "astro:transitions/client";
import { getRouteMotionPreset } from "../utils/route-motion-policy";
import { installBackToTop } from "./back-to-top";
import { prepareNavigationFont } from "./navigation-font";
import { installRouteBackground } from "./route-background";
import {
    getRouteRegion,
    getRouteStage,
    getStageExit,
    isOversizedStage,
    offsetTransform,
    prepareRouteMotion,
    type RouteMotion,
} from "./route-motion";
import { animateRouteOut } from "./route-out";
import { pageLoadGate, routeFragment, routeTarget, visitOwner } from "./route-visit";
import { hydrateShells, markRetainedShells, snapshotShellSlots } from "./shell-hydration";
import { cancelPageScroll, glideToTop } from "./smooth-scroll";

const owner = visitOwner<TransitionBeforePreparationEvent>();
const pageLoad = pageLoadGate();
let scriptId = 0;
const executable = (script: HTMLScriptElement) =>
    script.dataset.astroExec !== "" &&
    (!script.type || script.type === "module" || script.type === "text/javascript");

function commitPageLoad(shared: number[]) {
    const scripts = Array.from(document.scripts).filter(executable);
    // Match Astro's own ordered external-module barrier for inline modules.
    // The module is already cached; the barrier still participates in script ordering.
    if (scripts.some((script) => script.type === "module" && !script.hasAttribute("src"))) {
        // Insert inert markup, just as Astro inserts its own wait script, so only
        // Astro's runScripts creates the executing node after the swap.
        const placeholder = document.createElement("template");
        placeholder.innerHTML = '<script type="module"></script>';
        const inert = placeholder.content.firstElementChild as HTMLScriptElement;
        inert.src = import.meta.url;
        document.body.append(inert);
        scripts.push(inert);
    }
    const ids: number[] = [...shared];
    for (const script of scripts) {
        if (!script.hasAttribute("src")) continue;
        const id = ++scriptId;
        script.dataset.staluxPendingScript = String(id);
        ids.push(id);
    }
    pageLoad.commit(ids);
}
const settleScript = (event: Event) => {
    const script = event.target;
    if (script instanceof HTMLScriptElement && script.dataset.staluxPendingScript) {
        pageLoad.settle(Number(script.dataset.staluxPendingScript));
        delete script.dataset.staluxPendingScript;
    }
};
document.addEventListener("load", settleScript, true);
document.addEventListener("error", settleScript, true);
// The framework's event has no visit identifier. Gate consumers by a real DOM
// commit, not each raw signal. A late script cannot mount the same page twice.
document.addEventListener(
    "astro:page-load",
    (event) => {
        if (!pageLoad.accept()) {
            event.stopImmediatePropagation();
            // Astro appends its announcer synchronously after dispatch.
            const existing = new Set(document.querySelectorAll(".astro-route-announcer"));
            queueMicrotask(() => {
                for (const node of document.querySelectorAll(".astro-route-announcer"))
                    if (!existing.has(node)) node.remove();
            });
        }
    },
    { capture: true },
);
const focus = new Map<number, string>();
let index = history.state?.index ?? 0;
let gesture = false;
let anchorScrollTimer: ReturnType<typeof setTimeout> | undefined;
function clearAnchorScroll() {
    clearTimeout(anchorScrollTimer);
    document.documentElement.removeAttribute("data-stalux-anchor-scroll");
}
let cancelLast: (() => void) | undefined;
const background = installRouteBackground();
installBackToTop();
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
window.addEventListener(
    "popstate",
    (event) => {
        gesture = event.hasUAVisualTransition === true;
    },
    { capture: true },
);

function wordTarget(smooth = true): boolean {
    const hash = location.hash;
    const word = hash.startsWith("#word-") ? document.getElementById(hash.slice(1)) : null;
    document.querySelector("[data-stalux-word-target]")?.removeAttribute("data-stalux-word-target");
    if (!word?.matches('[data-stalux-module="word"]')) return false;
    if (!word.matches(":target")) word.setAttribute("data-stalux-word-target", "");
    word.scrollIntoView({ block: "center", behavior: smooth && !reduced() ? "smooth" : "instant" });
    return true;
}
window.addEventListener("hashchange", () => wordTarget());
document.addEventListener(
    "click",
    (event) => {
        if (
            event.defaultPrevented ||
            event.button !== 0 ||
            event.metaKey ||
            event.ctrlKey ||
            event.shiftKey ||
            event.altKey
        )
            return;
        const a = event.target instanceof Element ? event.target.closest("a") : null;
        if (
            !(a instanceof HTMLAnchorElement && a.href) ||
            a.hasAttribute("download") ||
            a.hasAttribute("data-astro-reload")
        )
            return;
        const url = new URL(a.href);
        if (url.origin !== location.origin) return;
        const target =
            a.getAttribute("target") ??
            document.querySelector("base[target]")?.getAttribute("target");
        if (
            !routeTarget(url) ||
            a.closest("[data-astro-reload],[rel~=external]") ||
            (target && target !== "_self")
        ) {
            a.setAttribute("data-astro-reload", "");
            return;
        }
        if (url.href === location.href && !url.hash) event.preventDefault();
        if (url.pathname === location.pathname && url.search === location.search && url.hash) {
            clearAnchorScroll();
            document.documentElement.setAttribute("data-stalux-anchor-scroll", "");
            anchorScrollTimer = setTimeout(clearAnchorScroll, 1000);
        }
    },
    true,
);

// Supply counterparts for SDK-owned styles only. Astro will remove obsolete
// page styles normally and leave these live nodes (and their CSSOM) intact.
const headAssets = "style,link[rel=stylesheet],script[src]";
const authored = new WeakSet(document.head.querySelectorAll(headAssets));
for (const script of document.head.querySelectorAll<HTMLScriptElement>("script[src]"))
    if (!script.hasAttribute("data-stalux-runtime-asset")) script.dataset.staluxAuthoredScript = "";
let assetId = 0;
function keepRuntimeAssets(doc: Document) {
    for (const node of doc.head.querySelectorAll(headAssets)) {
        authored.add(node);
        if (node instanceof HTMLScriptElement) node.dataset.staluxAuthoredScript = "";
    }
    for (const node of document.head.querySelectorAll<HTMLElement>(headAssets)) {
        if (
            (authored.has(node) || node.hasAttribute("data-stalux-authored-script")) &&
            !node.hasAttribute("data-stalux-runtime-asset")
        )
            continue;
        if (node instanceof HTMLScriptElement) node.dataset.astroExec = "";
        const placeholder = doc.createElement("meta");
        node.dataset.astroTransitionPersist ??= "stalux-runtime-" + ++assetId;
        placeholder.dataset.astroTransitionPersist = node.dataset.astroTransitionPersist;
        doc.head.append(placeholder);
    }
}

// Astro remembers a src before its execution completes. If the next page
// references that same non-rerun script, keep the actual in-flight node and
// carry its identity forward instead of accepting the new page early.
function keepSharedPendingScripts(doc: Document, to: URL): number[] {
    const wanted = new Set(
        Array.from(
            doc.querySelectorAll<HTMLScriptElement>("script[src]:not([data-astro-rerun])"),
        ).map((script) => new URL(script.getAttribute("src") ?? "", to).href),
    );
    const shared: number[] = [];
    for (const script of document.querySelectorAll<HTMLScriptElement>(
        "script[data-stalux-pending-script]",
    )) {
        if (!wanted.has(script.src) || script.hasAttribute("data-astro-rerun")) continue;
        const id = Number(script.dataset.staluxPendingScript);
        script.dataset.astroTransitionPersist ??= "stalux-shared-script-" + id;
        script.dataset.astroExec = "";
        script.dataset.staluxAuthoredScript = "";
        // The element has already started loading; moving it retains the same
        // element and its native load/error listeners.
        if (script.parentElement !== document.head) document.head.append(script);
        const placeholder = doc.createElement("meta");
        placeholder.dataset.astroTransitionPersist = script.dataset.astroTransitionPersist;
        doc.head.append(placeholder);
        shared.push(id);
    }
    return shared;
}

// Astro handles fetch, CSS preload, history and script execution. Replace just
// the changing column when both documents expose the same route fragment.
function normalizeIncomingScripts(doc: Document) {
    for (const script of doc.scripts) {
        const type = script.type.trim().toLowerCase();
        if (script.noModule || script.hasAttribute("data-swup-ignore-script")) {
            script.dataset.astroExec = "";
        } else if (
            ["application/javascript", "text/ecmascript", "application/ecmascript"].includes(type)
        ) {
            script.type = "text/javascript";
        }
        if (script.hasAttribute("data-swup-reload-script")) script.dataset.astroRerun = "";
    }
}

function swapPage(event: TransitionBeforeSwapEvent) {
    const doc = event.newDocument;
    const selector = routeFragment(event.from, event.to);
    const old = selector && document.querySelector(selector);
    const next = selector && doc.querySelector(selector);
    const swap = event.swap;
    event.swap = () => {
        if (event.signal.aborted) return;
        normalizeIncomingScripts(doc);
        const shared = keepSharedPendingScripts(doc, event.to);
        keepRuntimeAssets(doc);
        const slots = snapshotShellSlots(doc);
        markRetainedShells();
        if (old && next) {
            const restore = swapFunctions.saveFocus();
            swapFunctions.deselectScripts(doc);
            swapFunctions.swapRootAttributes(doc);
            swapFunctions.swapHeadElements(doc);
            document.body.className = doc.body.className;
            const main = document.querySelector("main");
            if (main) main.dataset.staluxRoute = document.documentElement.dataset.staluxRoute ?? "";
            swapFunctions.swapBodyElement(next, old);
            // Some page scripts are siblings of the article instead of its children.
            for (const script of doc.body.querySelectorAll<HTMLScriptElement>(
                "script:not([data-astro-exec])",
            )) {
                if (script.type === "module" || !script.type || script.type === "text/javascript")
                    document.body.append(script);
            }
            for (const node of document.querySelectorAll(".astro-route-announcer")) node.remove();
            restore();
        } else swap();
        hydrateShells(slots);
        commitPageLoad(shared);
    };
}

document.addEventListener("astro:before-preparation", (raw) => {
    const event = raw as TransitionBeforePreparationEvent;
    cancelLast?.();
    clearAnchorScroll();
    cancelPageScroll();
    owner.begin(event);
    const { signal, from, to, navigationType, sourceElement } = event;
    const browserMotion = navigationType === "traverse" && gesture;
    gesture = false;
    const preset = getRouteMotionPreset({
        from,
        to,
        navigationType,
        browserMotion,
        hidden: document.hidden,
        reducedMotion: reduced(),
        intent:
            sourceElement?.closest("[data-stalux-motion]")?.getAttribute("data-stalux-motion") ??
            undefined,
    });
    const link = sourceElement ?? document.activeElement;
    focus.delete(index);
    if (link instanceof HTMLAnchorElement) focus.set(index, link.href);
    if (focus.size > 64) focus.delete(focus.keys().next().value as number);
    const html = document.documentElement;
    const listeners = new AbortController();
    let motion: RouteMotion | undefined;
    let release: (() => void) | undefined;
    let transit: ViewTransition | undefined;
    let departing: HTMLElement | null = null;
    const progress = setTimeout(() => {
        if (owner.owns(event)) html.dataset.staluxLoading = "";
    }, 80);
    const stopProgress = () => {
        clearTimeout(progress);
        delete html.dataset.staluxLoading;
        html.removeAttribute("aria-busy");
    };
    const cleanup = () => {
        if (!owner.finish(event)) return;
        listeners.abort();
        stopProgress();
        delete html.dataset.staluxVtPreset;
        html.style.removeProperty("--route-exit");
        html.style.removeProperty("--route-offset");
        departing?.style.removeProperty("view-transition-name");
        release?.();
        cancelLast = undefined;
    };
    const cancel = () => {
        if (!(owner.owns(event) || signal.aborted)) return;
        motion?.cancel();
        transit?.skipTransition();
        cleanup();
    };
    cancelLast = cancel;
    signal.addEventListener("abort", cancel, { once: true, signal: listeners.signal });
    html.setAttribute("aria-busy", "true");
    const load = event.loader;
    event.loader = async () => {
        try {
            await load();
            if (!owner.owns(event) || event.defaultPrevented) {
                cleanup();
                return;
            }
            await prepareNavigationFont(event.newDocument, signal);
            if (!owner.owns(event)) return;
            if (
                typeof document.startViewTransition === "function" &&
                getStageExit(preset)?.distance
            ) {
                const stage = getRouteStage();
                departing = stage && !isOversizedStage(stage) ? stage : getRouteRegion();
                if (departing) departing.style.viewTransitionName = "stalux-out";
            }
            if (!document.startViewTransition && preset !== "none" && preset !== "restore") {
                const out = animateRouteOut(preset, signal);
                const glide = to.hash ? undefined : glideToTop();
                signal.addEventListener("abort", () => glide?.cancel(), {
                    once: true,
                    signal: listeners.signal,
                });
                await glide?.promise;
                release = await out;
                if (!owner.owns(event)) release();
            }
        } catch (error) {
            cleanup();
            throw error;
        }
    };
    queueMicrotask(() => {
        if (event.defaultPrevented) cleanup();
    });
    document.addEventListener(
        "astro:before-swap",
        (rawSwap) => {
            const swap = rawSwap as TransitionBeforeSwapEvent;
            if (swap.signal !== signal || !owner.owns(event)) return;
            transit = swap.viewTransition;
            motion = prepareRouteMotion(swap);
            swapPage(swap);
            if (preset === "none" || preset === "restore") transit.skipTransition();
            document.addEventListener(
                "astro:after-swap",
                () => {
                    if (!(owner.owns(event) && motion)) return;
                    stopProgress();
                    index = history.state?.index ?? 0;
                    const saved = navigationType === "traverse" ? focus.get(index) : undefined;
                    if (saved) {
                        const anchor = Array.from(document.links).find((a) => a.href === saved);
                        anchor?.focus({ preventScroll: true });
                    } else if (!to.hash)
                        document.querySelector("main")?.focus({ preventScroll: true });
                    // Preserve the original cross-page scroll contract: traversals land at
                    // the top, except for a valid vocabulary target. Astro restores its
                    // history offset before dispatching after-swap.
                    if (navigationType === "traverse") {
                        if (!wordTarget(false))
                            window.scrollTo({ top: 0, left: 0, behavior: "instant" });
                    } else if (to.hash) wordTarget();
                    if (from.pathname !== swap.to.pathname) background?.();
                    html.dataset.staluxVtPreset = preset;
                    const exit = getStageExit(preset);
                    if (exit)
                        html.style.setProperty(
                            "--route-offset",
                            offsetTransform(
                                matchMedia("(max-width: 768px)").matches
                                    ? Math.round(exit.distance * 0.6)
                                    : exit.distance,
                                exit.axis,
                            ),
                        );
                    if (exit)
                        html.style.setProperty(
                            "--route-exit",
                            Math.round(
                                exit.duration *
                                    (matchMedia("(max-width: 768px)").matches ? 0.75 : 1),
                            ) + "ms",
                        );
                    motion.start(document.querySelector("[data-stalux-motion-focus]"), {
                        content: true,
                        preset,
                        browserMotion,
                        releaseOutgoing: release,
                    });
                    release = undefined;
                    void motion.finished.then(cleanup);
                },
                { once: true, signal: listeners.signal },
            );
        },
        { signal: listeners.signal },
    );
});
