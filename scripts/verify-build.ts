import path from "node:path";
import { generate, parse as parseCss, walk as walkCss } from "css-tree";
import { type DefaultTreeAdapterMap, parse, parseFragment } from "parse5";
import packageJson from "../package.json" with { type: "json" };
import { styleArtifactProblems } from "../src/internal/style-artifacts.ts";
import { styleNames } from "../src/internal/style-names.generated.ts";
import { parseDateInZone } from "../src/utils/dayjs.ts";
import { getRouteKind, isRealPublicFile } from "../src/utils/public-routes.ts";
import blogConfig from "../stalux.config.ts";
import { findMissingAssetReferences } from "./verify-build-utils.ts";

const configModule = "../astro.config.ts";
const { default: config } = (await import(configModule)) as {
    default: { trailingSlash?: string };
};
const trailingSlash = config.trailingSlash === "always";
const root = process.cwd();
const dist = path.join(root, "dist");

function assert(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(`[verify-build] ${message}`);
}

function read(relativePath: string): Promise<string> {
    return Bun.file(path.join(dist, relativePath)).text();
}

function walk(directory: string): string[] {
    return [...new Bun.Glob("**/*").scanSync({ cwd: directory, onlyFiles: true })].map((name) =>
        path.join(directory, name),
    );
}

function verifyJsonLd(html: string, route: string): void {
    const blocks = [
        ...html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gu),
    ];
    assert(blocks.length > 0, `${route} has no JSON-LD`);
    for (const block of blocks) {
        const json = block[1];
        assert(json !== undefined, `${route} has malformed JSON-LD`);
        const parsed = JSON.parse(json);
        assert(
            parsed["@context"] === "https://schema.org",
            `${route} JSON-LD has no schema context`,
        );
    }
}

// Parse the rendered Markdown fixture so a renderer upgrade cannot silently
// reintroduce a white canvas on the dark theme or drop a diagram.
const mermaidFixture = parse(await read("posts/2cb4f19c/index.html"));
type Element = DefaultTreeAdapterMap["element"];
const mermaidRoots: Element[] = [];
const attribute = (node: Element, name: string) =>
    node.attrs.find((item) => item.name.toLowerCase() === name)?.value ?? "";
function collectMermaidRoots(node: DefaultTreeAdapterMap["node"]): void {
    if (
        "tagName" in node &&
        (node.tagName === "svg" || node.tagName === "img") &&
        node.attrs.some((attr) => attr.name === "id" && attr.value.startsWith("satteri-mermaid-"))
    ) {
        mermaidRoots.push(node);
    }
    if ("childNodes" in node) for (const child of node.childNodes) collectMermaidRoots(child);
}
collectMermaidRoots(mermaidFixture);
assert(mermaidRoots.length === 5, "Markdown fixture must contain five Mermaid diagrams");
assert(
    mermaidRoots.some((node) => node.tagName === "img") &&
        mermaidRoots.some((node) => node.tagName === "svg"),
    "Markdown fixture must exercise both standalone and inline diagrams",
);
const mermaidIds = new Set<string>();
for (const node of mermaidRoots) {
    const id = attribute(node, "id");
    assert(!mermaidIds.has(id), "Mermaid SVG root IDs must be distinct");
    mermaidIds.add(id);
    let svg = node;
    if (node.tagName === "img") {
        const src = attribute(node, "src");
        const match = /^\/_astro\/mermaid-([a-f0-9]{24})\.svg$/u.exec(src);
        assert(match, "Standalone Mermaid SVG must have a hashed asset URL");
        assert(
            attribute(node, "alt") && attribute(node, "loading") === "lazy",
            "Mermaid image needs a label and lazy loading",
        );
        const asset = await read(src.slice(1));
        const hash = new Bun.CryptoHasher("sha256").update(asset).digest("hex").slice(0, 24);
        assert(hash === match[1], "Mermaid SVG contents must match the asset hash");
        const [rootSvg] = parseFragment(asset).childNodes;
        assert(
            rootSvg && "tagName" in rootSvg && rootSvg.tagName === "svg",
            "Mermaid asset must be an SVG",
        );
        assert(attribute(rootSvg, "id") === id, "Mermaid asset must match the image identifier");
        svg = rootSvg;
    }
    const bounds = attribute(svg, "viewbox").split(/\s+/u).map(Number);
    assert(
        bounds.length === 4 &&
            bounds.every(Number.isFinite) &&
            (bounds[2] ?? 0) > 0 &&
            (bounds[3] ?? 0) > 0,
        "Mermaid SVG viewBox must have finite positive dimensions",
    );
    assert(
        /background-color:\s*transparent(?:;|$)/u.test(attribute(svg, "style")),
        "Default dark Mermaid diagrams must retain a transparent canvas",
    );
}

