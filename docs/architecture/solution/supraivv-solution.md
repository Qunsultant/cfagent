# SupraIVV design — independent verification & validation

Status: design record, 2026-12-15. Capability: [`docs/supra/supraivv.md`](../../supra/supraivv.md).
Program #7770 under #7665; SupraPod #7697 base;
mechanism #7748/PR #7761; governing way suprahub-SW-21.

## Problem

Quality was a way (SW-21) plus scripts, owned by no capability:
`tests/supra/` absent, suites flat, selective routing untracked, and
cross-cutting PRs (e.g. tsconfig aliases, #7769) run full suite by design
while summaries implied affected-only.

## Design (existing mechanism, one home)

- **Core (deterministic):** classification/selection logic, pin registry
  reading, verdict computation. Existing surfaces classified as IVV core:
  `scripts/ci/select-affected-tests.mjs`, `scripts/ci/preflight.mjs`,
  `config/pin-registry.json`, `config/ci/quality-gates.json`, CI classify/
  shard wiring in `.github/workflows/ci.yml`. Home move (#7771) renames
  into `src/supra/supraivv/{core,ports,adapters,doors,config}` behind one
  barrel/`@supra/ivv` alias, behavior unchanged, census-pinned.
- **Ports:** SupraRec (verdict records), SupraAud (audit evidence),
  SupraReg (capability/suite registry), SupraSet (thresholds/config),
  SupraLin (trace). No reach-ins; no second registry/ledger.
- **Capability suites (#7772):** `tests/supra/<capability>/` mirrors
  `src/supra/<capability>/`, migrate on touch per capability slice
  (pilot SupraFlo + SupraSec), census pin enforces mirror; selector adds
  capability routing so capability-only diff = that suite + named
  consumers/pins. Redundant tests archived via deprecation lifecycle,
  never plain-deleted.
- **Selective hardening (#7773):** narrow full triggers only with proof
  (alias-only tsconfig), fail-closed default full, nightly full retained,
  first-attempt rate reported to daily duty.
- **Doors (#7774):** API/MCP only when a real consumer exists, one
  field-level zod schema; until then CI/preflight are the doors. No
  fabricated surface.
- **Issue types:** native GitHub types — Epic (program parent, when org
  enables it; verified absent 2026-12-15), Feature (capability programs),
  Task (slices), Bug (defects). Mechanism: gitops.md §5.

## ADD.md conformance

Deterministic core over ports, config-externalized thresholds, fail-closed
full fallback, no DO/agent code, one mechanism consumed uniformly by CI,
preflight, and daily duty.

- **Rendered-page tracking (#8168):** generated route universe from the one catalogue/register, profile-dispositioned, config-externalized selection/workers/shards/waits/timeouts/screenshot/server/duration-budget/fail-fast; nightly all configured, PR related + smoke; advisory, never a second hand registry or pinned route list. Advisory holds end-to-end: merge-queue enrollment and the draft ready-flip judge required checks by name from `config/ci/enrollment.json` `requiredChecks` via the one verdict mechanism `scripts/ci/enrollment/verdict.mjs` — advisory shards excluded, missing required fails closed (#8168).

Generated QA tools (#8526): ts-morph/ast-grep/fast-check/Stryker proving slice — generated property tests and AST checks replace manual pins; see docs/supra/supraivv.md.

- **Generated mirrored tests (#8621):** Policy Gate check (r) derives
  from the diff only — no new flat manual tests, generated classified delta under
  `tests/supra/<capability>/<level>/` per touched capability, at
  least one flat manual retirement per capability-code PR until zero.
  One gate, one CTO generation pipeline (#8163/#8116/#8612), SupraIVV
  verdict; no private generator/gate/census. Selector routing remains
  #7772/#7773.

## Generated operation-contract tests (#8612)

Design: `src/supra/supraops/generation/` — `Generator`
contract (Strategy), `GeneratorRegistry` (one catalogue,
duplicate registration fails closed), `GenerationRunner`
(Template Method: runAll regenerates, check is the drift
gate), and the `operationContractGenerator` module deriving
seeded valid/invalid cases from the one zod schema's JSON
Schema projection, plus invariants, alias/catalogue parity,
and the default-deny permission matrix. Unsupported schema
constructs and (in strict mode) missing security metadata
fail closed named. `gen:all`/`gen:check` package scripts and
the SupraOps QA runner step execute it in CI automatically.
GoF Strategy/Template Method/Registry; SOLID SRP/OCP/DIP;
GRASP Information Expert, Protected Variations. First
consumer SupraTap (#8599/PR #8601); #8578-missing fields
(persona/audience/tenant/HITL/audit/operationId) named as
partials, strict fail-closed until they land.

- **Manual census ratchet (#8643):** check (r) derives the manual
  census (total + per-family) from the tree at base and head;
  net growth and per-family growth fail named with counts, code/
  generated PRs require a strict decrease, and each new generated
  family pairs in the `Generation:` line with named retired
  equivalent manual test(s) deleted/archived in the same PR.
  Check (q) declaration is cross-checked against the delta.

- **Automated live proof (#8614, P0 #9061):** canonical specification in [`docs/supra/supraivv.md`](../../supra/supraivv.md) — pointer only here, no fragmented definition.

## Surface testing map — where each surface is actually tested (#8744)

Owner question 2026-12-25: where does actual surface testing happen —
Copilot, autopilot, scheduler, UX, webhooks — and does live proof check
every URL? Answer, plainly: **no**. Live proof is server-side surface
proof over generated surfaces only. It does not drive customer journeys,
does not call every advertised operation, and does not exercise
Copilot/autopilot/scheduler/webhook flows. Counts below are a filename
census at main `00ef6bf1f`, not coverage proof.

| Surface | Mechanism today | Required? | Gap / owner |
|---|---|---|---|
| API (REST/OpenAPI/Scalar) | Live-proof `api` suite: generated OpenAPI document, Scalar Try-It cookie/bearer schemes, catalogue path documented. Generated operation-contract tests (#8612) per definition. | Live proof on Docker rebuild; contract tests in CI | ~8 live routes missing from spec and request-body examples (Scalar audit 2026-12-24); legacy remainder 524 api unmigrated to definitions |
| MCP | Live-proof `mcp` suite: served catalogue set-equal MCP protocol listing (tools/resources/prompts advertised == callable), auth fail-closed. MCP Explorer perform proof (#8534) called every advertised endpoint in tests | Live proof on Docker rebuild | Live proof lists, does not call each tool against Docker; legacy remainder 316 mcp unmigrated |
| UX / rendered pages | Playwright `tests/supra/supraivv/playwright/specs/rendered-conformance.spec.ts`, route universe generated from nav config, selection in `config/ci/quality-gates.json` `ci.playwright`: related+smoke on PR/merge-group, all on nightly/dispatch (#8168). Live-proof `ux` suite: app shell + Scalar UI serve only | Playwright **advisory**, not required | No required customer-journey proof (login -> screener run -> result, Copilot chat, schedule create) in CI or Docker proof |
| Copilot (chat) | Flat manual tests (67 files matching `copilot` in `tests/`), MCP protocol-only boundary pinned | Related tests in Fast gates when selected | No journey/live proof of a Copilot conversation end-to-end; flat tests retire family-by-family under check (r) |
| Autopilot | Flat manual tests (21 files matching `autopilot`) + rendered snapshot | Related tests when selected | No live autopilot run proof; no journey suite |
| Scheduler (SupraTik) | Mirrored `tests/supra/supratik/` suites + 2 flat files matching `scheduler`; SupraTik is the one scheduler service | Related tests when selected | No live schedule-fire proof in Docker harness; cron/deploy cutover still owner decision |
| Webhooks (inbound/outbound, Slack) | Flat manual tests (14 files matching `webhook`: fail-closed, SSRF, replay, settlement) | Related tests when selected | No live webhook delivery/ingress proof in Docker harness |
| Journeys (all/one/some) | Spec recorded on #8614; CISO verdict: `ci.ivv` in `config/ci/quality-gates.json`, suites journeys/api/mcp, selection all/only/except/related+smoke, related+smoke required PR/merge, all nightly/manual/docker-live | **Not landed** | `ci.ivv` config + Playwright journey inventory + required-ness are the closing mechanism, CISO #7770/#7772 verdict, COO plug-in |

Selectable proof now (#8744): `npm run proof:live -- --suites api,mcp,ux`
(all default; one or some by naming them; unknown/empty fails closed
named). Evidence JSON records the selected suites and tags every check
with its suite, so a partial proof can never read as a full one. This
is the harness leg of the all/one/some direction; the profile config
(`ci.ivv`) and journey suites remain the CISO-owned closing leg — no
parallel harness, gate, or hand-maintained endpoint/route list.

## Playwright home (#7772, owner 2026-12-30)

Design pointer: specs `tests/supra/supraivv/playwright/specs/`, fixtures
`tests/supra/supraivv/playwright/fixtures/`, automated proof artifact
`tests/supra/supraivv/playwright/proof/`. Definition in
suprahub-solution.md section 8.2, capability record in
`docs/supra/supraivv.md`; no fragmented definition here.
