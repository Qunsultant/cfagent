// superseded-by: src/supra/suprareg/seeding/seedIndex.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * Issue #7827 item 4 — provisioning consumes the generated seed
 * index (`seedIndex.generated.ts`, build-time generated from each
 * capability's `seeds/index.ts` SEED_SET registration; CI pin
 * fails unregistered/stale). This is the one consumption path:
 * order seed sets dependencies-first, refuse unknown
 * dependencies and cycles by name. Replaces the hand-maintained
 * `core/seedAreas.ts` registry (deleted — it had zero consumers
 * and duplicated the index).
 */
import type { SeedSetEntry } from "./seedIndex.generated";
import { DetailedBusinessError } from "../../../outcomes/outcomeAspects";

export type { SeedSetEntry };

/** Order seed sets so every dependency runs before its dependents. */
export function orderSeedSets(
  index: readonly SeedSetEntry[],
): SeedSetEntry[] {
  const byOwner = new Map(index.map((e) => [e.owner, e]));
  const ordered: SeedSetEntry[] = [];
  const state = new Map<string, "visiting" | "done">();
  const visit = (entry: SeedSetEntry, trail: string[]): void => {
    const seen = state.get(entry.id);
    if (seen === "done") return;
    if (seen === "visiting") {
      throw new DetailedBusinessError("FAILURE_ASYNC_JOB_FAILED",
        `SEED_INDEX_CYCLE: seed set dependency cycle ${[...trail, entry.id].join(" -> ")} — refusing to provision.`,
      );
    }
    state.set(entry.id, "visiting");
    for (const dep of entry.dependencies) {
      const depEntry = byOwner.get(dep);
      if (!depEntry) {
        throw new DetailedBusinessError("FAILURE_ASYNC_JOB_FAILED",
          `SEED_INDEX_UNKNOWN_DEPENDENCY: seed set "${entry.id}" depends on "${dep}", which has no registered seed set in the generated index — refusing to provision.`,
        );
      }
      visit(depEntry, [...trail, entry.id]);
    }
    state.set(entry.id, "done");
    ordered.push(entry);
  };
  for (const entry of index) visit(entry, []);
  return ordered;
}
