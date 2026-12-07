import type { RawData } from "@orama/orama";
import type { SearchDocument } from "./orama-search";

export const oramaArtifactName = "documents-v1";
export const oramaArtifactVersion = 1;

export interface OramaArtifact {
    version: typeof oramaArtifactVersion;
    cjk: boolean;
    documents: SearchDocument[];
}

export const oramaSnapshotName = "index";
export type OramaLoadMode = "corpus" | "snapshot";
export interface OramaSnapshot {
    cjk: boolean;
    count: number;
    data: RawData;
}
