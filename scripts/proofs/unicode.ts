import { deepStrictEqual } from "node:assert/strict";
import { $ } from "bun";
import { reviewed, solve, solver } from "./solver.ts";

// Fail closed on source drift. This is a reviewed translation, not a TS verifier.
await reviewed(
    "internal/unicode-range.ts",
    "d54f9857775ef1468a7d0ce52aa15df209b7ac3a594640ad5820e21223896d27",
);
const model = await Bun.file(new URL("./unicode.smt2", import.meta.url)).text();

await $`${solver} --version`;
const checks = await solve(model);
deepStrictEqual(checks, ["unsat", "unsat", "unsat"]);
console.log("Initialization, final flush, induction step:", checks);

// Restrict the mutant to a reachable singleton prefix and a missing point.
const mutant = model
    .replace("(distinct p (+ e 1))", "false")
    .replace("(assert (< e p))", "(assert (and (= s e) (= n 1) (not done) (< e x p)))");
const [base, final, step, ...witness] = await solve(`${mutant}\n(get-value (s p x))`);
deepStrictEqual([base, final, step], ["unsat", "unsat", "sat"]);
console.log("Never-flush mutant bridges gap (s, p) at x:", witness.join(" "));

await reviewed(
    "internal/font-glyphs.ts",
    "c002100d052182e42b7471bc56c705e53b9bb764306294d794d931833f97318a",
);
const policy = await Bun.file(new URL("./glyph-policy.smt2", import.meta.url)).text();
deepStrictEqual(await solve(policy), ["unsat", "unsat"]);
const [initial, transition, ...example] = await solve(
    policy.replace("(distinct state 2)", "true") + "\n(get-value (state event step expected))",
);
deepStrictEqual([initial, transition], ["unsat", "sat"]);
console.log("Glyph priority proved. Mutant overwriting article with later:", example.join(" "));
