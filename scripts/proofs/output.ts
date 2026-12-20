import assert from "node:assert/strict";
import { resolve } from "node:path";

// Finite check for two identical consumer configurations, not arbitrary sites.
async function inspect(root: string) {
    const cwd = resolve(root);
    const fonts = new Map<string, string>();
    const canonicalPages = new Set<string>();
    const indexes = new Set<string>();
    let pages = 0;
    for (const path of new Bun.Glob("**/*.{html,woff2}").scanSync({ cwd })) {
        const file = Bun.file(resolve(cwd, path));
        if (path.endsWith(".woff2")) {
            fonts.set(path, Bun.SHA256.hash(await file.bytes(), "hex"));
            continue;
        }
        const html = await file.text();
        const canonicals: string[] = [];
        const og: string[] = [];
        let blocked = false;
        // biome-ignore lint/correctness/noUndeclaredVariables: Bun global declared in bun-types.
        new HTMLRewriter()
            .on('head link[rel="canonical"]', {
                element(e) {
                    canonicals.push(e.getAttribute("href") ?? "");
                },
            })
            .on('head meta[property="og:url"]', {
                element(e) {
                    og.push(e.getAttribute("content") ?? "");
                },
            })
            .on('head meta[name="robots"]', {
                element(e) {
                    blocked ||= /\b(?:noindex|none)\b/iu.test(e.getAttribute("content") ?? "");
                },
            })
            .transform(html);
        const faces = html.match(/@font-face\{[^{}]*\}/giu) ?? [];
        if (!(faces.length || canonicals.length || og.length)) continue; // public verification files
        pages++;
        assert.equal(canonicals.length, 1, path);
        assert.deepEqual(og, canonicals, path);
        const url = new URL(canonicals[0] as string);
        assert(!canonicalPages.has(url.href), path);
        canonicalPages.add(url.href);
        if (/^\/(?:tags|categories|404)(?:\/|$)/u.test(url.pathname)) assert(blocked, path);
        if (!blocked) indexes.add(url.href);
        fonts.set(path, Bun.SHA256.hash(JSON.stringify(faces), "hex"));
    }
    assert(pages > 0, "no rendered pages");
    let maps = 0;
    const listed = new Set<string>();
    for (const path of new Bun.Glob("sitemap-[0-9]*.xml").scanSync({ cwd })) {
        maps++;
        const xml = await Bun.file(resolve(cwd, path)).text();
        for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/gu)) {
            const href = new URL((loc as string).replaceAll("&amp;", "&")).href;
            assert(indexes.has(href), `Non-indexable or non-canonical sitemap URL: ${href}`);
            assert(!listed.has(href), `Duplicate sitemap URL: ${href}`);
            listed.add(href);
        }
    }
    assert(maps > 0, "no sitemap shards");
    assert.deepEqual(listed, indexes, "Sitemap and indexable canonical URLs differ");
    console.log({ pages, maps, indexable: indexes.size, fonts: fonts.size - pages });
    return { fonts, canonicalPages, indexes };
}
const [baseline, candidate] = Bun.argv.slice(2);
assert(baseline && candidate, "Pass baseline and candidate dist directories");
const a = await inspect(baseline);
const b = await inspect(candidate);
assert.deepEqual(a.canonicalPages, b.canonicalPages);
assert.deepEqual(a.indexes, b.indexes);
assert.equal(a.fonts.size, b.fonts.size);
for (const [path, hash] of a.fonts) assert.equal(b.fonts.get(path), hash, path);
