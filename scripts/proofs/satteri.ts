import assert from "node:assert/strict";
import { createSatteriMarkdownProcessor } from "@astrojs/markdown-satteri";
import { markdownToHtml } from "satteri";
import { prepareSatteriProcessor } from "../../src/internal/satteri-config.ts";
import { temml } from "../../src/plugins/satteri-temml.ts";

// Exhaust the feature switches and ordered pairs of these inline constructs.
const fragments = ["中文", "~~gone~~", "$x^2$", "`$x^2$`", "a & b", "**bold**"];
let cases = 0;
for (const math of [false, true]) {
    for (const gfm of [false, true]) {
        const options = prepareSatteriProcessor({
            name: "satteri",
            options: { features: { math, gfm }, mdastPlugins: [temml()] },
        });
        assert(options);
        const processor = await createSatteriMarkdownProcessor({
            features: options.features,
            mdastPlugins: [temml()],
        });
        for (const left of fragments) {
            for (const right of fragments) {
                const source = left + " " + right;
                const html: string = (await markdownToHtml(source, options)).html;
                assert.equal(
                    (await processor.render(source)).code,
                    html,
                    JSON.stringify({ math, gfm, source }),
                );
                const pair = [left, right];
                assert.equal(html.includes("<math"), math && pair.includes("$x^2$"), source);
                assert.equal(html.includes("<del>"), gfm && pair.includes("~~gone~~"), source);
                cases++;
            }
        }
    }
}
console.log("Satteri rendering cases verified:", cases);
