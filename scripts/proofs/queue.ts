import { deepStrictEqual } from "node:assert/strict";
import { reviewed, solve } from "./solver.ts";

// Reviewed translation only. Assumes a stable dense array and native Promise
// semantics. The rank bounds steps if tasks settle and callbacks make progress.
await reviewed(
    "internal/bounded-tasks.ts",
    "b9138e3417b066f90b32f63c5628ef10490adf3b6a1b77cd8157354f2746e8cf",
);
const model = await Bun.file(new URL("./queue.smt2", import.meta.url)).text();

deepStrictEqual(await solve(model), ["unsat", "unsat", "unsat"]);
console.log("Queue initialization, allSettled postcondition and induction step proved.");

// Reachable prefix: worker 1 throws synchronously before worker 2 starts.
const mutant = model
    .replace("(not failed) (< cursor n)", "true (< cursor n)")
    .replace(
        "(assert enabled)",
        "(assert (and enabled failed (= cursor 1) (= idle 1) (= busy 0) claim))",
    );
const [base, terminal, step, ...witness] = await solve(
    `${mutant}\n(get-value (n limit cursor failed next))`,
);
deepStrictEqual([base, terminal, step], ["unsat", "unsat", "sat"]);
console.log("Mutant dispatch after observed failure:", witness.join(" "));

// Over-allocate workers for n > limit. The initial state is still valid,
// but a claim from a saturated queue can now exceed the configured bound.
const extra = model
    .replace("(ite (< n limit) n limit)", "(ite (< n limit) n (+ limit 1))")
    .replace("(assert enabled)", "(assert (and enabled claim (= busy limit) (= cursor busy)))");
const [init, end, dispatch, ...overflow] = await solve(`${extra}\n(get-value (n limit busy nb))`);
deepStrictEqual([init, end, dispatch], ["unsat", "unsat", "sat"]);
console.log("Mutant extra worker exceeds concurrency:", overflow.join(" "));
