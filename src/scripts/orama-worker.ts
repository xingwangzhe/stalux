import type { OramaRequest, OramaResponse } from "./orama-client";
import { createOramaEngine } from "./orama-engine";

let engine: ReturnType<typeof createOramaEngine> | undefined;

globalThis.addEventListener("message", async ({ data }: MessageEvent<OramaRequest>) => {
    const { id } = data;
    try {
        let response: OramaResponse = { id };
        if (data.type === "init") {
            engine = createOramaEngine(data.base, undefined, data.mode);
            await engine.ready();
        } else {
            if (!engine) throw new Error("Orama worker is not initialized");
            response =
                data.type === "preview"
                    ? { id, previews: await engine.searchPreview(data.query, data.language) }
                    : { id, hits: await engine.search(data.query, data.language, data.post) };
        }
        globalThis.postMessage(response);
    } catch (error) {
        globalThis.postMessage({
            id,
            error: error instanceof Error ? error.message : String(error),
        } satisfies OramaResponse);
    }
});
