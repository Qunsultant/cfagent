/**
 * SupraKno seed set (#7951): the knowledge-corpus seed manifest
 * (`src/supra/suprakno/seeds/knowledge-corpus-seed-manifest.json`, 4 entries) — the
 * canonical list of seed documents, hash-verified against the
 * corpus (src/services/knowledgeCorpus.ts). Ingestion is via the
 * admin upload route; provisioning count-verifies the manifest,
 * it does not fabricate documents.
 */
import seedManifest from "./knowledge-corpus-seed-manifest.json";

export const KNOWLEDGE_CORPUS_SEED_MANIFEST = seedManifest;

export interface SeedAreaCount {
  name: string;
  table: string;
  expected: number;
}

export const SEED_AREAS: readonly SeedAreaCount[] = [
  {
    name: "knowledgeCorpusSeedManifest",
    table: "src/supra/suprakno/seeds/knowledge-corpus-seed-manifest.json",
    expected: seedManifest.entries.length,
  },
];

/** #7951 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprakno-seeds",
  owner: "suprakno",
  dependencies: ["suprareg"],
  version: 1,
} as const;
