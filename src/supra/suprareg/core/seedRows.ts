/**
 * Issue #7654 — spine seed rows: the rows migrations used to
 * INSERT (0001/0002/0004 + recreate_seeds), now seed-file data
 * the one seeding mechanism smart-seeds. Migration is
 * DDL-only; these rows land only through seeding, verified by
 * count per area. Values copied verbatim from the retired
 * migration inserts (pristine state unchanged).
 */
import { DEFAULT_PROVIDER_SEEDS } from "@supra/tap/seeds";
import { DEFAULT_CAPABILITY_ROUTES } from "./capabilityRoutes";

export type SeedCell = string | number | null;

export interface SpineSeedArea {
  name: string;
  table: string;
  columns: readonly string[];
  /** Primary-key columns (smart-seeding row identity, #7827 item 5). */
  pk: readonly string[];
  /** Columns excluded from the content hash and from seed updates (timestamps). */
  volatileColumns?: readonly string[];
  rows: readonly (readonly SeedCell[])[];
}

const SCHEDULE_COLUMNS = [
  "id",
  "kind",
  "state",
  "callback",
  "operation",
  "definition_json",
  "owner_login",
  "provenance_json",
  "alarm_id",
  "paused_at",
  "created_at",
  "updated_at",
] as const;

const T0 = "2026-11-25T00:00:00.000Z";