const cssClass = (name: string) => styleNames.classes[name] ?? name;

const pages = {
    home: await read("index.html"),
    archives: await read("archives/index.html"),
    post: await read("posts/a1b2c3d4/index.html"),
    tags: await read("tags/index.html"),
    categories: await read("categories/index.html"),
    notFound: await read("404.html"),
};

// The generated document must expose one Swup container and a live shell,
// without silently reintroducing Astro's second navigation controller.
for (const [route, html] of Object.entries(pages)) {
    let mains = 0;
    let backgrounds = 0;
    function verifyRouter(node: DefaultTreeAdapterMap["node"], inMain = false): void {
        if ("tagName" in node) {
            const attr = (name: string) => node.attrs.find((item) => item.name === name)?.value;
            inMain ||= node.tagName === "main";
            if (node.tagName === "main" && attr("data-stalux-route") !== undefined) mains++;
            assert(
                !(node.tagName === "meta" && attr("name") === "astro-view-transitions-enabled"),
                `${route} must not enable Astro ClientRouter alongside Swup`,
            );
            assert(
                !node.attrs.some((item) => item.name.startsWith("data-astro-transition-")),
                `${route} must not emit native transition directives`,
            );
            // Astro's built-in prefetch is off: preloading belongs to Swup, and a
            // marker without that runtime silently does nothing.
            assert(
                attr("data-astro-prefetch") === undefined,
                `${route} must not emit Astro prefetch markers; Swup owns preloading`,
            );
            if (attr("data-stalux-background") !== undefined) {
                backgrounds++;
                assert(!inMain, `${route} background must stay outside the Swup container`);
            }
        }
        if ("childNodes" in node) for (const child of node.childNodes) verifyRouter(child, inMain);
    }
    verifyRouter(parse(html));
    assert(mains === 1 && backgrounds === 1, `${route} is missing its Swup container or shell`);
}

assert(pages.archives.includes("data-archive-month"), "archive month groups are missing");
assert(pages.archives.includes("data-archive-description="), "archive descriptions are missing");
assert(pages.archives.includes('role="tooltip"'), "archive description tooltip is missing");
assert(
    new RegExp(
        `<a[^>]*class="${cssClass("stalux-archive-post-link")}"[^>]*href=|<a[^>]*href=[^>]*class="${cssClass("stalux-archive-post-link")}"`,
        "u",
    ).test(pages.archives),
    "archives must retain static article links",
);

// A cold soft navigation must prepare EC CSS before exposing code blocks.
function verifyCodeStylePlacement(
    node: DefaultTreeAdapterMap["node"],
    inHead = false,
    inCode = false,
): void {
    if ("tagName" in node) {
        if (node.tagName === "template" || node.tagName === "noscript") return;
        inHead ||= node.tagName === "head";
        inCode ||= (node.attrs.find((a) => a.name === "class")?.value.split(/\s+/u) ?? []).includes(
            "expressive-code",
        );
        if (
            inCode &&
            node.tagName === "link" &&
            node.attrs.some((a) => a.name === "rel" && a.value === "stylesheet")
        ) {
            assert(inHead, "code stylesheet must be prepared in head before soft navigation swap");
        }
    }
    if ("childNodes" in node)
        for (const child of node.childNodes) verifyCodeStylePlacement(child, inHead, inCode);
}
verifyCodeStylePlacement(parse(pages.post));

