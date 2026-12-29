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
}

export const REVIEW_OWNERS: readonly ReviewOwnerEntry[] = [
  {
    domain: "security",
    lane: "CISO-bhdm",
    account: "bdhmrs73",
    sharedAccount: false,
    capabilities: ["suprasec", "suprawho"],
    extraPaths: ["docs/agentic-org/ciso.md"],
  },
  {
    domain: "data",
    lane: "CDO-mha7",
    account: "mha786sh-droid",
    sharedAccount: false,
    capabilities: ["suprarec", "supratap", "suprakno", "supralin"],
    extraPaths: ["src/data/**", "src/data/drizzleSchema.ts", "drizzle.config.ts"],
  },
  {
    domain: "investment",
    lane: "CIO-prot",
    account: "bashree-sys",
    sharedAccount: false,
    capabilities: ["suprares", "supracap", "suprasim", "suprabox"],
    extraPaths: [],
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
  },
  {
    domain: "operations",
    lane: "COO-spr9",
    account: "coo-spr9",
    sharedAccount: false,
    capabilities: ["supradoc", "supratik", "supraexe", "suprasrv"],
    extraPaths: ["scripts/ci/**"],
  },
  {
    domain: "finance",
    lane: "CFO-qunso",
    account: "cfo-qunso",
    sharedAccount: false,
    capabilities: ["suprapay", "suprasub", "suprarev"],
    extraPaths: [],
  },
  {
    domain: "business",
    lane: "CBO-mlops",
    account: "mlops4openaimp-star",
    sharedAccount: false,
    capabilities: ["suprasku", "suprasoc", "supramkt"],
    extraPaths: [],
  },
  {
    domain: "experience",
    lane: "CPO-dhmp",
    account: "dhmprstw",
    sharedAccount: false,
    capabilities: ["supraexp"],
    extraPaths: [],
  },
  {
    domain: "ai",
    lane: "CAIO-quns",
    account: "qunsultant-dotcom",
    sharedAccount: false,
    capabilities: ["suprasyn", "suprarsi"],
    extraPaths: [],
  },
  {
    domain: "governance",
    lane: "CLO-arsi",
    account: "agenticrsi-commits",
    sharedAccount: false,
    capabilities: ["suprapre", "supraaud", "supraivv"],
    extraPaths: [],
  },
  {
    domain: "org",
    lane: "CEO-aimp",
    account: "arsi-aimp",
    sharedAccount: false,
    capabilities: [],
    extraPaths: ["docs/agentic-org/**", "docs/supra/**", "AGENTS.md"],
  },
];

/** Capability-definition markers for the one review-owner definition. */
export const REVIEW_OWNER_DEFINITION = {
  identity: { capability: "suprareg", domain: "review-owners" },
  operations: [],
  data: { entries: REVIEW_OWNERS },
  ui: {},
  testInvariants: [
    "every domain has a distinct registered account",
    "every capability is claimed by exactly one domain",
  ],
} as const;