export const SPINE_SEED_AREAS: readonly SpineSeedArea[] = [
  {
    name: "tenants",
    table: "tenants",
    pk: ["id"],
    columns: ["id", "kind", "display_name", "created_at"],
    rows: [
      ["iros", "real", "IROS", "2026-12-08T00:00:00.000Z"],
      ["primary", "real", "Primary", "2026-12-09T00:00:00.000Z"],
    ],
  },
  {
    name: "platforms",
    table: "platforms",
    pk: ["id"],
    columns: ["id", "display_name", "created_at"],
    rows: [
      ["supralab", "SupraLab", "2026-12-08T00:00:00.000Z"],
      ["cfagent", "cfagent", "2026-12-09T00:00:00.000Z"],
    ],
  },
  {
    name: "users",
    table: "users",
    pk: ["tenant_id", "user_login"],
    columns: ["tenant_id", "user_login", "internal_user_id", "display_name", "email", "created_at"],
    rows: [
      [
        "primary",
        "system",
        "system",
        "System (unattributed collection)",
        null,
        "2026-12-10T00:00:00.000Z",
      ],
      [
        "iros",
        "system",
        "system",
        "System (unattributed collection)",
        null,
        "2026-12-10T00:00:00.000Z",
      ],
    ],
  },
  {
    name: "referralRules",
    table: "agent_referral_rules",
    pk: ["id"],
    columns: ["id", "earn_amount_usd", "vesting_delay_ms", "redemption_scope", "updated_at_ms"],
    rows: [["default", 0.5, 604800000, "pay-per-run", 0]],
  },
  {
    name: "freeRunAllowances",
    table: "agent_free_run_allowances",
    pk: ["family"],
    columns: ["family", "runs", "updated_at_ms"],
    rows: [
      ["stock", 10, 0],
      ["goal", 10, 0],
      ["options", 10, 0],
      ["strategy", 10, 0],
    ],
  },
  {
    name: "approvedFreeQuotas",
    table: "agent_approved_free_quotas",
    pk: ["family"],
    columns: ["family", "cap_runs", "updated_at_ms", "updated_by"],
    rows: [
      ["stock", 10, 0, null],
      ["goal", 10, 0, null],
      ["options", 10, 0, null],
      ["strategy", 10, 0, null],
    ],
  },
  {
    name: "approvedFreeQuotaSettings",
    table: "agent_approved_free_quota_settings",
    pk: ["id"],
    columns: ["id", "window_kind", "at_limit_action", "updated_at_ms", "updated_by"],
    rows: [["default", "month", "upgrade_or_buy_credits", 0, null]],
  },
  {
    name: "products",
    table: "agent_products",
    pk: ["id"],
    columns: ["id", "name", "kind", "description", "created_at_ms", "updated_at_ms", "rank"],
    rows: [
      ["prod-per-run-stock", "stock", "per_run", null, 0, 0, null],
      ["prod-per-run-goal", "goal", "per_run", null, 0, 0, null],
      ["prod-per-run-options", "options", "per_run", null, 0, 0, null],
      ["prod-per-run-strategy", "strategy", "per_run", null, 0, 0, null],
      ["prod-free", "Free", "subscription", null, 0, 0, 1],
    ],
  },
  {
    name: "referralCodeRules",
    table: "agent_referral_code_rules",
    pk: ["id"],
    columns: [
      "id",
      "product_id",
      "issuer",
      "runs_per_code",
      "reusable",
      "expiry_days",
      "attribution_mode",
      "max_redemptions_per_code",
      "max_redemptions_per_login",
      "global_cap",
      "redemption_count",
      "active",
      "created_at_ms",
      "updated_at_ms",
    ],
    rows: ["stock", "goal", "options", "strategy"].map((family) => [
      `coderule-seed-prod-per-run-${family}`,
      `prod-per-run-${family}`,
      "platform_admin",
      5,
      0,
      30,
      "ledger",
      1,
      1,
      null,
      0,
      0,
      0,
      0,
    ]),
  },
  {
    name: "schedules",
    table: "unified_schedules",
    pk: ["id"],
    columns: SCHEDULE_COLUMNS,
    rows: [
      [
        "daily-qa-sweep",
        "goal",
        "active",
        null,
        "qa.run_sweep",
        '{"budgetCents":500,"cron":"0 6 * * *","enabled":true,"id":"daily-qa-sweep","name":"Daily QA sweep","operation":"qa.run_sweep"}',
        null,
        null,
        null,
        null,
        T0,
        T0,
      ],
      [
        "opportunity-hunt",
        "goal",
        "active",
        null,
        "search.opportunity_hunt",
        '{"budgetCents":1000,"cron":"0 7 * * *","enabled":true,"id":"opportunity-hunt","name":"Opportunity hunt","operation":"search.opportunity_hunt"}',
        null,
        null,
        null,
        null,
        T0,
        T0,
      ],
      [
        "daily-social-post",
        "goal",
        "paused",
        null,
        "social.publish",
        '{"budgetCents":1,"cron":"0 9 * * 1-5","enabled":false,"id":"daily-social-post","name":"Daily social post","operation":"social.publish","timeZone":"America/New_York"}',
        null,
        null,
        null,
        null,
        T0,
        T0,
      ],
      [
        "resource-daily-rollup",
        "goal",
        "active",
        null,
        "resource.rollup_daily",
        '{"budgetCents":1,"cron":"30 1 * * *","enabled":true,"id":"resource-daily-rollup","name":"SessionStore daily resource rollup","operation":"resource.rollup_daily","timeZone":"UTC"}',
        null,
        null,
        null,
        null,
        T0,
        T0,
      ],
      [
        "resource-cap-alert",
        "goal",
        "active",
        null,
        "resource.cap_alert",
        '{"budgetCents":1,"cron":"0 0 * * *","enabled":true,"id":"resource-cap-alert","name":"SessionStore 70% cap alert","operation":"resource.cap_alert","timeZone":"UTC"}',
        null,
        null,
        null,
        null,
        T0,
        T0,
      ],
      [
        "resource-dashboard-comparison",
        "goal",
        "active",
        null,
        "resource.dashboard_comparison",
        '{"budgetCents":1,"cron":"0 2 * * *","enabled":true,"id":"resource-dashboard-comparison","name":"SessionStore dashboard comparison","operation":"resource.dashboard_comparison","timeZone":"UTC"}',
        null,
        null,
        null,
        null,
        T0,
        T0,
      ],
      [
        "autopilot-monthly-evaluation",
        "goal",
        "active",
        null,
        "autopilot.evaluate",
        '{"budgetCents":1,"cron":"0 9 1 * *","enabled":true,"id":"autopilot-monthly-evaluation","name":"Autopilot monthly evaluation","operation":"autopilot.evaluate","timeZone":"UTC"}',
        null,
        null,
        null,
        null,
        T0,
        T0,
      ],
      [
        "36T9yF2WQ",
        "screen",
        "paused",
        "autonomousMarketScreen",
        null,
        '{"type":"cron","callback":"autonomousMarketScreen","payload":{"universe":"NASDAQ100","maxItems":100,"brokerId":"alpaca","dataProviderId":"alpaca","mode":"paper","environment":"paper","scheduleKind":"recurring","trigger":"scheduled"},"cron":"30 14 * * 1-5"}',
        null,
        '{"origin":"system","createdBy":"system","reason":"restore-7353","createdAt":"2026-12-07T00:00:00.000Z"}',
        null,
        "2026-12-07T00:00:00.000Z",
        "2026-12-07T00:00:00.000Z",
        "2026-12-07T00:00:00.000Z",
      ],
      [
        "token-renewal",
        "internal",
        "paused",
        "autoRenewETradeTokens",
        null,
        '{"type":"interval","intervalSeconds":2592000,"callback":"autoRenewETradeTokens"}',
        null,
        '{"origin":"system","createdBy":"system","reason":"token-renewal","createdAt":"2026-11-25T00:00:00.000Z"}',
        null,
        T0,
        T0,
        T0,
      ],
      [
        "retention",
        "internal",
        "paused",
        "retention",
        null,
        '{"type":"interval","intervalSeconds":2592000,"callback":"retention"}',
        null,
        '{"origin":"system","createdBy":"system","reason":"retention","createdAt":"2026-11-25T00:00:00.000Z"}',
        null,
        T0,
        T0,
        T0,
      ],
      [
        "nightly-research",
        "internal",
        "active",
        "runResearchSchedule",
        null,
        '{"type":"interval","intervalSeconds":86400,"callback":"runResearchSchedule"}',
        null,
        '{"origin":"system","createdBy":"system","reason":"nightly-research","createdAt":"2026-11-25T00:00:00.000Z"}',
        null,
        null,
        T0,
        T0,
      ],
      [
        "sweep-stale-async-jobs",
        "internal",
        "paused",
        "sweepStaleAsyncJobs",
        null,
        '{"type":"interval","intervalSeconds":2592000,"callback":"sweepStaleAsyncJobs"}',
        null,
        '{"origin":"system","createdBy":"system","reason":"sweep-stale-async-jobs","createdAt":"2026-11-25T00:00:00.000Z"}',
        null,
        T0,
        T0,
        T0,
      ],
      [
        "schedule-watchdog",
        "internal",
        "paused",
        "watchdogMissedSchedules",
        null,
        '{"type":"interval","intervalSeconds":2592000,"callback":"watchdogMissedSchedules"}',
        null,
        '{"origin":"system","createdBy":"system","reason":"schedule-watchdog","createdAt":"2026-11-25T00:00:00.000Z"}',
        null,
        T0,
        T0,
        T0,
      ],
    ],
  },
];