// The source template locks code blocks to dark-plus, including on light systems.
let darkCodeBackgrounds = 0;
for (const file of [
    ...new Bun.Glob("*").scanSync({ cwd: path.join(dist, "_astro"), onlyFiles: true }),
].filter((name) => /^ec\..*\.css$/u.test(name))) {
    const codeCss = await read(`_astro/${file}`);
    const shortName = Buffer.from(Bun.SHA256.hash(codeCss, "hex"), "hex")
        .toString("base64url")
        .slice(0, 10);
    assert(
        pages.post.split("</head>")[0]?.includes(`href="/_astro/${shortName}.css"`),
        "missing hashed EC stylesheet",
    );
    walkCss(parseCss(await read(`_astro/${file}`)), (node) => {
        if (node.type === "Declaration" && node.property === "--ec-codeBg") {
            assert(generate(node.value) === "#1e1e1e", "code background must stay dark-plus");
            darkCodeBackgrounds++;
        }
        if (node.type === "Atrule" && node.name === "media" && node.prelude) {
            assert(
                !generate(node.prelude).includes("prefers-color-scheme"),
                "code styles must not switch with the system color scheme",
            );
        }
    });
}
assert(darkCodeBackgrounds > 0, "dark code theme is missing from generated CSS");

assert(/<template\b[^>]*data-stalux-search/u.test(pages.home), "search dialog shell is missing");
const initialStyleLinks = [
    ...pages.home.matchAll(/<link\b[^>]*rel="stylesheet"[^>]*href="([^"#]+)"[^>]*>/gu),
];
const initialStyles = [
    ...[...pages.home.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gu)].map(
        (match) => match[1] ?? "",
    ),
    ...(await Promise.all(
        initialStyleLinks.map((match) => read((match[1] ?? "").replace(/^\//u, ""))),
    )),
].join("\n");
assert(
    initialStyles.includes(`.${cssClass("stalux-main")}`),
    "initial render has no blocking layout stylesheet",
);
assert(initialStyleLinks.length > 0, "shared CSS must be a cacheable stylesheet asset");
assert(
    !initialStyles.includes(`.${cssClass("stalux-cloud-tag-card")}`),
    "homepage includes unused tag-cloud CSS",
);
assert(
    !initialStyles.includes(`.${cssClass("stalux-prose")}`),
    "homepage includes unused article typography CSS",
);
function containsHomeNavigationIcon(node: DefaultTreeAdapterMap["node"]): boolean {
    if (
        "tagName" in node &&
        node.tagName === "svg" &&
        node.attrs.some(
            ({ name, value }) => name === "class" && value.split(" ").includes("lucide-house"),
        ) &&
        node.parentNode?.nodeName === "a"
    ) {
        return true;
    }
    return "childNodes" in node && node.childNodes.some(containsHomeNavigationIcon);
}
assert(containsHomeNavigationIcon(parse(pages.home)), "navs.yml home icon did not render as SVG");

assert(
    pages.home.includes('<link rel="canonical" href="https://stalux.needhelp.icu/">'),
    "home canonical is incorrect",
);
assert(
    pages.post.includes(
        `<link rel="canonical" href="https://stalux.needhelp.icu/posts/a1b2c3d4${trailingSlash ? "/" : ""}">`,
    ),
    "post canonical is incorrect",
);
assert(
    pages.tags.includes('type="text/markdown" title="Markdown source" href="/tags/index.md"'),
    "tags Markdown alternate does not match the registered route",
);
assert(
    pages.categories.includes(
        'type="text/markdown" title="Markdown source" href="/categories/index.md"',
    ),
    "categories Markdown alternate does not match the registered route",
);
assert(
    /<meta name="robots" content="noindex,\s*nofollow">/u.test(pages.notFound),
    "404 robots policy is incorrect",
);
assert(
    pages.home.includes(`name="stalux-version" content="${packageJson.version}"`),
    "generated Stalux version is out of sync with package.json",
);
assert(pages.home.includes("Google Sans Code"), "Astro local code font is missing");
assert(pages.home.includes("data-stalux-typewriter"), "local typewriter is missing");
assert(
    /data-typewriter-text[^>]*aria-hidden="true"[^>]*>[^<]+<\/span>/u.test(pages.home),
    "typewriter must include a visible static first sentence without JavaScript",
);
assert(
    pages.home.includes(cssClass("stalux-typewriter-accessible")),
    "typewriter accessible text is missing",
);
assert(!pages.home.includes("<astro-typewriter"), "third-party typewriter remains in output");

assert(
    pages.home.includes(`class="${cssClass("agent-home-summary")}"`),
    "agent home summary is missing",
);
assert(
    new RegExp(
        `\\.${cssClass("agent-home-summary")}[^}]*clip-path:inset\\(50%\\)[^}]*position:absolute`,
        "u",
    ).test(initialStyles),
    "agent home summary is not visually hidden",
);
for (const [route, html] of Object.entries(pages)) verifyJsonLd(html, route);

// CSS-first back-to-top: only an unconditional, initially loaded rule hides the link.
// A hidden rule inside print, @supports or a scroll container would not cover every visitor.
const backToTopClass = cssClass("stalux-back-to-top");
const backToTopHiddenStyles = new Map<string, boolean>();
function hasDefaultBackToTopHide(css: string): boolean {
    const sheet = parseCss(css);
    if (sheet.type !== "StyleSheet") return false;
    return sheet.children.some(
        (rule) =>
            rule.type === "Rule" &&
            generate(rule.prelude)
                .split(",")
                .some(
                    (selector) =>
                        selector === `.${backToTopClass}` ||
                        selector === ".stalux-back-to-top" ||
                        selector.match(
                            new RegExp(
                                `^\\.(?:${backToTopClass}|stalux-back-to-top)\\[data-astro-cid-[a-z0-9]+\\]$`,
                                "u",
                            ),
                        ) !== null,
                ) &&
            rule.block.children.some(
                (declaration) =>
                    declaration.type === "Declaration" &&
                    declaration.property === "display" &&
                    generate(declaration.value) === "none",
            ),
    );
}

for (const file of walk(dist).filter((file) => file.endsWith(".html"))) {
    const html = await Bun.file(file).text();
    if (!html.includes(`class="${cssClass("stalux-root")}`)) continue;
    const pageHrefs = [...html.matchAll(/href="(\/[^"#?]*)/gu)]
        .map((match) => match[1] ?? "")
        .filter(
            (href) =>
                href !== "/" &&
                href !== "/404" &&
                !isRealPublicFile(href) &&
                getRouteKind(href) !== "other",
        );
    const mismatchedRoutes = pageHrefs.filter((href) => href.endsWith("/") !== trailingSlash);
    assert(
        mismatchedRoutes.length === 0,
        `${path.relative(dist, file)} has a link that disagrees with trailingSlash: ${mismatchedRoutes[0]}`,
    );
    assert(
        (html.match(/data-stalux-back-to-top/gu) ?? []).length === 1,
        `${path.relative(dist, file)} must have exactly one back-to-top link`,
    );
    assert(
        /<footer\b[^>]*>[\s\S]*?data-stalux-back-to-top[\s\S]*?<\/footer>/u.test(html),
        `${path.relative(dist, file)} back-to-top link must stay inside the footer`,
    );
    assert(
        /<a\b[^>]*href="#top"[^>]*data-stalux-back-to-top[^>]*aria-label="[^"]+"/u.test(html),
        `${path.relative(dist, file)} back-to-top link must have an accessible name and target`,
    );
    let initiallyHidden = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gu)].some((match) =>
        hasDefaultBackToTopHide(match[1] ?? ""),
    );
    for (const match of html.matchAll(
        /<link\b[^>]*rel="stylesheet"[^>]*href="\/(_astro\/[^"#?]+)"[^>]*>/gu,
    )) {
        if (initiallyHidden) break;
        const href = match[1] ?? "";
        let hidden = backToTopHiddenStyles.get(href);
        if (hidden === undefined) {
            hidden = hasDefaultBackToTopHide(await read(href));
            backToTopHiddenStyles.set(href, hidden);
        }
        initiallyHidden = hidden;
    }
    assert(
        initiallyHidden,
        `${path.relative(dist, file)} must hide the back-to-top link by default`,
    );
}

const sitemap = await read("sitemap-0.xml");
assert((await read("sitemap.xml")) === sitemap, "sitemap.xml must match the single sitemap output");
assert(
    sitemap.includes("/posts/0035a0ee") && !sitemap.includes(".md</loc>"),
    "sitemap must list HTML articles and omit Markdown mirrors",
);
assert(!/\/(?:tags|categories)(?:\/|<)/u.test(sitemap), "sitemap contains a taxonomy page");
assert(!sitemap.includes("<lastmod>"), "sitemap contains synthetic build-time lastmod values");

const sitemapLocs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/gu)].map((match) => match[1] ?? "");
const rootLoc = sitemapLocs.find((url) => new URL(url).pathname === "/");
assert(rootLoc === "https://stalux.needhelp.icu/", "sitemap home URL must end with a slash");
const mismatchedLocs = sitemapLocs.filter((url) => {
    const pathname = new URL(url).pathname;
    return (
        pathname !== "/" &&
        pathname !== "/404" &&
        !isRealPublicFile(pathname) &&
        getRouteKind(pathname) !== "other" &&
        pathname.endsWith("/") !== trailingSlash
    );
});
assert(
    mismatchedLocs.length === 0,
    `sitemap page route disagrees with trailingSlash: ${mismatchedLocs.slice(0, 3).join(", ")}`,
);

