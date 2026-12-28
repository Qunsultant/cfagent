# #6528 Phase 1 (Config: census + pins) — pin design

**Status as of promotion (2026-12-11):** design record, built. All three
pins landed (`tests/worker_var_count_6528.test.ts`,
`tests/universal_context_census_6528.test.ts`,
`tests/universal_resolver_census_6528.test.ts`) and are in `test:pins`; the
six survey documents landed in `docs/architecture/survey/`. The §5 open
reconciliation items were settled at seed time and are recorded in the pin
headers and `platform/6528-census-seed.md`: text vars 51 live / 53 keys (Phase 3
later moved them into the config file and the var pin now asserts the hard
cap, 1 live key); resolvers seeded at 596 (the pin scan found a fourth
interface declaration — neither 586 nor 587); distinct questions recorded as
the 285–320 range, never asserted exact; the 2 unitemized Tier A shapes
carried as a recorded allowance in the context pin. #6528 remains open and
owns any further census work. Design text below is the pre-build record.

Read-only research. Worktree: `~/workspace/universal-context-docs`, main `e5541ff`
(`test(6509)` tip; survey docs staged untracked). No repo files modified, no
branches/PRs/issues created. All live-issue reads via the public GitHub API,
2026-11-25.

**Status of the numbers:** a recount subagent is re-measuring the census
numbers on `e5541ff`. This design therefore takes every starting number as
**census-file data, not hardcoded literals** — the seed is re-derived on the
PR base, and the totals are derived from the baseline rows (the #3917 lesson,
§2.3). Where the sources disagree, the disagreement is flagged as an open
reconciliation item (§5) rather than silently picked.

---

## 1. #6491's pin design — exactly what it specifies

Source: live `GET /repos/Qunsultant/cfagent/issues/6491` (+ 3 comments),
2026-11-25. Title: *"[6487] Consolidate the Worker text vars into one JSON
config var (Free-plan cap 10055)"*. State: open. Parent: #6487 (deploy
incident, closed).

### 1.1 The evidence (body, "The evidence")

> Deploy error 10055, run 45546276362 (`Build & Deploy [PROD]`, step
> `Deploy Worker`): "This deployment includes 93 variables, which exceeds
> the Workers Free limit of 64 variables per Worker (secrets + text)."
> Inventory: **53 text vars in `wrangler.jsonc` + 40 synced Worker secrets
> = 93.** The cap counts vars + secrets together.

> Count reconciled (2026-11-25, on origin/main `91c018258`): the `vars`
> block holds **51 real vars + 2 `_comment_*` entries** (`_comment_wallet`,
> `_comment_stripe`) — those two are key-value pairs too, so they count as
> variables even though they are only documentation. 51 + 2 = 53.

Only 6 config vars are removable without changing behaviour (the two
`_comment_*` placeholders + 4 feature flags with no reader:
`FEATURE_GOAL_WORKFLOW`, `FEATURE_OPTIONS_SCREENER`, `FEATURE_SANDBOX`,
`FEATURE_WORKSPACE`).

### 1.2 The pin design (body, "The fix", item 4 — quoted verbatim)

> **Pin it:** a test that fails if the deployed var count (text vars +
> secrets, as counted by the deploy) exceeds the Free cap, and a test that
> the hydrated env matches the pre-consolidation values exactly (no setting
> changes value in the move).

That is two tests:

1. **Var-count test** — `deployed text vars + secrets ≤ 64` (the Free-plan
   cap), where "as counted by the deploy" means Cloudflare's count: every
   key in the `vars` block (including `_comment_*` documentation pairs) plus
   every synced secret.
2. **Hydration-fidelity test** — the hydrated `env` matches the
   pre-consolidation values exactly; no setting changes value in the move.

Live proof (body): "A deploy on `main` reaches Post-deploy QA (this is
#6487's acceptance); the var count is recorded on this issue (1 JSON var +
40 secrets = 41 < 64)."

### 1.3 What is reused here — and what is NOT

**Reused: only test (1), the var-count pin design.** #6528 states this
explicitly, and #6491's own fix is superseded:

- #6491's fix (consolidate the 53 text vars into ONE JSON config var +
  hydration code at the server entry) is **SUPERSEDED by the owner's fork
  decision (2026-11-25, config-file route)** — recorded in
  `docs/architecture/survey/platform/target-state-counts.md`: *"Design decided by the
  owner (2026-11-25): 'let's use json file as a context' — the config-file
  route. The JSON file (`environment.config.json`, extended) IS the context
  carrier… NOT the JSON-var packing."* #6528's Related section confirms:
  "#6491's own fix (JSON-var packing) is distinct and superseded by the
  owner's fork decision (config-file route, 2026-11-25)."
- Test (2), the hydration-fidelity test, belongs to the superseded fix
  (there is no hydration step on the file route — the file IS the context).
  It is **not** reused. Its replacement is Phase 3's move-values-into-the-
  file work, which must carry its own value-preservation check; that is out
  of scope for #6528.
