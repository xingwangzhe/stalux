import assert from "node:assert/strict";
import { isBuiltin } from "node:module";
import { parse } from "@astrojs/compiler";
import { walk } from "@astrojs/compiler/utils";

// The published TS and Astro modules execute in the consumer. A path through
// another package cannot satisfy a bare import with an isolated linker.
const root = Bun.argv[2] ?? ".";
const manifest = await Bun.file(root + "/package.json").json();
const declared = new Set(
    Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies }),
);
const peers = new Set(Object.keys(manifest.peerDependencies ?? {}));
const edges = new Map<string, Set<string>>();
const scanner = new Bun.Transpiler({ loader: "ts" });
function scan(file: string, source: string) {
    for (const { path } of scanner.scanImports(source)) {
        if (
            path.startsWith(".") ||
            path.startsWith("/") ||
            isBuiltin(path) ||
            /^(?:astro:|virtual:|@(?:components|assets|layouts|scripts|styles|utils|i18n|plugins|schemas|internal|stalux)\/)/u.test(
                path,
            )
        )
            continue;
        const name = path
            .split("/")
            .slice(0, path.startsWith("@") ? 2 : 1)
            .join("/");
        if (name === manifest.name) continue;
        const uses = edges.get(name) ?? new Set<string>();
        uses.add(file);
        edges.set(name, uses);
    }
}
const files = new Set<string>();
for (const pattern of manifest.files as string[]) {
    if (!(pattern.startsWith("src/") && /\.(?:ts|astro)$/u.test(pattern))) continue;
    for (const file of new Bun.Glob(pattern).scanSync({ cwd: root })) files.add(file);
}
for (const file of files) {
    const source = await Bun.file(root + "/" + file).text();
    if (file.endsWith(".ts")) scan(file, source);
    else {
        const { ast } = await parse(source);
        walk(ast, (node) => {
            if (node.type === "frontmatter") scan(file, node.value);
            if (
                node.type === "element" &&
                node.name === "script" &&
                !node.attributes.some((a) => a.name === "is:inline" || a.name === "define:vars")
            ) {
                for (const child of node.children)
                    if (child.type === "text") scan(file, child.value);
            }
        });
    }
}
assert(files.size > 0);
for (const [name, uses] of edges) {
    assert(
        declared.has(name) || peers.has(name),
        `Undeclared runtime import ${name}: ${[...uses].join(", ")}`,
    );
}
for (const name of declared) assert(edges.has(name), `No published import for ${name}`);
console.log(
    "Published modules, runtime dependencies, peer imports:",
    files.size,
    declared.size,
    [...peers].filter((p) => edges.has(p)),
);
