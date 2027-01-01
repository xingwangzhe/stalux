import { ok, strictEqual } from "node:assert/strict";
import { getArchiveDescriptionPosition } from "../../src/scripts/archive-descriptions.ts";
import { archivesStyles } from "../../src/styles/rules/archives.ts";
import { reviewed, solve } from "./solver.ts";

// The SMT model covers the JS fallback. Native CSS anchor placement is checked
// in the production preview; the fallback position calculation remains unchanged.
await reviewed(
    "scripts/archive-descriptions.ts",
    "3c864b1a89213a11dbae8e68c9d2f5a3ce1c90b2606145bfbdb5c2a8e596d702",
);
const spec = archivesStyles.find(
    ([selector, , , media]) => selector === ".stalux-archive-description" && !media,
);
ok(spec);
ok(spec[1].split(" ").includes("box-border"));
ok(spec[1].split(" ").includes("p-4"));
let model = await Bun.file(new URL("./layout.smt2", import.meta.url)).text();
for (const [property, axis, token] of [
    ["width", "vw", "WIDTH"],
    ["max-height", "vh", "HEIGHT"],
] as const) {
    const match: RegExpMatchArray | null = String(spec[2][property]).match(
        /^min\((\d+)px, calc\(100(vw|vh) - (\d+)px\)\)$/u,
    );
    ok(match && match[1] && match[3]);
    strictEqual(match[2], axis);
    model = model.replace(token + "_CAP", match[1]).replace(token + "_GAP", match[3]);
}
strictEqual((await solve(model)).join("\n"), "unsat");
const mutant = model.replace("(- vw w 16)", "(- vw w 0)");
const witness = (await solve(mutant + "\n(get-value (vw l r w x))")).join("\n");
strictEqual(witness.split("\n")[0], "sat");
console.log("Archive tooltip margins and separation proved. Missing margin:", witness);

// Keep the original counterexample in both the solver and the real implementation.
const old = model.replace(
    "(low preferred (- vh visible 16))",
    "(ite side (low preferred (- vh h 16)) preferred)",
);
strictEqual((await solve(old))[0], "sat");
const anchor = { left: 17, right: 17, top: 345, bottom: 345 };
const position = getArchiveDescriptionPosition(anchor, 320, 0.5, 352.5, 352.5);
ok(position.top + 0.5 <= 352.5 - 16 && position.top + 0.5 + 8 <= anchor.top);
