import { deepStrictEqual, doesNotMatch, match, strictEqual } from "node:assert/strict";
import { reviewed, solve } from "./solver.ts";

const modulePath = "../../src/scripts/route-visit.ts";
const {
    visitOwner,
    pageLoadGate,
    routeTarget,
    routeFragment,
}: {
    routeTarget: (url: URL) => boolean;
    routeFragment: (from: URL, to: URL) => string | undefined;
    pageLoadGate: () => {
        commit(ids?: number[]): void;
        settle(id: number): void;
        accept(): boolean;
    };
    visitOwner: () => {
        begin(v: AbortController): void;
        finish(v: AbortController): boolean;
        owns(v: AbortController): boolean;
    };
} = await import(modulePath);

// The route policy is byte-identical to 1.85.4. The motion table and WAAPI
// implementation retain their values, with the native persist selector.
await reviewed(
    "utils/route-motion-policy.ts",
    "f19caa8fc764920dfd6d888136ade78c876e6eff8165f903af844c21b2eccebf",
);
await reviewed(
    "scripts/route-motion.ts",
    "71cff965d1f7e42cdac57db4863987dab82b373e4a0b013014460e5b9c892f0c",
);
await reviewed(
    "scripts/route-visit.ts",
    "de2dd90251a44439f4fbb1957939d446b5176fbcb23bcd5a768493fc99491515",
);

// Check actual JS against an independent history of starts and completions.
// Visit identities never repeat. Abort may precede or follow completion.
let traces = 0;
function trace(events: number[], starts: number) {
    const owner = visitOwner();
    const visits: AbortController[] = [];
    const completed = new Set<number>();
    for (const id of events) {
        if (id === 0) {
            const visit = new AbortController();
            visits.push(visit);
            owner.begin(visit);
        } else if (id < 0) visits[-id - 1]?.abort();
        else {
            const visit = visits[id - 1];
            if (!visit) throw Error("unknown visit");
            strictEqual(owner.finish(visit), id === visits.length && !completed.has(id));
            completed.add(id);
        }
        for (const [i, visit] of visits.entries())
            strictEqual(
                owner.owns(visit),
                i + 1 === visits.length && !completed.has(i + 1) && !visit.signal.aborted,
            );
    }
    traces++;
    if (events.length === 6) return;
    for (let i = -starts; i <= starts; i++) trace([...events, i], starts + Number(i === 0));
}
trace([], 0);
// One arbitrary callback step, 0 denotes idle. Dropping the identity guard
// must admit a counterexample to the same non-interference property.
deepStrictEqual(
    await solve(`
(declare-const owner Int)
(declare-const callback Int)
(assert (> owner 0))
(assert (> callback 0))
(assert (distinct owner callback))
(define-fun finish () Int (ite (= owner callback) 0 owner))
(push)
(assert (distinct finish owner))
(check-sat)
(pop)
(assert (distinct 0 owner))
(check-sat)
`),
    ["unsat", "sat"],
);
console.log(`Navigation: ${traces} traces, stale completion UNSAT, unguarded mutation SAT`);

// Each actual DOM commit opens at most one publication of the page-load event.
let loadTraces = 0;
for (let bits = 0; bits < 256; bits++) {
    const gate = pageLoadGate();
    let commits = 1,
        accepted = 0;
    for (let i = 0; i < 8; i++) {
        if (bits & (1 << i)) {
            gate.commit();
            commits++;
        } else if (gate.accept()) accepted++;
        strictEqual(accepted <= commits, true);
    }
    loadTraces++;
}
console.log(`Page-load: ${loadTraces} event traces; at most one acceptance per DOM commit`);

// Distinct script IDs prevent completion from an old DOM from releasing a new DOM's gate.
for (let old = 1; old < 5; old++) {
    for (let next = 5; next < 9; next++) {
        const gate = pageLoadGate();
        gate.commit([old]);
        gate.commit([next]);
        gate.settle(old);
        strictEqual(gate.accept(), false);
        gate.settle(next);
        strictEqual(gate.accept(), true);
        strictEqual(gate.accept(), false);
    }
}
console.log("Page-load: stale script completion cannot open a pending current commit");

// Symbolic one-step invariant for arbitrary script identities and counters.
// Model a pending set extensionally at an arbitrary key, not by a fixed-size list.
// Initial commit resets seen; a settle removes only its matching key.
// The transition cannot admit a load while any key remains or after delivery.
deepStrictEqual(
    await solve(`
(declare-const pending (Array Int Bool))
(declare-const key Int)
(declare-const callback Int)
(declare-const seen Bool)
(define-fun nextPending () (Array Int Bool) (store pending callback false))
(define-fun hasPending () Bool (exists ((i Int)) (select nextPending i)))
(define-fun accept () Bool (and (not seen) (not hasPending)))
(push)
(assert (distinct key callback))
(assert (distinct (select nextPending key) (select pending key)))
(check-sat)
(pop)
(push)
(assert (select nextPending key))
(assert accept)
(check-sat)
(pop)
(push)
(assert seen)
(assert accept)
(check-sat)
(pop)
; Counterexample if the pending-script condition is omitted.
(push)
(assert (not seen))
(assert (select nextPending key))
(check-sat)
(pop)
`),
    ["unsat", "unsat", "unsat", "sat"],
);
console.log(
    "Page-load symbolic invariants: nonmatching settlement, pending exclusion, once-only delivery UNSAT; missing guard SAT",
);

// Executable contracts replace the pure routing test file; browser-dependent
// lifecycle checks remain separate. Cross-product of concrete route classes.
const url = (path: string) => new URL(path, "https://example.org");
const classes = [
    ["/", "home"],
    ["/posts/a/", "article"],
    ["/posts/b/", "article"],
    ["/archives/", "archive"],
    ["/tags/", "index"],
    ["/categories/", "index"],
    ["/tags/node.js/", "detail"],
    ["/categories/b/", "detail"],
    ["/about/", "other-route"],
    ["/links/", "other-route"],
    ["/words/", "other-route"],
    ["/404", "other-route"],
] as const;
for (const [from, kind] of classes) {
    strictEqual(routeTarget(url(from)), true);
    for (const [to, target] of classes) {
        const expected =
            kind === "article" && target === "article"
                ? '[data-stalux-route-fragment="article"]'
                : kind === "detail" && target === "detail"
                  ? '[data-stalux-route-fragment="taxonomy"]'
                  : undefined;
        strictEqual(routeFragment(url(from), url(to)), expected);
    }
}
for (const path of ["/posts/a.md", "/api/posts.json", "/files/x.pdf", "/unknown"])
    strictEqual(routeTarget(url(path)), false);
const head = await Bun.file(
    new URL("../../src/components/stalux/layout/head.astro", import.meta.url),
).text();
strictEqual(head.match(/<ClientRouter\b/gu)?.length, 1);
match(head, /fallback="swap"/u);
const lock = await Bun.file(new URL("../../bun.lock", import.meta.url)).text();
doesNotMatch(lock, /"(?:@swup\/|swup")/u);
// A pending script intentionally reused by the next page is not stale.
const sharedGate = pageLoadGate();
sharedGate.commit([1]);
sharedGate.commit([1, 2]);
sharedGate.settle(2);
strictEqual(sharedGate.accept(), false);
sharedGate.settle(1);
strictEqual(sharedGate.accept(), true);
strictEqual(sharedGate.accept(), false);
console.log(
    `Routing contracts: ${classes.length ** 2} route pairs; single ClientRouter and no Swup dependencies; shared pending script invariant`,
);
