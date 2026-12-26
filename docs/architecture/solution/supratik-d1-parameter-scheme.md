# SupraTik D1 — Goal-operations parameter scheme: decision paper (draft, not filed)

**Date:** 2026-11-28
**Status:** D1 DECIDED 2026-11-28: Option A — reuse the formula-registry parameter schema. Filed as Qunsultant/cfagent #6743, 2026-11-28 (sub-issue of #3121). Proof-case order and the approver question remain open.
**Program:** Qunsultant/cfagent #3121 — SupraTik one-scheduler consolidation. ADR approved as-is 2026-11-28; approval decides the target state and authorizes phase 1 only — it does NOT decide D1, D4, or D6.
**Why now:** D1 is the one open SupraTik decision that blocks all goals conversion (38 jobs). Phase 1 does not need it — phase 1 keeps callbacks as callbacks and changes only the host — but the proof-case verification it gates (see below) can run in parallel with phase 1, so deciding it now, or deciding it in principle, removes the next bottleneck before phase 1 finishes.

## The problem, in business terms

Goals today cannot carry a job's own settings. A goal is parameterized by cron + operation + budget + execution mode + timezone, with no custom settings beyond that. Callbacks are the only mechanism that carries bespoke settings, stored on the row — e.g. the Options Market Screen row holds its universe, max items, thesis, and risk profile, editable from the Options Research panel; the catalogue itself carries only defaults (a default cron or interval) copied onto a row at creation time.

That is the whole reason callbacks exist, and it is why "all jobs are goals" cannot be executed until D1 is decided: the five callbacks, and the internal jobs behind them, have nowhere to put their settings in a goal.

## What has to carry a parameter (verified inventory, 2026-11-27)

The catalogue holds 38 jobs = 21 goals + 5 callbacks + 12 other. The five callbacks:

