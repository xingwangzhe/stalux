import type { OramaRequest, OramaResponse } from "./orama-client";
import { createOramaEngine } from "./orama-engine";

let engine: ReturnType<typeof createOramaEngine> | undefined;

globalThis.addEventListener("message", async ({ data }: MessageEvent<OramaRequest>) => {
    const { id } = data;
    try {
        let hits: OramaResponse["hits"];
        if (data.type === "init") {
            engine = createOramaEngine(data.base, undefined, data.mode);
            await engine.ready();
        } else {
            if (!engine) throw new Error("Orama worker is not initialized");
            hits = await engine.search(data.query, data.language, data.post);
        }
        globalThis.postMessage({ id, hits } satisfies OramaResponse);
    } catch (error) {
        globalThis.postMessage({
            id,
            error: error instanceof Error ? error.message : String(error),
        } satisfies OramaResponse);
    }
});