- The comment-3 suggestion in #6491 (account investigation: `keep_vars:
  true` trap, `CONFIG` + `CF_DEPLOY_VERSION` budget of 42) is explicitly
  **"NOT a decided solution"** — do not implement it. But its `keep_vars`
  warning is a real mechanic the pin design must record (§3.3): deleting
  vars from `wrangler.jsonc` does **not** drop the deployed count while
  `keep_vars: true` is set.

### 1.4 The var inventory behind the pin (comment 7153092801, #6491)

53 text vars grouped: AI Search/knowledge 6, Copilot/agent/social 8, app
identity 1 (`APP_NAME`), polling/ticker/goals 10, agent model/wallet 4,
comment-only placeholders 2, IAAA/auth 8, commercial/features/workspace 14.
Direction recorded in the same comment (owner, 2026-11-25): **"ONE PLACE —
secrets and vars are read and injected into the app from one place only."**
Measured on origin/main: 725 direct `env.*` reads across 226 files in
`src/`, plus per-domain config modules in `src/config/`
(`environment.ts`, `featureFlags.ts`, `heartbeatWatchdog.ts`,
`chatNlqModes.ts`, …). (The 725-read figure is #6491's; #6528's read-site
inventory counts 32 direct `env.<VAR>` reads in 16 files for the 52 vars —
different scope, see §5.4.)

---

## 2. The shrink-only census-pin pattern (#3525 / #3759, as specified in #3786 Outcome §2)

### 2.1 What #3786 Outcome §2 actually specifies

Source: live `GET /repos/Qunsultant/cfagent/issues/3786` (open,
`lane:cdo-mha7`). Outcome §2:

> **A maintained census** of every exported resolver, classified (context
> family / config-mode family / pure normalizers / selectors / other), with
> per-row signature shape, sync/async + I/O locus, and fallback semantics —
> **pinned shrink-only like #3525/#3759, so a new nonconforming resolver or
> a new same-question duplicate requires a same-PR disposition.**

And its Test plan:

> Census pin test (fails on an unlisted new resolver, a new duplicate name
> answering a registered question, or class-count growth; mutation-checked
> by planting one of each).

#3786's Scope also states the disposition rule that #6528 inherits:
"Every excluded family is dispositioned in the census with a named reason
(per the scope-discipline rule, exclusions are census dispositions recorded
here, not follow-up notes)."

### 2.2 #3759: a specification precedent, NOT a landed pin — verified

**There is no #3759 pin test in the repo.** `grep -rn "3759"` over
`src tests docs scripts .github` returns exactly one hit, and it is a
hex-hash fragment in `tests/schema_component_orm_catalogue.test.ts:110`
(`"637596e68528288a21aa3b63d1194c3ceda5424eec6a78e23172dd4b19229ad2"`),
not an issue reference. No test file is named `*3759*`, and no test
mentions a hard-coded-schedules census.

#3759 itself (live read, open, `lane:cdo-mha7` — *"chore(scheduling):
hard-coded schedules census — make operational schedules configurable or
baselined, pinned shrink-only"*) specifies the pattern in words only:

> Every operationally significant schedule in the platform is either (a)
> configurable through the same stored-definition/config machinery the
> #3530 slice establishes, or (b) explicitly baselined as intentionally-
> fixed with a named reason (infrastructure ceiling, safety invariant), in
> **a shrink-only census pin like #3525's** — so a new hard-coded schedule
> cannot land silently…
>
> The census pin is shrink-only: **new hard-coded schedule literals require
> a same-PR disposition, exactly as brand rows do under #3525's pin.**

**Consequence for #6528:** the reusable *landed mechanics* come from #3525
(§2.3); #3759 and #3786 contribute only the *specification language*
(same-PR disposition, classified census, mutation-checking). Do not cite
#3759 as an existing test to copy.

### 2.3 The #3525 landed pattern — `tests/neutrality_census_3525.test.ts`

2,817 lines. The shrink-only provider-brand census pin (#3525 S6). Its
structure, in full:

**Header contract** (comment at the top of the file, paraphrased with its
operative sentences quoted):

> This pin re-runs that measurement over the same trees and holds the
> result SHRINK-ONLY against the baseline recorded below, seeded from main
> at 89f6df7 (2026-11-07, post-S1-S5…):
> - a file x term row that is NOT in the baseline fails;
> - a row whose matching-line count EXCEEDS its baseline count fails;
> - decreases and vanished rows pass — that is the shrink the programme
>   wants, and retiring a mention means lowering or removing its baseline
>   entry in the same PR.
>
> Adding or raising a baseline entry is a deliberate, reviewed act: it
> requires the new row's census disposition and reason, stated in the PR
> that does it.

> Hermeticity: the pin reads FILES only — never env, never the network,
> never git — so CI's injected ET_* variables cannot move it.

**Enumeration** — file walk + regex patterns, measured fresh on every run:

```ts
// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const TERM_PATTERNS: Array<[string, RegExp]> = [
  ["etrade", /etrade|e-trade|e\*trade/i],
  ["alpaca", /\balpaca\b/i],
  // … 16 terms total
];

const SCOPE_FILES: string[] = [];
function walk(dir: string): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name).replace(/\\/g, "/");
    if (entry.isDirectory()) walk(path);
    else SCOPE_FILES.push(path);
  }
}
walk("src");
walk("docs");
SCOPE_FILES.push("wrangler.jsonc", "README.md");
SCOPE_FILES.sort();

/** Measured rows: "file<TAB>term" -> matching-line count. */
function measure(): Map<string, number> { /* per-line regex counts; NUL-byte
  files in the first 8,000 bytes skipped as binary, mirroring git grep */ }
```

**Baseline storage — inline in the test file** (the repo-wide convention;
see §2.5):

```ts
const BASELINE: Array<[string, string, number]> = [
  // … ~1,400 rows, grouped by census disposition (PLATFORM / INTEGRATION /
  // HISTORICAL / NOT-PROVIDER / FALSE-POSITIVE), each addition annotated
  // with a dated "Baseline update (#NNNN, YYYY-MM-DD)" header comment
  // stating the disposition + reason + the totals movement, e.g.:
  // "Baseline update (#3782, 2026-11-08): … all dispositioned INTEGRATION
  // (naming the provider is their job): 3 new rows … and 10 raises …
  // Seed pin totals move 1095/8533 -> 1098/8568."
  ["src/client/mcpEndpointsData.deprecated.ts", "etrade", 53],
  // …
];

