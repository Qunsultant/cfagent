# Survey index — `docs/architecture/survey/` (CISO lane)

This directory is the repo's single home for survey documents: a standalone
inventory, assessment, scan, or gap survey of a system surface, copied here
verbatim as a dated snapshot. Each lane files its own surveys here; the
workspace originals stay as-is (copy, not move). Other files in this
directory belong to their owning lanes — see the directory listing.

## Filed by this lane (#CISO-bhdm)

| File | Source | Description |
|---|---|---|
| `security/sechub-api-mcp-inventory-2026-11-15.md` | CISO lane working file (copy) | SecHub API/MCP inventory for the security-agent build (#3114): what the PDP/PEP/PIP/PAP tabs expose, the REST routes behind them, and the absence of any SecHub MCP tool. Verified against main `fcd96a2f`, 2026-11-15. |

## Filed by this lane (#cfo-qunso)

| File | Source | Description |
|---|---|---|
| `data/6056-job-run-tables-rationalization-survey.md` | CFO lane working file (copy) | Why so many job/run tables: full inventory of 63 stores holding job/run records (29 DO-SQLite + 31 D1 + 2 KV halves + 1 R2 bucket), trade-offs, and the one-table recommendation (#6056, under #3123). Verified against main `e7101819c`, 2026-11-21. |
| `observability/6005-run-logging-research-survey.md` | CFO lane working file (copy) | Where Autopilot stores its job outcomes (`mas_job_outcomes`, DO-SQLite), why Autopilot is not on the J-stack for its own logging, and why the runs view is not one source today (#6005–#6008). Verified against main `dc021d3e`, 2026-11-21. |
| `application/3550-jstack-fit-gap-inventory-survey.md` | CFO lane working file (copy) | J-stack fit/gap inventory for ALL screening capabilities + ALL workflow families (#3550): verdict NOT READY, 22 shared engine-core prep gaps. Verified against main `817a5218`, 2026-11-10. |
| `application/3550-stock-screener-jstack-inventory-survey.md` | CFO lane working file (copy) | Stock screener → J-stack inventory, lossless/additive (#3550). Verified against main `817a5218`, 2026-11-10. |
| `application/3550-options-screener-jstack-inventory-survey.md` | CFO lane working file (copy) | Options screener → J-stack capability/gap inventory (#3550). Verified against main `817a5218`, 2026-11-10. |
| `integration/3460-broker-provider-neutrality-inventory-survey.md` | CFO lane working file (copy) | Platform-wide broker/provider neutrality inventory: surfaces that assume a broker or provider (#3460). Verified against main `4839f9e6`, 2026-11-07. |
| `application/2528-options-screening-inventory-survey.md` | CFO lane working file (copy) | Options-screening inventory, code only (#2528). Main `97ae8a39`, 2026-10-31. |
| `application/stock-screen-gap-issue-map-2026-11-13-survey.md` | CFO lane working file (copy) | Stock-screen gap → issue map (complete), 2026-11-13. Head `08ccad30`. |
| `application/2528-options-report-scope-inventory-survey.md` | CFO lane working file (copy) | Report-scope inventory: 6 types / 5 families / 18 artifacts / 7 channels (#2528). Evidence base main `0e368866`, 2026-11-01. |

## Filed by this lane (#clo-arsi)

Each entry below is a point-in-time diagnostic, not a live document: it records
what was measured on the date and tree stated, and goes stale as main moves.

| File | Source | Description |
|---|---|---|
| `platform/capability-survey.md` | CLO-arsi lane working file (copy) | The 28 SupraStack capabilities against main: status, current code home, duplications (61 clusters), missing pieces — the prerequisite survey for building one of everything. Surveyed 2026-12-03, main `ee5421c`. |
| `platform/world-class-platform-architecture.md` | CLO-arsi lane research (copy) | World-class multi-tenant platform architecture: Salesforce, Workday, SAP BTP + CAP — the research behind `docs/supra/suprahub.md` §9–§11. Read 2026-12-02. |
| `world-class-platform-architecture-sources/` | CLO-arsi lane research (copy) | The five source notes behind `platform/world-class-platform-architecture.md`, kept as-is. 2026-12-02. |
| `platform/platform-capabilities-inventory.md` | CLO-arsi lane working file (copy) | Platform capabilities inventory — 104 distinct capabilities, what OODA (and every capability) must reuse. Verified 2026-11-24, main `2eea3b4a`. |
| `platform/do-residency-survey.md` | CLO-arsi lane working file (copy) | DO-residency survey: which parts of the E*TRADE feed path touch a Durable Object vs SupraFlo R2 (#6926, #6783). 2026-11-30, main `11edbe051`. |
| `integration/breaker-platform-wide-survey.md` | CLO-arsi lane working file (copy) | Circuit-breaker pattern, platform-wide: one shared implementation behind one registry (#6926). Surveyed 2026-11-30, main `11edbe051`. |
| `quality/separation-audit.md` | CLO-arsi lane working file (copy) | OODA vs engine issue separation audit: the #5109 vs #6324 classification rule and counts. 2026-11-23. |
| `application/rca-feed-stage.md` | CLO-arsi lane working file (copy) | RCA, feed stage of OODA run `research:mwu2akp6-1` (0 qualified / 0 watchlist / 14 rejected). 2026-11-23, main `b525e04`. |
| `application/rca-enrich-stage.md` | CLO-arsi lane working file (copy) | RCA, enrich stage of the same run. 2026-11-23, main `b525e04`. |
| `application/rca-analyze-stage.md` | CLO-arsi lane working file (copy) | RCA, analyze stage of the same run. 2026-11-23, main `b525e04`. |
| `application/rca-generate-stage.md` | CLO-arsi lane working file (copy) | RCA, generate stage of the same run. 2026-11-23, main `d9ba14d`. |
| `application/rca-deliver-stage.md` | CLO-arsi lane working file (copy) | RCA, deliver stage of the same run. 2026-11-23, main `d9ba14d`. |
| `application/rca-evaluate-stage.md` | CLO-arsi lane working file (copy) | RCA, evaluate stage of the same run. 2026-11-23, main `d9ba14d`. |
| `data/two-databases.md` | CLO-arsi lane working file (copy) | Survey: ResearchAgent vs OrchestratorAgent databases — no single platform-wide orchestrator database. 2026-11-23, main `a5b12e2`. |
| `platform/uniform-execution-context.md` | CLO-arsi lane working file (copy) | Survey + filing record: uniform ExecutionContext adoption across the OODA dispatch. 2026-11-23, main `a5b12e2`. |
| `deprecations/unused-capabilities.md` | CLO-arsi lane working file (copy) | Inventory + filings: unused J-stack engine / ThinkWorkflow capabilities. 2026-11-23. |
| `agentic/portthinkworkflow-design.md` | CLO-arsi lane working file (copy) | Design verification: PortThinkWorkflow / JobPipelineControl — one durable host, one plain engine class. 2026-11-23, main `a5b12e2`. |
| `agentic/one-way-thinkworkflow.md` | CLO-arsi lane working file (copy) | Survey + filings: one way of running OODA (J-stack via ThinkWorkflow). 2026-11-23. |
| `agentic/orchestration-multiuser.md` | CLO-arsi lane working file (copy) | Survey + filings: orchestration / multi-user / visibility. 2026-11-23. |
| `application/externalize-all.md` | CLO-arsi lane working file (copy) | Survey: externalize all OODA selection dimensions (strategies, theses, regimes). 2026-11-23. |
| `application/outlook-evaluate.md` | CLO-arsi lane working file (copy) | Survey + filing record: outlook / scenarios / evaluate criteria. 2026-11-23, main `bf2058a`. |
| `data/6926-cross-request-promise-trace.md` | CLO-arsi lane working file (copy) | Incident diagnostic: cross-request promise trace, E*TRADE feed path on SupraFlo R2 (#6926). 2026-11-30, main `11edbe0`. |
| `application/stock-phase2-verification.md` | CLO-arsi lane working file (copy) | Stock programme Phase 2 preparation — verification vs current main. |
| `data/survey-data-layer.md` | CLO-arsi lane working file (copy) | Data-layer survey: `src/data/`, stores, pin/census tests. 2026-11-17. |
| `platform/survey-hosts-surfaces.md` | CLO-arsi lane working file (copy) | Hosts & surfaces survey. 2026-11-17. |
| `security/survey-security-crossstore.md` | CLO-arsi lane working file (copy) | Security & cross-store consistency survey. 2026-11-17. |
| `application/followups-1711-survey-direct.md` | CLO-arsi lane working file (copy) | Survey: direct-call prerequisites when feed/enrich did not run (follow-up N12, #6337). 2026-11-23. |
| `platform/followups-1711-vars-inventory.md` | CLO-arsi lane working file (copy) | Inventory: exec vars (follow-up N8 groundwork). 2026-11-23. |
| `platform/leg-answers.md` | CLO-arsi lane working file (copy) | J-stack engine leg answers (a)–(h). 2026-11-23, main `f7b55d2`. |
| `platform/leg-existing.md` | CLO-arsi lane working file (copy) | J-stack improvement: existing-coverage verification before filing. 2026-11-23. |
| `data/leg-a-report.md` | CLO-arsi lane working file (copy) | Survey: the ONE defaults home for broker/mode. 2026-11-23. |
| `scheduling/leg-b-report.md` | CLO-arsi lane working file (copy) | Survey: job-dispatch seams and broker/mode resolution. 2026-11-23, main `f7b55d2`. |
| `scheduling/leg-c-report.md` | CLO-arsi lane working file (copy) | Survey: trading / payment / saga / scheduled job-dispatch seams. 2026-11-23, main `f7b55d2`. |
| `application/copilot-door-rca.md` | CLO-arsi lane working file (copy) | RCA: Stock Copilot door SQLite failure. 2026-11-07. |
| `quality/stock-programme-alignment-audit.md` | CLO-arsi lane working file (copy) | Stock programme alignment audit, #2860 (parent #2764). |

## Same lane, published elsewhere (indexed, not duplicated)

Per the just-one-of-everything rule, CISO-lane surveys already published at a
canonical location are indexed here, not copied again:

- `docs/compliance/system-duplicates-scan-1717.md` + appendices (a–q) —
  system-wide duplicate/overlap scan, #1717 (owner-directed location:
  `docs/compliance/`).
- `docs/architecture/domains/security/todo/records/gate-coverage-inventory-1754.md` — gate-coverage
  inventory, #1754.
- `docs/architecture/domains/security/sechub-architecture.md` —
  secrets inventory and rotation policy, #2686 / #768.

## Related (other repo)

- The per-agent non-A2A capability survey (cfpay #260) lives in the cfpay
  repo and is not copied into this tree.

Index created by the CISO lane copy (#CISO-bhdm), 2026-11-16, issue #4800.

## Purpose

Surveys: dated research/snapshot records.

## What belongs here

Survey reports, dated evidence snapshots.

## What does not belong here

Current architecture (domain folders) — surveys are historical, never the single source when a domain document exists.

## Contents summary

145 document(s) in domain folders mirroring `docs/architecture/adr/<domain>/`
(primary domain = folder; secondary domains, capabilities, issue, and ADR
references in each document's frontmatter). Old-to-new path mapping:
generated [mapping.md](mapping.md). Full listing: generated [index.md](index.md).

| Domain | Documents | Index |
|---|---:|---|
| UX | 6 | [UX/index.md](UX/index.md) |
| agentic | 22 | [agentic/index.md](agentic/index.md) |
| application | 36 | [application/index.md](application/index.md) |
| business | 10 | [business/index.md](business/index.md) |
| cicd | 0 | [cicd/index.md](cicd/index.md) |
| data | 22 | [data/index.md](data/index.md) |
| deprecations | 5 | [deprecations/index.md](deprecations/index.md) |
| integration | 5 | [integration/index.md](integration/index.md) |
| observability | 3 | [observability/index.md](observability/index.md) |
| platform | 18 | [platform/index.md](platform/index.md) |
| quality | 6 | [quality/index.md](quality/index.md) |
| scheduling | 9 | [scheduling/index.md](scheduling/index.md) |
| security | 3 | [security/index.md](security/index.md) |

## Relations

Domain folders hold current truth. Overall structure: [architecture README](../README.md).
