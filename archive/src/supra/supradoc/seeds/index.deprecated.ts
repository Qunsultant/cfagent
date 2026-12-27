// superseded-by: src/supra/supradoc/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraDoc seed set (#7951): report reference vocabulary —
 * 6 report types + 7 formats + 2 generate-kind mappings, the
 * canonical lists in `../core/registry.ts` (one home; vocab pin
 * tests/supradoc_registry_pin.test.ts). Reference data, not D1
 * rows: provisioning count-verifies, like suprares-seeds.
 */
import { SUPRADOC_REPORT_TYPES, SUPRADOC_FORMATS, GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE } from "../core/registry";

export { SUPRADOC_REPORT_TYPES, SUPRADOC_FORMATS, GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE } from "../core/registry";

export interface SeedAreaCount { name: string; table: string; expected: number; }

export const SEED_AREAS: readonly SeedAreaCount[] = [
  { name: "reportTypes", table: "supradoc/core/registry", expected: SUPRADOC_REPORT_TYPES.length },
  { name: "reportFormats", table: "supradoc/core/registry", expected: SUPRADOC_FORMATS.length },
  { name: "generateKindMapping", table: "supradoc/core/registry", expected: Object.keys(GENERATE_REPORT_KIND_TO_SUPRADOC_TYPE).length },
];

/** #7951 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "supradoc-seeds",
  owner: "supradoc",
  dependencies: ["suprareg"],
  version: 1,
} as const;