/** One live seed-area row with its one-table provenance. */
export interface SeedRowRecord {
  /** Row identity: PK cell values joined (smart-seeding id). */
  id: string;
  cells: readonly SeedCell[];
  seedHash: string | null;
  operatorModified: boolean;
}

/**
 * The seed row store port (#7827 item 5): smart-seeding reads/
 * writes against the same table operator rows live in —
 * list with provenance, put seed row + provenance, delete a
 * removed seed row, stamp provenance on a row another store
 * wrote (definitions). Count/insert remain for verification.
 */
export interface SeedRowStore {
  count(table: string): Promise<number>;
  insertRows(area: SpineSeedArea): Promise<void>;
  listSeedRows(area: SpineSeedArea): Promise<SeedRowRecord[]>;
  putSeedRow(
    area: SpineSeedArea,
    cells: readonly SeedCell[],
    hash: string,
    version: number,
  ): Promise<void>;
  deleteSeedRow(area: SpineSeedArea, id: string): Promise<void>;
  stampSeedProvenance(
    table: string,
    pkColumn: string,
    pkValue: string,
    hash: string,
    version: number,
  ): Promise<void>;
  listSeedProvenance(
    table: string,
    pkColumn: string,
  ): Promise<Array<{ id: string; seedHash: string | null; operatorModified: boolean }>>;
}

/** Row identity from PK cells (unit-separator joined). */
export function seedRowId(area: SpineSeedArea, cells: readonly SeedCell[]): string {
  return area.pk.map((col) => String(cells[area.columns.indexOf(col)] ?? "")).join("\u001f");
}

/**
 * Provider + capability-route seed areas as row areas (#7827
 * item 5): the same smart-seeding mechanism as spine areas,
 * one table each with provenance. Row data is derived from the
 * one canonical lists (SupraTap provider seeds, SupraReg
 * capability-route bindings) — never a second copy. Timestamps
 * are volatile: excluded from the content hash and preserved
 * on seed update, so operator enablement (which rewrites
 * enabled/updated_at) reads as drift and is preserved.
 */

export const PROVIDER_SEED_AREA: SpineSeedArea = {
  name: "providers",
  table: "agent_data_providers",
  pk: ["id"],
  volatileColumns: ["created_at", "updated_at"],
  columns: [
    "id",
    "adapter_kind",
    "lifecycle_state",
    "enabled",
    "precedence",
    "credential_ref",
    "config_json",
    "created_at",
    "updated_at",
  ],
  rows: DEFAULT_PROVIDER_SEEDS.map((seed) => [
    seed.id,
    seed.adapterKind,
    seed.lifecycleState ?? "registered",
    seed.enabled ? 1 : 0,
    seed.precedence,
    seed.credentialRef ?? null,
    JSON.stringify(seed.config ?? {}),
    T0,
    T0,
  ]),
};

export const CAPABILITY_ROUTE_SEED_AREA: SpineSeedArea = {
  name: "capabilityRoutes",
  table: "agent_data_provider_routes",
  pk: ["capability"],
  volatileColumns: ["created_at", "updated_at"],
  columns: [
    "capability",
    "primary_provider_id",
    "gap_fill_provider_id",
    "min_tier",
    "created_at",
    "updated_at",
  ],
  rows: DEFAULT_CAPABILITY_ROUTES.map((route) => [
    route.capability,
    route.primaryProviderId,
    route.gapFillProviderId ?? null,
    route.minTier ?? "freemium",
    T0,
    T0,
  ]),
};

/** Every row seed area smart seeding provisions, FK order. */
export const ALL_SEED_ROW_AREAS: readonly SpineSeedArea[] = [
  ...SPINE_SEED_AREAS,
  PROVIDER_SEED_AREA,
  CAPABILITY_ROUTE_SEED_AREA,
];