for (const feedFile of ["rss.xml", "atom.xml"]) {
    const feed = await read(feedFile);
    assert(
        feed.includes("<link>https://stalux.needhelp.icu/</link>"),
        `${feedFile} home link must end with a slash`,
    );
    const itemLinks = [...feed.matchAll(/<item>([\s\S]*?)<\/item>/gu)].map(
        (match) => match[1]?.match(/<link>([^<]+)<\/link>/u)?.[1] ?? "",
    );
    assert(itemLinks.length > 0, `${feedFile} contains no items`);
    const mismatchedItemLinks = itemLinks.filter((link) => {
        const { pathname } = new URL(link);
        return !isRealPublicFile(pathname) && pathname.endsWith("/") !== trailingSlash;
    });
    assert(
        mismatchedItemLinks.length === 0,
        `${feedFile} item route disagrees with trailingSlash: ${mismatchedItemLinks[0]}`,
    );
}

// ---- 时区一致性闸门（2026-10-24 事故回归） ----------------------------------
// 无时区的 frontmatter 日期必须按站点时区解析：RSS pubDate、文章页 <time datetime>
// 必须与“frontmatter 墙钟 + 站点时区”表示同一时刻。GitHub Actions 构建机是 UTC，
// 任何一处回退到构建机器本地时区解析都会在这里失败。

