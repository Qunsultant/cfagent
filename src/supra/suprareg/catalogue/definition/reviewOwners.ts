/**
 * Review-owner registry — the ONE definition of which executive
 * domain owns review of which paths (owner correction, PR #9007:
 * review from ALL relevant owners).
 *
 * This definition is the single source. The registered
 * codeowners generator (SupraOps generation pipeline) derives
 * both artifacts from it — `.github/CODEOWNERS` (registered
 * accounts only; unregistered lanes as comments) and
 * `config/ci/owner-reviews.json` (the full registry the Policy
 * Gate check (ab) reads from the trusted tree). Never hand-edit
 * either artifact; change this definition and regenerate
 * (`npm run gen:all`).
 *
 * Capability paths are generated from each entry's capability
 * list (`src/supra/<capability>/**` + `docs/supra/<capability>.md`),
 * never hand-duplicated per entry. `extraPaths` carries only the
 * surfaces outside a capability home.
 *
 * `account: null` means the lane has no registered GitHub
 * account yet. That is fail-closed by design: Policy Gate check
 * (ab) fails any PR touching an unregistered domain, naming the
 * lane that must register its account here. Registering is a
 * one-line change to this definition plus regeneration.
 *
 * Gate built but OFF by default (owner 2026-12-29): paths,
 * roster and evidence enforcement are all disabled until
 * MANUAL_APPROVAL_ENABLED is turned on in this one definition
 * (config only, then regenerate). Automatic generated proof is
 * the default everywhere. When enabled, manual approval is
 * must-have only — security/auth, workflows/CI gate, payments,
 * live execution, and destructive/data-loss schema changes in
 * the owning capability (schema belongs to each capability;
 * additive schema is automatic, never blanket-sensitive).
 *
 * `sharedAccount: true` means several lanes author through one
 * GitHub account; an approval from that account counts for a
 * domain only when the approver is not the PR author AND the
 * review body carries the lane hashtag (`#<lane>`), so one
 * shared-account approval can never silently cover every domain.
 */
export interface ReviewOwnerEntry {
  /** Review domain, e.g. "security". Unique across the registry. */
  readonly domain: string;
  /** Owning executive lane, e.g. "CISO-bhdm". */
  readonly lane: string;
  /** Registered GitHub handle without "@", or null if unregistered. */
  readonly account: string | null;
  /** True when the account is shared by more than one lane. */
  readonly sharedAccount: boolean;
  /** Capability slugs; paths are generated from these. */
  readonly capabilities: readonly string[];
  /** Extra owned path patterns outside capability homes. */
  readonly extraPaths: readonly string[];
  /** Must-have manual-approval surface; empty = automatic proof. */
  readonly sensitivePaths: readonly string[];
}

/** Manual-approval gate switch: OFF by default, config only. */
export const MANUAL_APPROVAL_ENABLED = false;

