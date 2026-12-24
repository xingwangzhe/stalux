import { getRouteKind, isRealPublicFile } from "../utils/public-routes";

export function routeTarget(url: URL): boolean {
    return (
        getRouteKind(url.pathname) !== "other" &&
        (!isRealPublicFile(url.pathname) || getRouteKind(url.pathname) === "not-found")
    );
}

export function routeFragment(from: URL, to: URL) {
    const a = getRouteKind(from.pathname),
        b = getRouteKind(to.pathname);
    if (a === "article" && b === "article") return '[data-stalux-route-fragment="article"]';
    if (a.endsWith("-detail") && b.endsWith("-detail"))
        return '[data-stalux-route-fragment="taxonomy"]';
    return undefined;
}

/** A callback can only release the visit that installed it. */
export function visitOwner<T extends { signal: AbortSignal }>() {
    let current: T | undefined;
    return {
        begin(next: T) {
            current = next;
        },
        owns(candidate: T) {
            return current === candidate && !candidate.signal.aborted;
        },
        finish(candidate: T) {
            if (current !== candidate) return false;
            current = undefined;
            return true;
        },
    };
}

/** Astro page-load can arrive twice when a prior document's scripts settle late. */
export function pageLoadGate() {
    let seen = false;
    let pending = new Set<number>();
    return {
        commit(scriptIds: number[] = []) {
            seen = false;
            pending = new Set(scriptIds);
        },
        settle(scriptId: number) {
            pending.delete(scriptId);
        },
        accept() {
            if (seen || pending.size) return false;
            seen = true;
            return true;
        },
    };
}
