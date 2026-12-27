// superseded-by: src/supra/suprasec/seeds/index.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraSec seed set (#7951): security reference vocabulary —
 * 18 permissions + 7 roles (`../core/authz/authorization.ts`,
 * the single role catalog) + 13 capability families
 * (`../registry.ts`). Reference data, not D1 rows and never
 * seeded secrets (references only, per seeds/README.md):
 * provisioning count-verifies, like suprares-seeds.
 */
import { PERMISSIONS, ALL_ROLES } from "../core/authz/authorization";
import { SUPRASEC_FAMILIES } from "../registry";

export { PERMISSIONS, ALL_ROLES } from "../core/authz/authorization";
export { SUPRASEC_FAMILIES } from "../registry";

export interface SeedAreaCount { name: string; table: string; expected: number; }

export const SEED_AREAS: readonly SeedAreaCount[] = [
  { name: "permissions", table: "suprasec/core/authz/authorization", expected: PERMISSIONS.length },
  { name: "roles", table: "suprasec/core/authz/authorization", expected: ALL_ROLES.length },
  { name: "families", table: "suprasec/registry", expected: SUPRASEC_FAMILIES.length },
];

/** #7951 seed set registration: generated SupraReg index entry. */
export const SEED_SET = {
  id: "suprasec-seeds",
  owner: "suprasec",
  dependencies: ["suprareg"],
  version: 1,
} as const;
