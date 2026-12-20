import { strictEqual } from "node:assert/strict";
import { $ } from "bun";

const binary = Bun.which("z3");
if (!binary) throw new Error("Install Z3 CLI on PATH. See docs/unicode-proof.md.");
export const solver = binary;

export async function solve(input: string) {
    const output = await $`${solver} -in -T:10 < ${Buffer.from(input)}`.quiet();
    return output.text().trim().split(/\r?\n/u);
}

export async function reviewed(path: string, digest: string) {
    const source = await Bun.file(new URL("../../src/" + path, import.meta.url)).text();
    strictEqual(
        Bun.SHA256.hash(source.replaceAll("\r\n", "\n"), "hex"),
        digest,
        `Review the proof against ${path} before updating its digest`,
    );
}
