// Run against a production Astro preview. CDP observes Chrome's own tool registry,
// not a page-side shim or our internal list of tool definitions.
import assert, { deepEqual, equal, match } from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const base = new URL(process.argv[2] ?? "http://127.0.0.1:4321/");
assert(base.hostname === "127.0.0.1" || base.protocol === "https:");
const expected = [
    "current_post",
    "get_post",
    "list_posts",
    "random_post",
    "read_post",
    "search_posts",
    "site_info",
].map((name) => `stalux_${name}`);

interface Tool {
    name: string;
    frameId: string;
    toolId: string;
    description: string;
    annotations?: { readOnly: boolean };
    outputSchema?: { type: string };
    inputSchema?: { type: string };
}
interface Message {
    id?: number;
    error?: { message: string };
    result?: { invocationId: string; result: { value: unknown }; exceptionDetails?: unknown };
    method?: string;
    params: {
        tools: Tool[];
        invocationId: string;
        status: string;
        output: unknown;
        exceptionDetails: unknown;
    };
}

async function until<T>(read: () => T | undefined, what: string) {
    const end = Date.now() + 15000;
    while (Date.now() < end) {
        const value = read();
        if (value !== undefined) return value;
        await Bun.sleep(40);
    }
    throw new Error(`Timeout: ${what}`);
}

async function connect(profile: string) {
    const file = Bun.file(join(profile, "DevToolsActivePort"));
    await until(
        () => Bun.file(join(profile, "DevToolsActivePort")).size || undefined,
        "Chrome DevTools port",
    );
    const port = (await file.text()).split("\n")[0];
    const targets: { type: string; webSocketDebuggerUrl: string }[] = await (
        await fetch(`http://127.0.0.1:${port}/json/list`)
    ).json();
    const tab = targets.find((target) => target.type === "page");
    assert(tab);
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    const tools = new Map<string, Tool>();
    const replies = new Map<number, Message>();
    const results = new Map<string, Message["params"]>();
    const errors: unknown[] = [];
    ws.onmessage = ({ data }) => {
        const message: Message = JSON.parse(data);
        const p = message.params;
        if (message.id) replies.set(message.id, message);
        if (message.method === "WebMCP.toolsAdded")
            for (const tool of p.tools)
                if (tool.name.startsWith("stalux_")) tools.set(tool.toolId, tool);
        if (message.method === "WebMCP.toolsRemoved")
            for (const tool of p.tools) tools.delete(tool.toolId);
        if (message.method === "WebMCP.toolResponded") results.set(p.invocationId, p);
        if (message.method === "Runtime.exceptionThrown") errors.push(p.exceptionDetails);
    };
    await until(() => (ws.readyState === WebSocket.OPEN ? true : undefined), "CDP connection");
    let seq = 0;
    async function send(method: string, params: object = {}) {
        const id = ++seq;
        ws.send(JSON.stringify({ id, method, params }));
        const reply = await until(() => replies.get(id), method);
        replies.delete(id);
        assert(!reply.error, `${method}: ${reply.error?.message}`);
        assert(reply.result);
        return reply.result;
    }
    async function evaluate(expression: string) {
        const response = await send("Runtime.evaluate", {
            expression,
            returnByValue: true,
            awaitPromise: true,
        });
        assert(!response.exceptionDetails, JSON.stringify(response.exceptionDetails));
        return response.result.value;
    }
    async function invoke(name: string, input: object = {}) {
        equal(await evaluate("location.origin"), base.origin);
        const tool = Array.from(tools.values()).find((t) => t.name === `stalux_${name}`);
        assert(tool);
        const { invocationId } = await send("WebMCP.invokeTool", {
            input,
            frameId: tool.frameId,
            toolId: tool.toolId,
        });
        const result = await until(() => results.get(invocationId), name);
        equal(result.status, "Completed", JSON.stringify(result));
        const raw = typeof result.output === "string" ? JSON.parse(result.output) : result.output;
        return raw as {
            transport: string;
            code: string;
            posts: { abbrlink: string }[];
            post: { abbrlink: string; title: string };
            format: string;
            markdown: string;
            fullText: boolean;
        };
    }
    async function discover(previous = new Set<string>()) {
        await until(
            () =>
                tools.size >= expected.length && !Array.from(previous).some((id) => tools.has(id))
                    ? true
                    : undefined,
            "seven fresh WebMCP tools",
        );
        deepEqual(
            Array.from(tools.values(), (t) => t.name).sort((a, b) => a.localeCompare(b, "en")),
            expected,
        );
        for (const tool of tools.values()) {
            assert(tool.description && tool.toolId);
            equal(tool.annotations?.readOnly, true, tool.name);
            equal(tool.inputSchema?.type, "object");
            equal(tool.outputSchema?.type, "object");
        }
        deepEqual(errors, []);
    }
    return { ws, send, evaluate, tools, discover, invoke, errors };
}