const feedSiteOptions = blogConfig.settings.site;
const feedTimezone = feedSiteOptions.timezone || "Asia/Shanghai";

async function findPostSourceBySlug(slug: string): Promise<string> {
    const postsDir = path.join(root, "stalux/posts");
    for (const entry of new Bun.Glob("*.md").scanSync({
        cwd: postsDir,
        onlyFiles: true,
    })) {
        const content = await Bun.file(path.join(postsDir, entry)).text();
        if (content.match(/^abbrlink:\s*"?([^\s"]+)"?\s*$/mu)?.[1] === slug) return content;
    }
    return "";
}

function collectPageDatetimeInstants(html: string): number[] {
    return [...html.matchAll(/datetime="([^"]+)"/gu)]
        .map((match) => Date.parse(match[1] ?? ""))
        .filter(Number.isFinite);
}

for (const feedPath of ["rss.xml", "atom.xml"]) {
    const feed = await read(feedPath);
    const feedItems = [...feed.matchAll(/<item>([\s\S]*?)<\/item>/gu)].slice(0, 3);
    assert(feedItems.length > 0, `${feedPath} has no items`);
    for (const feedItem of feedItems) {
        const link = feedItem[1]?.match(/<link>([^<]+)<\/link>/u)?.[1] ?? "";
        const pubDate = feedItem[1]?.match(/<pubDate>([^<]+)<\/pubDate>/u)?.[1] ?? "";
        assert(Boolean(link && pubDate), `${feedPath} item lacks link or pubDate`);
        const slug = link.match(/\/posts\/(.+?)\/?$/u)?.[1] ?? "";
        const source = await findPostSourceBySlug(slug);
        assert(source, `${feedPath}: no frontmatter source found for ${slug}`);
        const naiveDate = source.match(/^date:\s*"?([^"\n]+)"?\s*$/mu)?.[1]?.trim() ?? "";
        assert(Boolean(naiveDate), `${slug} frontmatter has no date`);
        const expectedInstant = parseDateInZone(naiveDate, feedTimezone).getTime();
        assert(
            Date.parse(pubDate) === expectedInstant,
            `${feedPath}: ${slug} pubDate "${pubDate}" must equal frontmatter "${naiveDate}" interpreted in ${feedTimezone}`,
        );
        assert(
            collectPageDatetimeInstants(await read(`posts/${slug}/index.html`)).includes(
                expectedInstant,
            ),
            `${feedPath}: ${slug} article page datetime must include publish instant ${new Date(expectedInstant).toISOString()}`,
        );
    }
}