const BASELINE_MAP = new Map(BASELINE.map(([f, t, c]) => [`${f}\t${t}`, c]));
const PLATFORM_KEYS = new Set(
  BASELINE.slice(0, 188).map(([f, t]) => `${f}\t${t}`),
);
// #3917: derived, not a hand-maintained literal — the platform slice is the
// first 188 rows, so its total follows from them.
const PLATFORM_BASELINE_TOTAL = BASELINE.slice(0, 188).reduce((sum, [, , count]) => sum + count, 0);
```

**Assertions + failure messages** (verbatim — these are the wordings to
imitate):

```ts
describe("#3525 S6 shrink-only provider-brand census pin", () => {
  const measured = measure();

  it("the measurement actually ran (walk found the census population)", () => {
    expect(measured.size).toBeGreaterThan(500);
    let total = 0;
    for (const n of measured.values()) total += n;
    expect(total).toBeGreaterThan(5000);
  });

  it("no provider-brand row exists outside the baseline", () => {
    const offenders = [...measured.keys()].filter((k) => !BASELINE_MAP.has(k));
    expect(
      offenders,
      "new file x term rows must be neutralized, or baselined with a census disposition + reason in the same PR",
    ).toEqual([]);
  });

  it("no row's count exceeds its baseline count (shrink-only)", () => {
    const offenders: string[] = [];
    for (const [key, n] of measured) {
      const base = BASELINE_MAP.get(key);
      if (base !== undefined && n > base) offenders.push(`${key.replaceAll("\t", " / ")}: ${base} -> ${n}`);
    }
    expect(
      offenders,
      "counts may only shrink; a raise needs a disposition + reason in the same PR",
    ).toEqual([]);
  });

  it("the PLATFORM population only shrinks (programme headline)", () => {
    let total = 0;
    for (const [key, n] of measured) if (PLATFORM_KEYS.has(key)) total += n;
    expect(total).toBeLessThanOrEqual(PLATFORM_BASELINE_TOTAL);
  });

  it("the baseline is a well-formed seed: unique rows, every count positive (#3917)", () => {
    // #3917: the row total and the line total are NOT pinned as literals. They
    // moved on every additive slice and each bump broke every open PR. What
    // must hold is the shape: no duplicate file×term row, no zero/negative
    // count, and (elsewhere) every measured row present in this table.
    const keys = BASELINE.map(([file, term]) => `${file}\t${term}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const [file, term, count] of BASELINE) {
      expect(count, `${file} / ${term}`).toBeGreaterThan(0);
    }
    expect(BASELINE.length).toBeGreaterThan(1000);
  });
});
```

Pattern, distilled:

1. **Re-measure from source on every run** (walk + patterns), never trust a
   stored count.
2. **Baseline is an inline array in the test file**, grouped by disposition,
   each row `[file, key, count]` (+ disposition column where used, §2.4).
3. **Three failure modes**: unlisted row; count above baseline (shrink-only);
   headline-population total above its derived baseline total.
4. **A sanity `it`** proving the measurement actually ran (population
   floor), so a broken walk fails loudly instead of passing vacuously.
5. **A baseline well-formedness `it`** (unique keys, positive counts) — and
   per #3917, **totals are derived from the rows, never pinned as
   literals**, because a literal total breaks every open PR on each
   additive slice.
6. **Baseline updates are dated header comments** naming the issue, the
   disposition + reason, and the totals movement — the audit trail lives in
   the file.
7. **Hermetic**: files only; never env, network, or git.

### 2.4 The closest analog: `tests/platform_context_census_6151.test.ts`

173 lines — the per-concern-resolver census pin (#6151 item 7). This is the
pattern the #6528 pins should copy most closely, because it pins
*definitions-by-name* (not line counts) with a disposition column, exactly
what the context/resolver censuses need:

```ts
// @vitest-environment node
/**
 * #6151 item 7 — the per-concern-resolver census pin …
 * This pin re-runs that measurement over src/ and holds the
 * result SHRINK-ONLY against the baseline recorded below,
 * seeded from main at 587518809 (2026-11-23, slice 0):
 *  - a file x resolver row that is NOT in the baseline fails;
 *  - a row whose matching-call count EXCEEDS its baseline
 *    count fails;
 *  - decreases and vanished rows pass — that is the shrink the
 *    programme wants, and retiring a direct call means
 *    lowering or removing its baseline entry in the same PR.
 * Adding or raising a baseline entry is a deliberate, reviewed
 * act: it requires the new row's census disposition and reason,
 * stated in the PR that does it.
 * Counting rules (the durable lessons):
 * - // line comments and block comments are stripped before
 *   counting — a counted literal inside a comment is not a
 *   call.
 * - `export [async] function <name>(` definition lines are
 *   excluded — defining a resolver is not calling it.
 * - The pin reads FILES only — never env, never the network,
 *   never git. Scope is src/ (.ts/.tsx); tests/ is out of
 *   scope (mocks legitimately name the resolvers there).
 */
type Disposition = "INTEGRATION" | "INTERNAL" | "RESOLVER";

/** [file, resolver, count, disposition] — shrink-only baseline. */
const BASELINE: Array<[string, string, number, Disposition]> = [
  ["src/agents/routes/brokerOrders.ts", "resolveTenantBroker", 5, "INTEGRATION"],
  // …
];

function stripComments(text: string): string { /* block + line comments, URL-aware */ }

function isDefinition(line: string, name: string): boolean {
  return new RegExp(`^\\s*export\\s+(async\\s+)?function\\s+${name}\\s*\\(`).test(line);
}

function countCalls(text: string, name: string): number { /* … */ }

describe("per-concern resolver census (#6151 item 7)", () => {
  it("holds direct per-concern resolver calls shrink-only", () => {
    // … walk("src"), per-file per-name count vs baseline …
    // violations collected, then:
    //   `${file} calls ${name} ${count} time(s) but has no baseline row — ` +
    //     `consume resolvePlatformContext instead, or add a reviewed baseline entry`
    //   `${file} calls ${name} ${count} time(s), above its baseline of ${allowed} — ` +
    //     `consume resolvePlatformContext instead, or raise the baseline in a reviewed PR`
    expect(violations).toEqual([]);
  });
});
```

Note the failure-message shape to copy: **what is wrong + the named
disposition path** ("consume X instead, or add/raise a reviewed baseline
entry"). #6528 requires exactly this: the message must name the disposition
path (reuse the existing one, or record the new question in the census).

### 2.5 Baseline storage: inline in the test file (repo precedent)

**No pin test in the repo reads an external census file.** A grep over
`tests/*.test.ts` for census-JSON / fixtures-census reads returns nothing.
Every census pin stores its baseline as an inline array in the test file:
`neutrality_census_3525.test.ts` (2,817 lines),
`thin_router_inventory.test.ts` (1,629 lines),
`global_dd_census_2356.test.ts` (1,532 lines),
`platform_context_census_6151.test.ts` (173 lines, also has a client twin
`platform_context_client_census_6151.test.ts`, 139 lines),
`orchestrator_class_inventory.test.ts` (610 lines).

**Recommendation:** follow the precedent — the "census file" #6528 names
is the pin test file itself, whose `BASELINE` array + header comment
(counting rule, seed base, dispositions) is the machine-readable census.
The human-readable census is the survey docs in `docs/architecture/survey/`
(`platform/context-survey-rca-plan.md` §1 tables; `platform/resolvers-and-issues-survey.md`
§3 list; `deprecations/copies-and-overlaps.md` §0/§2), which the PR also lands. A
separate census JSON read by the test would be a **new mechanism with no
repo precedent** and needs a reuse-first justification if the builder
prefers it; the default is inline.

### 2.6 The governing rule — gitops §7, "The pin rule"

`docs/agents/gitops.md` §7 (quoted/paraphrased — rules 1–3 verbatim in
substance):

1. **Same PR.** "A change that alters a pinned surface MUST update the
   corresponding pin in the same pull request… A pin updated later, in a
   cleanup PR, means the surface changed unpinned — that gap is where drift
   accumulates."
2. **No red pins merge.** "A pull request MUST NOT merge while any pin
   fails, whether the pin guards its own surface or another one. A pin red
   on `main` is a stop-the-line event under §10."
3. **Scope pins narrowly.** "A pin MUST assert the facts it exists to
   protect and no more. An over-broad pin… false-fires on legitimate
   parallel change and teaches everyone to ignore pins. When a pin
   false-fires, narrow it in the same PR that reveals it."
4. **New surfaces get pins.** "Introducing a new shared surface… without a
   pin requires an explicit note in the PR body saying why."
5. **Latest is owned, never scattered** (migration registry; not directly
   relevant here).

Rule 2 is load-bearing for the var pin — see §4.1, which flags a genuine
conflict (a hard ≤64 assertion is red on main until Phase 3).

---

## 3. Var / secrets counting mechanics

### 3.1 Text vars in `wrangler.jsonc` — measured on `e5541ff`

The `vars` block starts at line 297 (`"vars": {`). Counted by
comment-aware brace matching + `^\s*"([^"]+)"\s*:` key extraction:

- **Total keys in the `vars` block: 53**
- **Real vars: 51**; **`_comment_*` keys: 2** (`_comment_wallet`,
  `_comment_stripe`)

The 53 keys, alphabetically (this is the list the pin's baseline seeds
from):

```
AGENT_CAPABILITIES_DISABLED, AGENT_CONFIG_PINS, AI_MODEL,
AI_SEARCH_CACHE_MAX_ENTRIES, AI_SEARCH_CACHE_TTL_MS,
AI_SEARCH_CORPUS_INDEXING_ENABLED, AI_SEARCH_INSTANCE,
AI_SEARCH_REPORT_INDEXING_ENABLED, APP_NAME, CF_DEPLOY_VERSION,
CF_WALLET_FACILITATOR, CF_WALLET_NETWORK, CHAT_AUTO_REFRESH_FLOOR_S,
CHAT_NLQ_MODE, COMMERCIAL_STORE_OPERATORS, COPILOT_CHANNELS,
COPILOT_VOICE_BACKEND, FEATURE_GOAL_WORKFLOW, FEATURE_MONETIZATION,
FEATURE_OPTIONS_SCREENER, FEATURE_PAYMENT_ASSURANCE, FEATURE_SANDBOX,
FEATURE_SCREENER, FEATURE_WORKSPACE, GOAL_TRACK_DEADLINE_MS,
GOAL_TRACK_POLL_MS, IAAA_BOOTSTRAP_ADMINS, IAAA_ENABLED_PROVIDERS,
IAAA_GRANT_DEFAULT_EXPIRY_DAYS, IAAA_MEMBERSHIP_INDEX_REPAIR_MODE,
IAAA_PDP_ENABLED, IAAA_STALE_CLEANUP_MODE, IAAA_WIRED_FRESHNESS_MS,
IAAA_WIRING_ENABLED, KNOWLEDGE_SERVING_ENABLED, MAS_MAX_STEPS,
OPTIONS_FLOWS_POLL_MS, OPTIONS_LATEST_POLL_MS, QUOTES_REST_FALLBACK_MS,
QUOTES_WS_RECONNECT_BASE_MS, QUOTES_WS_RECONNECT_CAP_MS,
SCREENER_ND_MODE, SERVICE_USER_LOGIN, SOCIAL_AUTONOMOUS_CHANNELS,
SOCIAL_LIVE_PUBLISHING, SOCIAL_POSTING_ENABLED,
STOCK_COPILOT_AROUND_THE_CLOCK, STOCK_COPILOT_PAPER_ENABLED,
TICKER_PUSH_INTERVAL_S, TICKER_PUSH_STALE_AFTER_INTERVALS,
WORKSPACE_ROOT, _comment_stripe, _comment_wallet
```

**Counting rule for the pin (must be stated in the file):** count **every
key** in the `vars` block, including `_comment_*` and `CF_DEPLOY_VERSION`.
Cloudflare counts every key-value pair — #6491 proved the two `_comment_*`
entries count ("those two are key-value pairs too, so they count as
variables even though they are only documentation"). `CF_DEPLOY_VERSION`
is a real deployed var (the deploy step `sed`-replaces its
`<DEPLOY_VERSION>` placeholder; `hostVersionFromEnv` reads
`env.CF_DEPLOY_VERSION`) — excluding it would under-count the deploy by
one. The pin must parse JSONC (strip `//` and `/* */` comments, then
`JSON.parse`); a naive `JSON.parse` of the raw file fails on comments, and
a line-grep would miss multi-line values.

**Discrepancy — 52 vs 53 (§5.1):** #6528 says "Today: 52 + 40 = 92";
#6491 (on `91c018258`) says 53 + 40 = 93; this recount on `e5541ff` says
**53**. The `3e516f1c` base #6528 cites is **not present in this worktree**
(`git cat-file -t 3e516f1c` → "Not a valid object name"), so the 52 cannot
be verified here. Leading hypothesis: #6528 excludes `CF_DEPLOY_VERSION`
(the deploy-injected placeholder) from "settings". The pin must re-derive
the starting number on the PR base and record which rule it used.

### 3.2 Secrets — where the 40 comes from, and why the repo cannot count it

Secrets are **not in the repo** (by design — set outside the repo via
dashboard / CI sync, never in the file). They reach the Worker through the
`sync-secrets` job in `.github/workflows/deploy.yml` (job at line 182;
`runs-on: ubuntu-24.04`, `needs: [load-environment, deploy]`,
`continue-on-error: true`, non-blocking by design).

Counting the `require_secret` / `optional_secret` calls in that job:

| Step | Worker secret names written |
|---|---|
| Core | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `APP_BASE_URL`, `SESSION_SECRET`, `CFPAY_OUTBOUND_TOKEN`, `DASHBOARD_API_KEY_IS_A2A_TOKEN`, `SCREENER_SLACK_CHANNEL`, `SCREENER_EMAIL_TO`, `CHANNEL_EMAIL_PRINCIPALS`, `THINK_WEBHOOK_SECRET`, `SLACK_APP_ID`, `SLACK_APP_TOKEN`, `SLACK_BOT_TOKEN`, `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`, `SLACK_VERIFICATION_TOKEN`, `SLACK_WEBHOOK_URL`, `SLACK_CHANNEL`, `GRAFANA_CLOUD_API_KEY` (20) |
| E*TRADE | `ET_API_KEY`, `ET_PROD_API_KEY` **or** `ET_SANDBOX_API_KEY` (env-dependent), `ET_API_SECRET`, `ET_PROD_API_SECRET` **or** `ET_SANDBOX_API_SECRET`, `ET_BASE_URL`, `APP_ENV` (6 written per deploy) |
| Alpaca (7) | `ALPACA_LIVE_API_KEY`, `ALPACA_LIVE_SECRET_KEY`, `ALPACA_LIVE_URL`, `ALPACA_MARKET_URL`, `ALPACA_PAPER_API_KEY`, `ALPACA_PAPER_SECRET_KEY`, `ALPACA_PAPER_URL` |
| Public.com (2) | `PUBLIC_API_KEY`, `PUBLIC_LIVE_URL` |
| Payment gateways (11) | `STRIPE_SECRET_KEY`, `STRIPE_TEST_SECRET_KEY`, `STRIPE_LIVE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_ENVIRONMENT`, `LEMONSQUEEZY_API_KEY`, `LEMONSQUEEZY_STORE_ID`, `LEMONSQUEEZY_WEBHOOK_SECRET`, `MPP_SECRET_KEY` |
| Google OAuth (2) | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Threads (1) | `THREADS_ACCESS_TOKEN` |
| **Distinct names in the workflow** | **51** (21 `require_secret` + 30 `optional_secret`) |

Per-deploy maximum written: **49** (the PROD/SANDBOX pairs are mutually
exclusive — only one of each pair is written per environment).

**The deployed count is 40, not 49.** The 40 comes from the Cloudflare
deploy error itself (error 10055, run 45546276362: 93 total − 53 vars = 40
secrets). Why fewer than 49: `optional_secret` **skips an absent value**
(`scripts/supraops/put-secret.sh`: "push when configured, report when absent" —
it warns and skips, never fails), so optional secrets whose GitHub secret
is unset are never written to the Worker; and some `require_secret` names
are aliases/fallbacks of one another (e.g. `GH_CLIENT_ID` /
`GITHUB_CLIENT_ID`). The 40 is therefore a **deployed measurement, not a
repo-derivable count** — no test can read it from the repo, and no test may
read secret *values*.

### 3.3 Recommendation (var pin mechanics)

- **Text vars: counted from the repo** — the pin parses `wrangler.jsonc`
  (comment-stripped) and counts `Object.keys(vars)`. Exact, hermetic,
  re-measured every run.
- **Secrets: a recorded count in the pin file** — `RECORDED_SECRETS_COUNT
  = 40`, with a provenance comment (Cloudflare error 10055, run
  45546276362; workflow writes at most 49 distinct names,
  `.github/workflows/deploy.yml` `sync-secrets` job; the 40 is the deployed
  count, re-verify against the deploy error / Cloudflare dashboard whenever
  a secret is added or removed). The pin asserts `textVars +
  RECORDED_SECRETS_COUNT` against the ceiling (§4.1). If the recorded
  count drifts from reality, the deploy error — not the pin — is the
  detector; the pin's job is to stop the *in-repo* side growing.
- **Also pin the var list by name** (baseline of the 53 keys): a new var
  key fails unless dispositioned in the same PR (reuse an existing var /
  move the setting into `environment.config.json` / record it in the
  baseline with a reason). A pure total-count assertion would let a PR swap
  one var for another silently.
- **Record the `keep_vars: true` trap in the pin header** (`wrangler.jsonc:14`,
  with the #4708 comment): the pin measures the **file**; the deployed
  count only drops when vars are removed out-of-band (dashboard / API, or
  one `keep_vars: false` deploy — the #6491 comment-3 warning). File-count
  green ≠ deployed-count green; live proof remains a deploy reaching
  Post-deploy QA (#6491's acceptance).

---

## 4. The three proposed pin designs

Common to all three (repo test conventions, §6):

- Location: `tests/` at the repo root (there is no `tests/pins/`
  directory — pin tests live flat in `tests/`).
- Header: `// @vitest-environment node`; imports `node:fs` (`readdirSync`,
  `readFileSync`), `node:path`, and `{ describe, expect, it }` from
  `"vitest"`.
- Paths are relative to the repo root (vitest runs from the root; the pins
  walk `"src"`, `"docs"`, and read `"wrangler.jsonc"` by relative path).
- Hermetic: files only — never env, network, or git.
- Each PR that adds a pin **adds its file to the `test:pins` script in
  `package.json` in the same PR** (gitops §7 rule 1); CI runs
  `npm run test:pins` (`.github/workflows/ci.yml:194`), Tier 1 runs it
  (`scripts/supraops/verify/verify-tier1.sh:152`), and `scripts/supraops/verify/verify-before-merge.sh:43`
  runs it.
- Each pin is **mutation-checked scratch-only** before landing (plant one
  unrecorded definition → red; revert the plant), per #6528's acceptance
  criteria — the scratch check is not landed.

### 4.1 Pin 1 — var-count pin

**File:** `tests/worker_var_count_6528.test.ts` (naming follows the
established `<subject>_<issue>.test.ts` convention, e.g.
`neutrality_census_3525.test.ts`,
`platform_context_census_6151.test.ts`, `d1_transaction_pin_4937.test.ts`).

**What it enumerates:**

- The `vars` block of `wrangler.jsonc`, parsed comment-stripped
  (`JSON.parse` after removing `//` and `/* */` comments): the list of
  keys + `textVarCount = keys.length`. Seed: **53 keys** (51 real + 2
  `_comment_*`) on `e5541ff` — re-derive on the PR base; see §5.1.
- The recorded secrets count (`RECORDED_SECRETS_COUNT = 40`, provenance
  per §3.2) — data in the file, not measured.

**Exact assertions:**

```ts
// Seed (re-derive on the PR base; do NOT copy the 3e516f1c survey number):
//   text vars in wrangler.jsonc `vars` block + recorded Worker secrets.
//   FREE_PLAN_VAR_CAP = 64 (Cloudflare Workers Free limit, error 10055).
//   RECORDED_SECRETS_COUNT = 40 (deployed count per error 10055, run
//   45546276362; workflow max is 49 distinct names — see §3.2).

it("no unlisted text var exists in wrangler.jsonc", () => {
  // measured keys ⊆ VAR_BASELINE (keyed by name); offenders listed.
  // Failure message (verbatim):
  // "new Worker text var(s) <names> must reuse an existing var, move the
  //  setting into environment.config.json (Phase 3), or be baselined with
  //  a census disposition + reason in the same PR — see #6528"
});

it("the deployed var total only shrinks (shrink-only ceiling)", () => {
  // textVarCount + RECORDED_SECRETS_COUNT <= CEILING, where CEILING is
  // the total measured at seed time (92 or 93 on the PR base — re-derive;
  // see §5.1). Decreases pass.
  // Failure message (verbatim):
  // "deployed var total <n> exceeds the seeded ceiling <ceiling> (text
  //  vars <t> + recorded secrets <s>): remove a var, or move the setting
  //  into environment.config.json (Phase 3, #6528)"
});

it("the Free-plan cap is recorded as the target", () => {
  // FREE_PLAN_VAR_CAP === 64, and the header records that the hard
  // ≤64 assertion lands with the Phase 3 PR that moves vars into the
  // file (see the red-on-landing note below). This `it` asserts the
  // constant, not the total.
});

it("the var baseline is well-formed (unique keys)", () => {
  // no duplicate keys; every key a non-empty string.
});
```

**The red-on-landing problem — flagged, not hidden.** A hard assertion
`textVars + secrets ≤ 64` is **red on main at landing** (92/93 > 64) and
stays red until Phase 3 moves the vars into the file. That conflicts with
gitops §7 rule 2 ("No red pins merge") and §10 (a red pin on main is a
stop-the-line event). Two options; the design recommends **A**:

- **A (recommended): ceiling pin now, hard cap in Phase 3.** Land the
  shrink-only ceiling above (`≤` seed total, only shrinks). The hard
  `≤ 64` assertion replaces the ceiling in the Phase 3 PR that moves the
  vars into `environment.config.json` — the PR that can actually turn it
  green. The ceiling pin still does the job #6528 needs now: no PR can
  grow the count silently while the program runs.
- **B: hard ≤64 now.** Only with an **explicit owner ruling** exempting
  this one pin from §7 rule 2 / §10 until Phase 3 lands — otherwise every
  merge in the repo blocks on a red pin the moment this lands. Do not land
  B silently.

Either way the PR body must state which option was taken and why.

### 4.2 Pin 2 — context census pin

**File:** `tests/universal_context_census_6528.test.ts`.

**Counting rule (from `docs/architecture/survey/platform/context-survey-rca-plan.md`
§0 — quoted):**

> A definition is a named `type`/`interface` whose name contains
> `Context`, or a named config/port/file-backed object that functions as
> one (`Env`, `ResolvedEnvironment`, `EtapiConfig`, `OtelFileConfig`,
> `FeatureFlagPort`, `PriceCatalogue`, the 25 `*Modes` families). A usage
> is not a definition. A structural mirror counts as its own definition
> (it is a separate declaration that can drift). Inputs/results
> (`Resolve*Input`, `*Result` unions, `*DenyCode` unions) are counted
> only where listed in the services/security rows; elsewhere they are
> excluded. `environment.config.json` and wrangler vars+bindings count as
> one entry each in the 77.

**What it enumerates** (scope `src/` + `src/client`, `.ts`/`.tsx`):

- Named `type`/`interface` declarations whose name contains `Context`,
  anchored (`^\s*(export\s+)?(interface|type)\s+(\w*Context\w*)\b`),
  comment-stripped (the #6151 `stripComments` precedent). **Keyed by
  `(file, name)`, not by name alone** — the 6 `ScreenerExecutionContext`
  definitions (1 canonical + 5 mirrors) share one name and are 6 rows.
- The named non-`Context` entries from §0 as explicit census rows
  (`Env`, `ResolvedEnvironment`, `EtapiConfig` + 16 sub-interfaces,
  `OtelFileConfig`, `FeatureFlagPort`, `PriceCatalogue`, the 25 `*Modes`
  families, `environment.config.json` as one entry, wrangler vars+bindings
  as one entry). These cannot be found by the `*Context` regex; the pin
  checks each listed row still exists at its recorded file (and fails if a
  listed row vanishes without a same-PR baseline update, so silent
  deletion is caught too — the shrink direction still needs the row
  removed deliberately).
- `tests/` scanned separately: **test-only count must be 0** (survey §0:
  "Tests import production types; they define no `*Context` type"). Any
  `*Context` definition under `tests/` fails.
- Platform-provided types recorded as a separate, non-shrinking section:
  **3 types, 5 receipt sites** (Workers `ExecutionContext`, received at
  `scheduled`/`queue`/`email`; `DurableObjectState`; Agents-SDK
  `AgentContext`) — asserted present, never counted in the 209.

**Seed numbers (as census-file data, re-derived on the PR base):**
app-created **209** (207 itemized + 2 unitemized Tier A shapes — the seed
must itemize all 209; the 2 unitemized companions are a known gap to close
during seeding, not to carry forward as "unknown"), platform-provided 3
types / 5 receipt sites, test-only 0. Kind split at seed: DI bags 82
(26 orchestrator ports + 56 route shapes + 1 alias), config/env objects
77, execution/identity 17, security 21, MCP 2, services inputs/results 2,
client React contexts 3, client data shapes 5.

**Exact assertions:**

```ts
// BASELINE: Array<[file, name, kind, disposition]> — kind in
// {"execution-identity","di-ports","route","security","mcp",
//  "services-io","config-env","client-react","client-data",
//  "platform-provided","non-context-entry"}; disposition in
// {"CANONICAL","MIRROR","REUSE","RETIRED-IN-PROGRAM", ...} per census.

it("the measurement actually ran", () => {
  // measured app-created definitions > 150 (floor well below the seed,
  // so a broken walk fails loudly — the #3525 sanity-`it` pattern).
});

it("no *Context definition exists outside the baseline", () => {
  // offenders keyed "file / name"; expect(offenders, failure message).toEqual([])
  // Failure message (verbatim):
  // "new *Context definition(s) <file / name> must reuse the existing
  //  context for the question, or be recorded in the census with a
  //  disposition + reason in the same PR — see #6528 and
  //  docs/architecture/survey/platform/context-survey-rca-plan.md §0"
});

it("the app-created context count only shrinks", () => {
  // measured app-created total <= derived baseline total
  // (BASELINE app-created rows, counted — never a literal, per #3917).
  // Failure message (verbatim):
  // "context count <n> exceeds the baselined <m>: retire a mirror or
  //  record the new definition in the census with a disposition + reason
  //  in the same PR — see #6528"
});

it("no test-only *Context definition exists", () => {
  // tests/ scan finds 0 definitions.
  // Failure message: "test-only *Context definition(s) <file / name>:
  //  tests must import production types, not define contexts — see #6528"
});

it("the platform-provided section is intact (3 types, 5 receipt sites)", () => {
  // the 3 platform types are still received at their 5 sites.
});

it("the baseline is well-formed (unique file/name rows)", () => {
  // no duplicate (file, name); every kind/disposition from the enums.
});
```

**Why a pure regex cannot reproduce 209 — stated so the builder does not
try:** a rough anchored grep on `e5541ff` finds ~250 `*Context`
declaration lines / 204 unique names in `src/`. The survey's 209 is 204
unique names **plus** mirrors counted per-definition (6
`ScreenerExecutionContext` rows share one name) **plus** the non-`Context`
entries (Env, `*Modes` families, JSON files) **minus** exclusions (inline
shadows, unlisted `Resolve*Input`/`*Result` types). The pin's authority is
therefore the **census list checked against the enumeration**, not the raw
regex count: the regex finds candidates; the baseline decides them. (The
recount subagent's re-measurement on `e5541ff` is the seed; my rough grep
is a sanity check only.)

### 4.3 Pin 3 — resolver census pin

**File:** `tests/universal_resolver_census_6528.test.ts`.

**Counting rule (from `docs/architecture/survey/platform/resolvers-and-issues-survey.md`
§1 + §4 — quoted):**

> A **resolver** is a function named `resolve*`, a `create*Resolver`
> factory, or a `*Resolver` type/class/object, that turns raw inputs (env
> vars, config files, headers, ids, names, stored settings) into a
> resolved/validated value or object — i.e. it applies a **priority
> cascade, lookup, validation, or defaulting** and returns a typed result.
> Definitions were counted, not usages. Overload signatures were collapsed
> to one resolver.
>
> **Line drawn:** counted — a function that applies a fallback chain (env
> > file > builtin), validates against an allow-list, or maps a raw
> string/id to a typed object/enum with a default. **Not counted** — plain
> getters with no fallback/validation, pure string parsers, and generic
> DI-container `resolve(name)` methods.
>
> **Borderline, disclosed:** `const resolveX = deps.x ?? default`
> DI-fallback bindings — 3 of these in `src/observability/otelAlerting.ts`
> *are* in the count … while 4 same-shaped bindings are *not*. So the
> headline is **±4–6** depending on where you put that boundary.

§4 exclusions (quoted in substance): aliases (2 — `resolveTradeEnvironmentFromSettings`,
`resolveCanonicalWorkspacePath`) and re-exports are not independent
resolvers; generic `resolve()` methods (8, name exactly `resolve`) are not
`resolve*`; tests-only resolvers (7 named) are excluded; `scripts/` has
only `resolveBase` (excluded, CI lint helper); `EmailResolver` (from
`"agents/email"`) has no definition under `src/` and is not counted.

**What it enumerates** (scope `src/`, `.ts`/`.tsx`, comment-stripped,
anchored definition patterns — the #6151 `isDefinition` precedent,
extended to the four definition shapes):

| Shape | Anchored pattern (per line, after comment-strip) | Seed |
|---|---|---|
| Standalone `resolve*` functions, exported + file-local, overload-collapsed | `^\s*(export\s+)?(async\s+)?function\s+resolve\w+\s*(<[^>]*>)?\s*\(` | 557 total standalone (423 exported, 134 file-local; incl. 5 `create*Resolver` factories, 6 `*OrThrow` wrappers) |
| `resolve*` const arrows | `^\s*(export\s+)?const\s+resolve\w+\s*[:=]` (definition line only; the survey verified each by reading the body — grep alone was not proof) | (in the 557) |
| `resolve*` class methods (implementations) | `^\s*(private\s+)?(async\s+)?resolve\w+\s*\(` inside a class body | 17 |
| `*Resolver` type/interface definitions | `^\s*(export\s+)?(interface\|type)\s+\w*Resolver\b` | 9 |
| `resolve*` interface method declarations (contracts only) | `resolve\w+\s*\(` in an interface body | 3 |

**Seed total: 586 or 587 — see §5.2 (unresolved ±1).** The survey's §1
total is **586** (557 + 17 + 9 + 3); `deprecations/copies-and-overlaps.md` and the
#6528 title say **587**. The recount must settle it on the PR base; the
pin seeds from whichever the recount proves. Distinct questions **≈306**
(range ≈285–320, central estimate — `deprecations/copies-and-overlaps.md` §5: "an
estimate, not a recount") are recorded as census data with the range, and
**must NOT be asserted as an exact number**; the lossless check is that
every definition maps to a question (281 copies = definitions − questions).

**Exact assertions:**

```ts
// BASELINE: Array<[file, name, kind, question, disposition]> — kind in
// {"standalone","class-method","resolver-type","interface-method"};
// question is the distinct-question key (or "" where unmapped at seed —
// every "" is a seed gap to close, not a permanent state); disposition in
// {"CANONICAL","DUPLICATE-OF:<name>","FAMILY-PATTERN","BORDERLINE", ...}.

it("the measurement actually ran", () => {
  // measured definitions > 400 (floor; the #3525 sanity-`it` pattern).
});

it("no resolve* definition exists outside the baseline", () => {
  // offenders keyed "file / name / kind"; expect(offenders, message).toEqual([])
  // Failure message (verbatim):
  // "new resolve* definition(s) <file / name> must reuse the existing
  //  resolver for the question, or record the new question in the census
  //  with a disposition + reason in the same PR — see #6528 and
  //  docs/architecture/survey/platform/resolvers-and-issues-survey.md §1"
});

it("no new same-question duplicate without a disposition", () => {
  // a measured definition whose question key already has a CANONICAL
  // row, and which is not itself baselined as DUPLICATE-OF, fails.
  // Failure message (verbatim):
  // "<file / name> answers question '<question>', already answered by
  //  <canonical file / name>: reuse the existing resolver, or record the
  //  duplicate in the census with a disposition + reason in the same PR
  //  — see #6528 (one resolver per question, #3786 Outcome §2)"
});

it("the resolver definition count only shrinks", () => {
  // measured total <= derived baseline total (never a literal, #3917).
  // Failure message (verbatim):
  // "resolver count <n> exceeds the baselined <m>: consolidate a
  //  duplicate or record the new definition in the census with a
  //  disposition + reason in the same PR — see #6528"
});

it("no test-only or scripts-only resolver is counted as production", () => {
  // the 7 named tests-only resolvers stay out of the production census;
  // a new resolve* definition under tests/ or scripts/ fails unless
  // baselined as test-only with a reason.
});

it("the baseline is well-formed (unique file/name/kind rows)", () => {
  // no duplicate rows; every kind/question/disposition from the enums.
});
```

**Why the enumeration needs the census list, not just regex:** rough
anchored greps on `e5541ff` give 438 exported `resolve*` function lines,
558 all-function lines (exported + local, overloads uncollapsed), ~205
const-arrow lines (unverified — includes non-definition lines), ~103
rough class-method lines (inflated — the pattern also matches call sites
at statement start), 11 `*Resolver` type lines. The survey's numbers came
from anchored patterns **plus body reads** ("grep alone was not treated as
proof") and a second sweep that caught 17 generic functions the first
sweep missed (`resolveSwitch<T>`, `resolveSelectedRun<T>`,
`createPortThinkEmailResolver<Env>`, `resolveOne<T>` ×5). The pin must use
the same discipline: anchored patterns + the baseline as authority, and
the seed must come from the recount, not from these rough greps.

---

## 5. Open reconciliation items (for the builder / owner — do not silently pick)

### 5.1 Text-var count: 52 (#6528) vs 53 (#6491, and this recount on `e5541ff`)

- #6528: "Today: 52 + 40 = 92."
- #6491 (on `91c018258`): 53 + 40 = 93.
- This recount (on `e5541ff`, §3.1): **53 keys** (51 real + 2 `_comment_*`).
- The `3e516f1c` base #6528 cites is **not in this worktree** — it cannot
  be verified here whether a var was added between `3e516f1c` and
  `e5541ff`. Leading hypothesis: #6528 excludes `CF_DEPLOY_VERSION`
  (deploy-injected placeholder). The pin must state its counting rule
  (count every key — §3.1) and re-derive the seed total on the PR base.

### 5.2 Resolver count: 586 (resolver survey) vs 587 (copies-and-overlaps, #6528 title)

- `platform/resolvers-and-issues-survey.md` §1: **586** = 557 + 17 + 9 + 3.
- `deprecations/copies-and-overlaps.md` §0/§2: **587** (281 copies = 587 − ≈306);
  `platform/target-state-counts.md` §0 says 586 again. The two survey docs
  disagree by one; #6528's title follows 587.
- The recount must settle 586 vs 587 on the PR base. Candidates for the
  ±1: the ±4–6 DI-fallback boundary (§4.3), or the `EmailResolver`
  definition living outside `src/`. Do not hardcode either number.

### 5.3 Distinct questions ≈306 is an estimate, not a recount

Range ≈285–320 (`deprecations/copies-and-overlaps.md` §5). The resolver pin records
the question mapping as data and pins the *definition* census; it must
not assert `=== 306`.

### 5.4 Read-site inventory scope (context, not a pin gap)

- #6528 item 4: "the 32 direct `env.<VAR>` reads in 16 files (already
  counted) plus the string-keyed reads (`readSettingRaw("KEY")`,
  `env["NAME"]`, `process.env`) for the 52 vars" — an investigation note
  in the PR, not a pin. #6491's 725 `env.*` reads across 226 files is a
  different (wider) count. The pins do not cover read sites; do not let
  the two counts be confused in the PR.
- Related existing surface: `environment.config.json` + `resolveEnvironmentConfig`
  (`src/config/environment.ts:102`, cascade overrideEnv >
  `ETRADE_ENVIRONMENT` > file default > `APP_ENV`/`ENVIRONMENT`) is the
  existing file + resolver the counts are measured against (#6528 Reuse
  class). Phase 2 defines `UniversalEnvContext` from it; Phase 3 moves
  vars into it.

### 5.5 Context seed gap: 2 unitemized Tier A shapes

`platform/context-survey-rca-plan.md` §0: "207 itemized + 2 unitemized Tier A
shapes… flagged here, not assumed." The seed must itemize all 209 (find
the 2 companions during seeding) — the pin's baseline must have no
"unknown" rows.

### 5.6 The six survey documents land with this PR

Per #6528 item 5, the six documents land in `docs/architecture/survey/`
with the PR. In this worktree they are staged (untracked) on main
`e5541ff`: `platform/context-survey-rca-plan.md`, `platform/resolvers-and-issues-survey.md`,
`deprecations/copies-and-overlaps.md`, `platform/target-state-counts.md`,
`platform/domain-attribution.md`, `platform/per-domain-end-state.md`. (Documentation-location
rule: surveys live in `docs/architecture/survey/`.) The pin test files
cite the survey docs by path + section as the counting-rule source; the
survey docs themselves are not parsed by the pins.

---

## 6. Test conventions the pins must follow + the known Tier 1 gap

### 6.1 Conventions (verified in the worktree)

- **Runner:** vitest, `npm run test` (`vitest run`); pin subset
  `npm run test:pins` (`package.json:18`) — **24 files** (see §6.2).
- **File layout:** pin tests live flat in `tests/` (no `tests/pins/`
  directory exists). Naming: `<subject>_<issue>.test.ts`
  (`neutrality_census_3525`, `platform_context_census_6151`,
  `d1_transaction_pin_4937`, `thin_router_inventory`).
- **Header:** `// @vitest-environment node` first line; imports from
  `node:fs` / `node:path` and `vitest`. No source imports needed — census
  pins read files, they do not import production code (hermetic; the
  #3525 header states the reason: CI-injected env vars must not move the
  pin). `vite.config.ts` test section sets `testTimeout: 25000` and a
  netblock setup (`tests/netblock.setup.ts`).
- **Enforcement chain:** `scripts/supraops/verify/verify-tier1.sh` step 3 runs
  `npm run test:pins`; `scripts/supraops/verify/verify-before-merge.sh:43` runs it;
  CI Fast gates run it (`.github/workflows/ci.yml:194`). New pin files
  must be added to the `test:pins` script in the same PR (gitops §7 rule
  1); a pin file that exists but is not in `test:pins` runs only in the
  full suite (Tier 2), not in Tier 1.
- **Mutation-checking:** #3786's test plan requires it ("mutation-checked
  by planting one of each"); #6528's acceptance requires the scratch-only
  red test (plant an unrecorded `*Context` / `resolve*` → red; revert).
  The plant is scratch-only, never landed.

### 6.2 KNOWN Tier 1 gap — confirmed

Both files exist and **neither is in `test:pins`** (grep over the
`test:pins` script line returns 0 matches for both names):

- `tests/orchestrator_class_inventory.test.ts` — 610 lines, issue #992
  (OrchestratorAgent class-body inventory: line/byte budget, inline-
  execution markers, delegating-wrapper presence, extracted-module
  markers; "Deliberate growth updates this pin in the same change (the
  #359 pin rule)").
- `tests/template_rule_of_three_4913.test.ts` — 587 lines, issue #4913
  (rule-of-three census: each recurring treatment capped at three, pinned
  BY NAME with use-assertions).

So **Tier 1 green does not clear those two pins** — exactly as #6528's
Test plan states. The #6528 PR must run them explicitly alongside the
three new pins (`npx vitest run tests/orchestrator_class_inventory.test.ts
tests/template_rule_of_three_4913.test.ts`), and the three new pin files
must be added to `test:pins` so they do not become a third and fourth gap.
(Note: the gap is a `test:pins` membership omission, not a missing test —
both pins exist and run under the full suite.)

---

## 7. Deliverable checklist for the #6528 PR (from this design)

1. `tests/worker_var_count_6528.test.ts` (§4.1) — ceiling pin now; hard
   ≤64 assertion deferred to Phase 3, or landed only with an owner ruling
   (Option A recommended).
2. `tests/universal_context_census_6528.test.ts` (§4.2) — inline BASELINE
   seeded from the recount on the PR base (209 / 3 / 0), counting rule in
   the header, 2 unitemized Tier A shapes itemized at seed time.
3. `tests/universal_resolver_census_6528.test.ts` (§4.3) — inline BASELINE
   seeded from the recount (586 vs 587 settled at seed time), question
   mapping as data, ≈306 recorded as a range, never asserted exact.
4. All three files added to `test:pins` in `package.json` in the same PR.
5. Six survey docs landed in `docs/architecture/survey/` (§5.6).
6. Scratch-only mutation check for each pin (plant → red → revert), noted
   in the PR; read-site inventory note in the PR (item 4, §5.4).
7. Tier 1 run + explicit runs of `orchestrator_class_inventory.test.ts`
   and `template_rule_of_three_4913.test.ts` (§6.2).
8. Open items §5.1–§5.2 (52-vs-53, 586-vs-587) resolved on the PR base
   and recorded in the PR body — the seed numbers in the landed files are
   the PR-base recount, not the `3e516f1c` survey numbers.

## Outcome (promotion, 2026-12-11)

- Found/designed: the three-pin design above, with §5 reconciliation items
  named rather than silently picked.
- Landed: all three pins, in `test:pins`, seeded from the PR-base recount
  (contexts 211, resolvers 596, vars 51 live / 53 keys); survey documents
  landed alongside. Phase 3 (#6550) turned the var ceiling into the hard
  cap; Phase 5 (#6983) lowered the context census 211 → 128.
- Remains open: #6528 owns further census work. The §6.2 Tier 1 gap
  (two inventory pins outside `test:pins`) is recorded here as found; the
  three new pins did not become a further gap.
