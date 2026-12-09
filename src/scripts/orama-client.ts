import type { OramaLoadMode } from "../utils/orama-artifact";
import type { OramaFetch, OramaHit, OramaPreviewHit } from "./orama-engine";

type OramaCommand =
    | { type: "init"; base: string; mode: OramaLoadMode }
    | { type: "search"; query: string; language: string; post: string | undefined }
    | { type: "preview"; query: string; language: string };
export type OramaRequest = OramaCommand & { id: number };
export interface OramaResponse {
    id: number;
    hits?: OramaHit[] | undefined;
    previews?: OramaPreviewHit[] | undefined;
    error?: string;
}

function connectWorker(onClose: () => void) {
    const worker = new Worker(new URL("./orama-worker.ts", import.meta.url), { type: "module" });
    const pending = new Map<
        number,
        { resolve: (message: OramaResponse) => void; reject: (error: Error) => void }
    >();
    let nextId = 0;
    let closed = false;
    function close() {
        if (closed) return;
        closed = true;
        onClose();
        worker.terminate();
        for (const { reject } of pending.values()) reject(new Error("Orama worker stopped"));
        pending.clear();
    }
    worker.addEventListener("error", close);
    worker.addEventListener("messageerror", close);
    worker.addEventListener("message", ({ data }: MessageEvent<OramaResponse>) => {
        const callback = pending.get(data.id);
        pending.delete(data.id);
        if (data.error === undefined) callback?.resolve(data);
        else callback?.reject(new Error(data.error));
    });
    return {
        close,
        send(command: OramaCommand) {
            if (closed) return Promise.reject(new Error("Orama worker stopped"));
            const id = ++nextId;
            return new Promise<OramaResponse>((resolve, reject) => {
                pending.set(id, { resolve, reject });
                try {
                    worker.postMessage({ ...command, id } satisfies OramaRequest);
                } catch (error) {
                    pending.delete(id);
                    reject(error);
                }
            });
        },
    };
}

type Engine = Pick<
    ReturnType<typeof import("./orama-engine").createOramaEngine>,
    "search" | "searchPreview"
>;

export function chooseOramaMode(
    coarsePointer: boolean,
    connection?: { saveData?: boolean },
): OramaLoadMode {
    // Estimated network speed can change after unrelated resource loads, even on localhost.
    return coarsePointer || connection?.saveData ? "corpus" : "snapshot";
}

function browserLoadMode(): OramaLoadMode {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return "corpus";
    return chooseOramaMode(
        window.matchMedia("(pointer: coarse)").matches,
        (navigator as Navigator & { connection?: Parameters<typeof chooseOramaMode>[1] })
            .connection,
    );
}

function createClient(
    base: string,
    request?: OramaFetch,
    pageLanguage = () => document.documentElement.lang.toLowerCase(),
) {
    let pending: Promise<Engine> | undefined;
    async function connect(): Promise<Engine> {
        const mode = browserLoadMode();
        if (request || typeof window === "undefined" || typeof Worker === "undefined") {
            const { createOramaEngine } = await import("./orama-engine");
            const engine = createOramaEngine(base, request, mode);
            await engine.ready();
            return engine;
        }
        const worker = connectWorker(() => {
            pending = undefined;
        });
        try {
            await worker.send({ type: "init", base, mode });
        } catch (error) {
            worker.close();
            throw error;
        }
        return {
            async search(query, language, post) {
                const response = await worker.send({ type: "search", query, language, post });
                return response.hits ?? [];
            },
            async searchPreview(query, language) {
                const response = await worker.send({ type: "preview", query, language });
                return response.previews ?? [];
            },
        };
    }
    function index() {
        pending ??= connect().catch((error: unknown) => {
            pending = undefined;
            throw error;
        });
        return pending;
    }
    return {
        async ready() {
            await index();
        },
        async searchPreview(query: string) {
            const engine = await index();
            return engine.searchPreview(query, pageLanguage());
        },
        async search(query: string, post?: string) {
            const engine = await index();
            return engine.search(query, pageLanguage(), post);
        },
    };
}

const clients = new Map<string, ReturnType<typeof createClient>>();

/** The modal and WebMCP share one fetch and one database. */
export function createOramaSearch(base: string, request?: OramaFetch, language?: () => string) {
    if (request || language) return createClient(base, request, language);
    let client = clients.get(base);
    if (!client) {
        client = createClient(base);
        clients.set(base, client);
    }
    return client;
}