const files = walk(dist);
if (Bun.env.SONDA !== "1") {
    assert(!files.some((file) => file.endsWith(".map")), "production output contains sourcemaps");
}
const htmlCount = files.filter((file) => file.endsWith(".html")).length;
const fontCount = files.filter((file) => file.endsWith(".woff2")).length;

const assetSources = files.filter((file) => /\.(?:css|html|js)$/u.test(file));
const assetContents = new Map(
    await Promise.all(
        assetSources.map(
            async (source): Promise<[string, string]> => [
                path.relative(dist, source),
                await Bun.file(source).text(),
            ],
        ),
    ),
);
assert(
    [...assetContents.values()].some((content) =>
        /--font-body:\s*"Noto Sans SC",\s*"Noto Sans CJK SC"/u.test(content),
    ),
    "body font fallback stack is missing",
);
const existingAssets = new Set(
    files.map((file) => `/${path.relative(dist, file).split(path.sep).join("/")}`),
);
for (const [file, source] of assetContents) {
    const legacyMarker = file.endsWith(".html")
        ? /\s(?:data-pagefind-[\w-]+|data-stalux-post-id)\s*(?:[=>]|\s)/iu
        : /\b(?:data-pagefind-[\w-]+|data-stalux-post-id|pagefind-enhanced|plain_excerpt)\b/u;
    assert(!legacyMarker.test(source), `${file}: obsolete search markup or client field`);
}
const missingAssetReferences = findMissingAssetReferences(assetContents, existingAssets);

assert(htmlCount >= 40, `expected at least 40 HTML pages, found ${htmlCount}`);
assert(fontCount >= 2, `expected normal and italic code fonts, found ${fontCount}`);
const oramaIndex = Bun.file(path.join(dist, "orama", "index.bin"));
assert(oramaIndex.size > 0, "Orama search index is missing");
const searchArtifact = JSON.parse(
    new TextDecoder().decode(Bun.gunzipSync(new Uint8Array(await oramaIndex.arrayBuffer()))),
) as {
    cjk: boolean;
    count: number;
    data: { docs: { docs: Record<string, { post: string; url: string }> } };
};
const oramaPosts = new Map(
    Object.values(searchArtifact.data.docs.docs).map(({ post, url }) => [post, url]),
);
assert(searchArtifact.cjk && searchArtifact.count > 0, "Expected a populated Orama CJK index");
assert(pages.home.includes('data-ref="stalux-search-btn"'), "Orama search button is missing");
assert(
    !(await Bun.file(path.join(dist, "pagefind-enhanced", "pagefind.js")).exists()),
    "Legacy search bundle must not be emitted",
);
assert(
    missingAssetReferences.length === 0,
    `generated files reference missing assets:\n${missingAssetReferences.join("\n")}`,
);
console.info(
    `[verify-build] ${htmlCount} HTML pages, ${fontCount} fonts, ${assetSources.length} asset sources, SEO and agent output verified`,
);

for (const file of files.filter((file) => /\.(?:css|html|js|map)$/u.test(file))) {
    const problems = styleArtifactProblems(file, await Bun.file(file).text()).filter(
        // Orama's bundled schema library uses date-time as a schema format.
        (problem) =>
            !(
                /^orama-search-box\..+\.js$/u.test(path.basename(file)) &&
                problem === "uncompacted script name date-time"
            ),
    );
    assert(problems.length === 0, `${path.relative(dist, file)}: ${problems.join("; ")}`);
}

const openApi = JSON.parse(await read("openapi.json"));
for (const endpoint of Object.values(openApi.paths) as Array<{
    get: { responses: Record<string, unknown> };
}>) {
    assert(
        !(endpoint.get.responses["429"] || endpoint.get.responses["400"]),
        "Static OpenAPI must not advertise dynamic quota/input errors",
    );
}
assert(
    !JSON.stringify(openApi.paths).includes("RateLimit-"),
    "Static endpoints must not advertise fabricated rate-limit headers",
);

