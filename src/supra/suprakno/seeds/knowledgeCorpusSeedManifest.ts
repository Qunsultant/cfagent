/**
 * Knowledge-corpus seed manifest (#1169 S1, residency #8550).
 *
 * The manifest JSON beside this module is SupraKno seed data: the
 * registry of expected corpus documents (title, source URL,
 * category, SHA-256 of the genuine bytes). It lived in docs/ until
 * #8550 — documentation is not a runtime home, and a docs move
 * (#8405) broke the Docker build context (#8442). Consumers import
 * through the @supra/kno barrel only (capability boundary #7631);
 * code never imports from docs/ (Policy Gate check (q)).
 *
 * Not a D1 seed set: corpus seeding happens through the admin
 * upload route, so no SEED_SET registration is claimed here
 * (registration remains #7951).
 */
import seedManifest from "./knowledge-corpus-seed-manifest.json";

export const knowledgeCorpusSeedManifest = seedManifest;
