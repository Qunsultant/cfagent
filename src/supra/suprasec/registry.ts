/**
 * SupraSec family registry (#7666 slice 1) — the one list of the
 * security capability's families, their home folders, and the move
 * slice that lands each family in this home.
 *
 * SupraSec is deterministic only (owner directive 2026-12-13): no
 * agent classes, no Durable Objects, no SessionStore, no chat/turn
 * logic ever lands here. Anything agentic is thinned to nothing and
 * retired in place, superseded by deterministic SupraSec operations, never moved in. The census pin
 * (tests/suprasec_home_7666.test.ts) proves this registry against
 * the folders on disk and greps the home for agentic remnants.
 *
 * A family is "landed" when its first occupants live in the home;
 * "planned" families name the slice that moves them (sequenced
 * family slices, discuss after each PR). Occupants list the files
 * that live in the family folder today — the registry is updated in
 * the same PR that moves a file in, never ahead of it.
 */

export type SupraSecFamilyStatus = "landed" | "planned";

export interface SupraSecFamily {
  /** Family name, as named in the #7666 move plan. */
  family: string;
  /** Folder under src/supra/suprasec/. */
  folder: string;
  /** Move slice that lands (or landed) this family. */
  slice: number;
  status: SupraSecFamilyStatus;
  /** Files living in the folder today, relative to the folder. */
  occupants: readonly string[];
}

export const SUPRASEC_FAMILIES: readonly SupraSecFamily[] = [
  {
    family: "identity",
    folder: "core/identity",
    slice: 1,
    status: "landed",
    occupants: ["emailPrincipals.ts", "returnTarget.ts"],
  },
  {
    family: "sessions",
    folder: "core/sessions",
    slice: 3,
    status: "planned",
    occupants: [],
  },
  {
    family: "membership",
    folder: "core/membership",
    slice: 4,
    status: "planned",
    occupants: [],
  },
  {
    family: "authz",
    folder: "core/authz",
    slice: 5,
    status: "planned",
    occupants: [],
  },
  {
    family: "audit",
    folder: "core/audit",
    slice: 6,
    status: "planned",
    occupants: [],
  },
  {
    family: "throttle",
    folder: "core/throttle",
    slice: 7,
    status: "planned",
    occupants: [],
  },
  {
    family: "crypto",
    folder: "core/crypto",
    slice: 7,
    status: "planned",
    occupants: [],
  },
  {
    family: "doors",
    folder: "doors",
    slice: 8,
    status: "planned",
    occupants: [],
  },
  {
    family: "ports",
    folder: "ports",
    slice: 9,
    status: "planned",
    occupants: [],
  },
  {
    family: "adapters",
    folder: "adapters",
    slice: 9,
    status: "planned",
    occupants: [],
  },
  {
    family: "config",
    folder: "config",
    slice: 1,
    status: "landed",
    occupants: ["sessionLimits.ts"],
  },
  {
    family: "seeds",
    folder: "seeds",
    slice: 1,
    status: "planned",
    occupants: [],
  },
];

/** Look up one family by its folder; undefined when unregistered. */
export function suprasecFamily(
  folder: string,
): SupraSecFamily | undefined {
  return SUPRASEC_FAMILIES.find((entry) => entry.folder === folder);
}