const postIndex = JSON.parse(await read("api/posts.json")) as Array<{
    abbrlink: string;
    url: string;
    desc?: string;
}>;
for (const post of postIndex) {
    const html = await read(`${post.url.replace(/^\//u, "").replace(/\/+$/u, "")}/index.html`);
    const socialMeta = new Map<string, string>();
    function collectSocialMeta(node: DefaultTreeAdapterMap["node"]): void {
        if ("tagName" in node && node.tagName === "meta") {
            const attrs = new Map(node.attrs.map((attr) => [attr.name, attr.value]));
            const name = attrs.get("property") ?? attrs.get("name");
            if (name && attrs.has("content") && !socialMeta.has(name))
                socialMeta.set(name, attrs.get("content") ?? "");
        }
        if ("childNodes" in node) for (const child of node.childNodes) collectSocialMeta(child);
    }
    collectSocialMeta(parse(html));
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/u)?.[1];
    assert(
        canonical && canonical === socialMeta.get("og:url"),
        `${post.url} canonical and OG disagree`,
    );
    const nodes = [
        ...html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gu),
    ].flatMap((match) => JSON.parse(match[1] ?? "{}")["@graph"] ?? []);
    const page = nodes.find((node) => node["@type"] === "WebPage" && node["@id"] === canonical);
    const article = nodes.find((node) => node["@type"] === "BlogPosting" && node.url === canonical);
    assert(
        article &&
            page?.mainEntity?.["@id"] === article["@id"] &&
            article.mainEntityOfPage?.["@id"] === canonical,
        `${post.url} JSON-LD must link the article and canonical page in both directions`,
    );
    const sharingImage = socialMeta.get("og:image");
    assert(
        sharingImage && /^https?:\/\//u.test(sharingImage),
        `${post.url} needs an absolute sharing image`,
    );
    assert(
        socialMeta.get("twitter:image") === sharingImage,
        `${post.url} OG and Twitter images disagree`,
    );
    const card = socialMeta.get("twitter:card");
    assert(
        card === "summary" || card === "summary_large_image",
        `${post.url} needs a sharing card`,
    );
    if (post.abbrlink === "a1b2c3d4") {
        const author = blogConfig.settings.author;
        assert(
            card === "summary" && sharingImage === new URL(author.avatar, sharingImage).href,
            `${post.url} should use the author avatar for its default sharing card`,
        );
    }
    const indexedUrl = oramaPosts.get(post.abbrlink);
    assert(indexedUrl === post.url, `${post.url} is missing from the Orama index`);
    const count = (
        html.match(new RegExp(`<aside[^>]*class="${cssClass("stalux-article-summary")}"`, "gu")) ??
        []
    ).length;
    assert(
        count === (post.desc?.trim() ? 1 : 0),
        `${post.url} must render one summary for a description and none for an empty description`,
    );
}

const siteOptions = feedSiteOptions;
for (const [route, html] of [
    ["home", pages.home],
    ["post", pages.post],
] as const) {
    assert(
        html.includes("data-stalux-weather") === Boolean(siteOptions.weather?.enabled),
        `${route} weather visibility must match site.weather.enabled`,
    );
}

assert(
    !pages.home.slice(0, pages.home.indexOf("<footer")).includes("data-stalux-weather"),
    "Home weather must stay in the footer",
);
for (const [route, html, count] of [
    ["home", pages.home, 1],
    ["post", pages.post, 2],
] as const) {
    assert(
        (html.match(/<section[^>]*data-stalux-weather/gu) ?? []).length ===
            (siteOptions.weather?.enabled ? count : 0),
        `${route} must have footer weather, plus sidebar weather only on articles`,
    );
}

// Fonts are separately licensed; their notices must survive the production build.
assert(
    Buffer.from(await Bun.file(path.join(dist, "fonts/StaluxMathAux.woff2")).bytes())
        .subarray(0, 4)
        .toString() === "wOF2",
    "Missing rebuilt math auxiliary font",
);
for (const filename of [
    "StaluxMathAux-OFL.txt",
    "LXGW-WenKai-OFL.txt",
    "Google-Sans-Code-OFL.txt",
]) {
    assert(
        (await read(`fonts/${filename}`)).includes("SIL OPEN FONT LICENSE"),
        `Missing full font license: ${filename}`,
    );
}
assert(
    (await read("fonts/GUST-FONT-LICENSE.txt")).includes("LaTeX Project Public License"),
    "Missing Latin Modern license",
);
for (const file of files.filter((file) => file.endsWith(".css"))) {
    assert(
        !(await Bun.file(file).text()).includes("/fonts/Temml.woff2"),
        "Legacy math font must not be referenced",
    );
}

const mathCss = await Bun.file(path.join(root, "src/styles/math.css")).text();
assert(
    /@font-face\s*\{\s*font-family:\s*"Stalux Math Aux";/u.test(mathCss),
    "Math font-face requires a single family name",
);