1. **autonomousOptionsAnalysis** — "Options Market Screen" (E*TRADE). Settings on its row: universe, max items, thesis, risk profile.
2. **autonomousMarketScreen** — "Stock Market Screen" (E*TRADE). Bespoke screen settings on its row (exact fields to be confirmed from its row at conversion time — not assumed here to match the options screen's).
3. **autonomousStrategyDiscovery** — Saved-View Strategy Discovery. Needs a saved view to run.
4. **autonomousGoalScreen** — goal-kind by purpose, callback by mechanism; goal-driven screens through the one store.
5. **runPipelineJobSchedule** — runs an engine job **by id** from the externalized definition spec; broker-free by design. Its "parameter" is a job-id reference, not a bespoke payload.

Plus the 12 "other" jobs, whose parameters are system-fixed and must never be user-creatable: token renewal, retention, nightly research, IV-history collection, two sweeps, watchdog, ticker-push, async-job follow-ups, reminders, workflow stages. Any scheme must mark these as system-fixed, so the UX never offers them as editable settings.

## The reuse already approved: the formula-registry parameter schema

The ADR's own recommendation for D1 is to reuse the parameter-schema pattern from the formula registry — the same reuse the P0 plan applies to strategy rules. That pattern is filed (PR #6610, 2026-11-26) and says, per rule:

- Every parameter declares `name`, `type` (number / integer / percent / enum / boolean / bars, with a unit), `bounds` (allowed range or set, themselves data), `default` (seeded from the code constant it replaces, source cited), and `version`.
- **A parameter change creates a NEW version. History is never mutated.** Versions are append-only; a rule's current version is the one active jobs resolve; every result records `rule_id` + `rule_version` + the parameter values actually used + the data it ran on.
- Bounds are enforced by the UX and by the evaluator — an out-of-bounds value is **rejected, never clamped silently**.
- Selection is a property of the job, not of the formula: a job references a set of catalog ids (one, some, or all), resolved at runtime, and the resolved set — ids *and* versions — is written to the run record. A scheduled goal's operation already carries its selection by reference in that model (the hunt goal `search.opportunity_hunt` selects the 4 sandbox ids today; after P1 it selects by catalog id).

## Options

### Option A — Reuse the formula-registry parameter schema (recommended)

Each goal operation gains a versioned parameter definition in D1, in the same shape as a formula rule's parameter block: typed parameters with bounds, defaults, and versions. A goal row carries its parameter *values* against its operation + version; bounds are enforced at creation/edit (UX, chat, MCP); a parameter change creates a new version; every run records operation + version + values used.

- **For the proof cases:** the Options Market Screen becomes `trading.screen_options` (or its successor operation) carrying universe / max items / thesis / risk profile as typed, bounded parameters; the Stock Market Screen likewise; `runPipelineJobSchedule` becomes an operation carrying a job-id reference (selection by reference, already the registry's model).
- **For system jobs:** their parameters are defined as system-fixed in the same schema — present in the definition, never offered for editing.
- **Fits the owner's principles:** reuse first, one of everything, no one-off mechanism; traceability (calibration keyed by operation + version, not by name); the same approval/audit shape as the catalog.
- **Cost:** Medium (the sizing already presented for this work). It is design + a D1 definition + the creation/edit enforcement, before the first callback converts.

### Option B — Untyped params bag on the goal row

Add a free-form JSON params field to the goal row; each operation reads whatever it finds there. Fastest to build; no schema, no bounds, no versioning.

- **Against it:** no bounds enforcement (an invalid universe or risk profile is accepted silently); no versioning (a parameter change silently changes what past and future runs mean, and calibration cannot key results by version); it duplicates the callback payload shape in a second place instead of reusing the registry pattern — a one-off mechanism, against the owner's reuse-first / one-of-everything direction. Only defensible as a temporary bridge, and it would then need replacing by Option A before any result is calibrated against it.

### Option C — Keep bespoke jobs as callbacks; convert only plain operations

Convert the operations that need no parameters, leave the five callbacks (and any job with bespoke settings) as callbacks indefinitely.

- **Against it:** it re-opens the decided "all jobs are goals" direction (ADR decision 5; per-job conversion confirmed by the owner 2026-11-27) without the owner re-deciding it. It also leaves two mechanisms, two surfaces, and the un-budgeted, un-audited firing path in place for exactly the highest-value jobs (the market screens). Only viable if the owner explicitly re-opens that decision — not assumed here.

## Verification that must happen before the first proof case converts (not assumed)

- **`trading.screen_options` vs `autonomousOptionsAnalysis` equivalence is UNVERIFIED.** The nearest existing operation is not verified to produce the same E*TRADE options report as the callback. That equivalence must be verified live on `main`, not assumed — if it does not hold, the options screen needs a new or corrected operation, not a parameter mapping onto the wrong one. The same check applies to the stock screen and its operation before it converts.
- **Stock screen payload fields** are to be confirmed from its live row at conversion time, not copied from the options screen's fields.
- **Phase-1 surface is unchanged by this decision.** Phase 1 changes no caller-facing API/MCP/service surface (routes keep their paths, the door keeps its name, MCP commands go through the same wrappers). The parameter scheme's surface — parameters on goal creation/edit via UX/chat/MCP — arrives with goals conversion, and the callback allow-list and create route are deprecated only when conversion reaches them.

## Decision asked

1. **Pick A, B, or C — DECIDED 2026-11-28: Option A** (reuse the formula-registry parameter schema).
2. **Proof-case order (if A):** Options Market Screen first, Stock Market Screen second, engine-jobs-by-id third — or a different order.
3. **Who approves a parameter change / version promotion?** The registry leaves this open (its §1c: approval follows the draft → active human-approval path, approver recorded). For scheduling, the same question: does a parameter change go through that human-approval path, and who is the approver? Not invented here.

## What this decision does and does not settle

- **Settles:** how goal operations carry bespoke payloads — the shape every one of the 38 jobs converts into, per job, as progress is made (per-job discussion stays, as the owner directed).
- **Does not settle:** D4 (Worker cron, later) or D6 (rename, later, lowest priority); the per-job conversion order beyond the proof cases; the `trading.screen_options` equivalence (a verification, not a decision).

## Draft new issue (FILED 2026-11-28 as Qunsultant/cfagent #6743, sub-issue of #3121)

The parameter-scheme work has **no GitHub issue yet** (identified 2026-11-28; High, Medium — blocks all goals conversion).

- **Proposed title:** `[SupraTik] Goal-operations parameter scheme (D1)`
- **Proposed parent:** #3121 (SupraTik one-scheduler consolidation)
- **Proposed fields (repo conventions):** Type Task, Priority High. Start date to be set at filing.
- **Proposed body (outline):** Problem — goals carry no custom settings; callbacks carry bespoke settings on the row (Options Market Screen: universe, max items, thesis, risk profile). Decision — Option A above (reuse the formula-registry parameter schema: typed, bounded, versioned parameters in D1; values on the goal row; bounds enforced; change creates a new version; run records operation + version + values). Proof cases — Options Market Screen, Stock Market Screen, engine jobs by id. Verification first — `trading.screen_options` vs `autonomousOptionsAnalysis` equivalence, verified live, not assumed. Acceptance — a goal can be created/edited with the options screen's four settings through UX/chat/MCP with bounds enforced; a parameter change creates a new version and old runs keep their trace; system-fixed parameters are never user-editable. Out of scope — D4, D6, per-job conversion order beyond the proof cases.

## Sources (all read locally for this paper; no new live check was run)

- SupraTik ADR draft (approved as-is 2026-11-28, rides with dev work): `workspace/goals/investment-program-optimize-investment-research-and-trading-capabilities/hidden_files/supratik-adr-draft-2026-11-27.md` — D1 open decision and its formula-registry recommendation; D2/D3/D5/D7/D8 decided; phase-1 no-callback-migration; #3121 restatement (47 open).
- Jobs inventory 2026-11-27: `workspace/goals/investment-program-optimize-investment-research-and-trading-capabilities/agent_notes/jobs-goals-callbacks-inventory-2026-11-27.md` — 38 jobs = 21 goals + 5 callbacks + 12 other; the five callbacks and their shapes; goals vs callbacks mechanisms.
- Formula-registry design amendment (filed PR #6610, 2026-11-26): `workspace/goals/investment-program-optimize-investment-research-and-trading-capabilities/hidden_files/design-amendment-formula-registry-2026-11-26.md` — §1b parameter schema (name/type/bounds/default/version), §1c versioning (change creates a new version, history never mutated), §4 selection model (selection is a property of the job; scheduled goal carries selection by reference), §8 open decision on who approves a parameter change.
- How jobs are parameterized today (owner Q&A 2026-11-27/28): goals cron + operation + budget + execution mode + timezone, no custom settings; callbacks bespoke settings on the row; catalogue carries only defaults copied at creation.
- Phase-1 API/MCP/service surface (answered 2026-11-28): no caller-facing change in phase 1; later phases deprecate the callback allow-list and create route when goals conversion reaches them.
- SupraTik new work, no issue yet (presented 2026-11-28): parameter scheme High/Medium, blocks all goals conversion.
