import type { SearchDocument } from "./orama-search";

export const oramaArtifactName = "documents-v1";
export const oramaArtifactVersion = 1;

export interface OramaArtifact {
    version: typeof oramaArtifactVersion;
    cjk: boolean;
    documents: SearchDocument[];
}