export const REVIEW_OWNERS: readonly ReviewOwnerEntry[] = [
  {
    domain: "security",
    lane: "CISO-bhdm",
    account: "bdhmrs73",
    sharedAccount: false,
    capabilities: ["suprasec", "suprawho"],
    extraPaths: ["docs/agentic-org/ciso.md"],
    sensitivePaths: ["src/supra/suprasec/**", "src/supra/suprawho/**"],
  },
  {
    domain: "data",
    lane: "CDO-mha7",
    account: "mha786sh-droid",
    sharedAccount: false,
    capabilities: ["suprarec", "supratap", "suprakno", "supralin"],
    extraPaths: ["src/data/**", "src/data/drizzleSchema.ts", "drizzle.config.ts", "drizzle/**"],
    sensitivePaths: [], // schema per capability: additive automatic; destructive gated in check (ab)
  },
  {
    domain: "investment",
    lane: "CIO-prot",
    account: "bashree-sys",
    sharedAccount: false,
    capabilities: ["suprares", "supracap", "suprasim", "suprabox"],
    extraPaths: [],
    sensitivePaths: [],
  },
  {
    domain: "technology",
    lane: "CTO-mbshr",
    account: "mbshrashkh-art",
    sharedAccount: false,
    capabilities: [
      "suprareg",
      "supraset",
      "supravia",
      "supraflo",
      "supraque",
      "suprapub",
      "supraops",
    ],
    extraPaths: [".github/workflows/**", "config/ci/**", "scripts/supraops/**"],
    sensitivePaths: [".github/workflows/**", "config/ci/**", "scripts/supraops/verify/**"],
  },
  {
    domain: "operations",
    lane: "COO-spr9",
    account: "coo-spr9",
    sharedAccount: false,
    capabilities: ["supradoc", "supratik", "supraexe", "suprasrv"],
    extraPaths: ["scripts/ci/**"],
    sensitivePaths: ["src/supra/supraexe/**"],
  },
  {
    domain: "finance",
    lane: "CFO-qunso",
    account: "cfo-qunso",
    sharedAccount: false,
    capabilities: ["suprapay", "suprasub", "suprarev"],
    extraPaths: [],
    sensitivePaths: ["src/supra/suprapay/**"],
  },
  {
    domain: "business",
    lane: "CBO-mlops",
    account: "mlops4openaimp-star",
    sharedAccount: false,
    capabilities: ["suprasku", "suprasoc", "supramkt"],
    extraPaths: [],
    sensitivePaths: [],
  },
  {
    domain: "experience",
    lane: "CPO-dhmp",
    account: "dhmprstw",
    sharedAccount: false,
    capabilities: ["supraexp"],
    extraPaths: [],
    sensitivePaths: [],
  },
  {
    domain: "ai",
    lane: "CAIO-quns",
    account: "qunsultant-dotcom",
    sharedAccount: false,
    capabilities: ["suprasyn", "suprarsi"],
    extraPaths: [],
    sensitivePaths: [],
  },
  {
    domain: "governance",
    lane: "CLO-arsi",
    account: "agenticrsi-commits",
    sharedAccount: false,
    capabilities: ["suprapre", "supraaud", "supraivv"],
    extraPaths: [],
    sensitivePaths: [],
  },
  {
    domain: "org",
    lane: "CEO-aimp",
    account: "arsi-aimp",
    sharedAccount: false,
    capabilities: [],
    extraPaths: ["docs/agentic-org/**", "docs/supra/**", "AGENTS.md"],
    sensitivePaths: [],
  },
];

/**
 * Duty roster — the existing lead/co-lead chain (docs/supra/
 * supraone.md §5), encoded once here so Policy Gate (ab) can
 * resolve today's approvers deterministically: anchor
 * 2026-12-14 lead is sequence[0], lead advances daily, co-lead 1
 * and 2 are next in sequence. Author excluded, skip to next.
 */
export interface DutyRoster {
  readonly anchorDate: string;
  readonly sequence: readonly string[];
}

export const DUTY_ROSTER: DutyRoster = {
  anchorDate: "2026-12-14",
  sequence: [
    "CLO-arsi",
    "CTO-mbshr",
    "CEO-aimp",
    "CDO-mha7",
    "CBO-mlops",
    "CAIO-quns",
    "CIO-prot",
    "COO-spr9",
    "CFO-qunso",
    "CPO-dhmp",
    "CISO-bhdm",
  ],
} as const;

/** Capability-definition markers for the one review-owner definition. */
export const REVIEW_OWNER_DEFINITION = {
  identity: { capability: "suprareg", domain: "review-owners" },
  operations: [],
  data: {
    entries: REVIEW_OWNERS,
    dutyRoster: DUTY_ROSTER,
    manualApprovalEnabled: MANUAL_APPROVAL_ENABLED,
  },
  ui: {},
  testInvariants: [
    "every domain has a distinct registered account",
    "every capability is claimed by exactly one domain",
  ],
} as const;