async function verify(profile: string, native: boolean) {
    const { ws, send, evaluate, tools, discover, invoke, errors } = await connect(profile);
    try {
        await send("Runtime.enable");
        await send("Page.enable");
        if (native) await send("WebMCP.enable");
        await send("Page.addScriptToEvaluateOnNewDocument", {
            source: "window.__nativeBeforeSite = !!document.modelContext?.registerTool",
        });
        await send("Page.navigate", { url: base.href });
        await untilAsyncReady(evaluate);
        equal(await evaluate("window.__nativeBeforeSite"), native);
        if (!native) {
            equal(await evaluate("document.querySelectorAll('a[href]').length > 0"), true);
            deepEqual(errors, []);
            console.log("WebMCP disabled: normal browser page load passed");
            return;
        }
        await discover();
        equal(
            await evaluate(
                "performance.getEntriesByType('resource').some(r=>new URL(r.name).pathname.startsWith('/orama/'))",
            ),
            false,
        );
        equal((await invoke("current_post")).code, "NOT_ON_POST_PAGE");
        equal((await invoke("site_info")).transport, "WebMCP");
        assert((await invoke("list_posts")).posts.length > 0);
        assert((await invoke("random_post")).post.abbrlink);
        const path = await evaluate(
            "Array.from(document.links).find(a=>a.origin===location.origin && /^\\/posts\\/[^/]+\\/?$/.test(a.pathname))?.pathname",
        );
        assert(typeof path === "string");
        const id = decodeURIComponent(path.split("/")[2] ?? "");
        const { post } = await invoke("get_post", { id });
        equal(post.abbrlink, id);
        const top = await invoke("search_posts", { keyword: post.title.slice(0, 256), limit: 1 });
        equal(top.fullText, false);
        equal(top.posts.length, 1);
        const read = await invoke("read_post", { id });
        equal(read.format, "text/markdown");
        const md = await (await fetch(new URL(`posts/${encodeURIComponent(id)}.md`, base))).text();
        assert(read.markdown && md.startsWith(read.markdown));
        const keyword = process.argv[3] ?? "Markdown";
        const hits = await invoke("search_posts", { keyword });
        assert(hits.fullText && hits.posts.length > 0, JSON.stringify(hits).slice(0, 500));
        const before = new Set(tools.keys());
        await evaluate(
            "window.__testSwaps=0;document.addEventListener('astro:before-swap',()=>window.__testSwaps++);Array.from(document.links).find(a=>a.origin===location.origin && a.pathname===" +
                JSON.stringify(path) +
                ").click()",
        );
        await discover(before);
        equal(await evaluate("window.__testSwaps"), 1);
        equal((await invoke("current_post")).post.abbrlink, id);
        await send("WebMCP.disable");
        tools.clear();
        await send("WebMCP.enable");
        await discover();
        tools.clear();
        await send("Page.navigate", { url: new URL(path, base).href });
        await discover();
        equal((await invoke("current_post")).post.abbrlink, id);
        console.log(
            "WebMCP: 7 native tools, JSON + Markdown:",
            id,
            "Orama:",
            keyword,
            hits.posts.length,
            "hits; swap, late discovery and direct entry passed",
        );
    } finally {
        ws.close();
    }
}

async function untilAsyncReady(evaluate: (expr: string) => Promise<unknown>) {
    for (let i = 0; i < 150; i++) {
        if (
            await evaluate(
                "location.origin===" +
                    JSON.stringify(base.origin) +
                    " && document.readyState==='complete'",
            )
        )
            return;
        await Bun.sleep(100);
    }
    throw new Error("Preview did not load");
}

const discovery = await (await fetch(new URL("llms.txt", base))).text();
match(discovery, /\[Browser WebMCP entry\]\(https?:\/\/[^/]+\/\).*no HTTP MCP endpoint/u);
for (const native of [true, false]) {
    const profile = await mkdtemp(join(tmpdir(), "stalux-webmcp-"));
    const chrome = Bun.spawn(
        [
            process.env.CHROME_BIN ?? "google-chrome",
            "--headless",
            "--disable-gpu",
            "--no-first-run",
            `--user-data-dir=${profile}`,
            "--remote-debugging-port=0",
            native ? "--enable-blink-features=WebMCP" : "--disable-blink-features=WebMCP",
            "about:blank",
        ],
        { stderr: "inherit" },
    );
    try {
        await verify(profile, native);
    } finally {
        chrome.kill();
        await chrome.exited;
        await rm(profile, { recursive: true, force: true, maxRetries: 3 });
    }
}
