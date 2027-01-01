# Naming Standard

Status: Active naming home (CDO #8772 merged; Equity rule owner-directed 2026-12-26). Owner CDO, CTO ruling authority. This file is the one normative naming home; `docs/architecture/domains/code/11-coding-and-naming.md` M1-M8 is code-shape practice pointing here, never a second naming standard.

## Purpose
One convention, one definition, generated surfaces, mechanical gate. Today mixed bag census ratchet.

## Design-time

| # | Entity | Rule | Example |
|---|---|---|---|
|1|Capability|lowercase supra+word|`supratap`|
|2|Hub|word+hub|`wishub`|
|3|Table|<capability>_<entity_plural>|`supratap_feed_datasets`|
|4|Column|snake FK <entity>_id|`dataset_id`|
|5|Operation|verb_entity|`list_datasets`|
|6|File|kebab|`supratap-dataset-list.ts`|
|7|Folder|src/supra/<slug>/|`src/supra/supratap/`|
|8|Document|kebab|`naming-standard.md`|
|9|Config|<slug>.<entity>.<key>|`supratap.dataset.refresh_interval`|
|10|Permission|<slug>.<entity>.<action>|`supratap.dataset.read`|
|11|Role|<slug>.<role>|`supratap.operator`|

## Generation/compile-time

| # | Entity | Rule | Example |
|---|---|---|---|
|12|Generated API|api_<slug>_<operation>|`api_supratap_list_datasets`|
|13|Generated MCP|mcp_<slug>_<operation>|`mcp_supratap_list_datasets`|
|14|Generated client|<Slug>Client|`SupraTapClient`|
|15|Generated test|tests/supra/<capability>/generated/<level>/<subject>.<type>.<size>.<integrity>.test.ts mirroring src/supra/<capability>/generated/, @generated header naming generator + definition source, DO NOT EDIT|`tests/supra/supratap/generated/component/dataset-list.contract.small.i2.test.ts`|
|15a|Custom test|tests/supra/<capability>/custom/<level>/<subject>.<type>.<size>.<integrity>.test.ts mirroring src/supra/<capability>/custom/, resident in exactly one owning capability, header rationale/owner/migration|`tests/supra/supratap/custom/component/dataset-list.contract.small.i2.test.ts`|
|15b|Hybrid test|tests/supra/<capability>/hybrid/<level>/ generated base + custom extension pair sharing subject/grammar through named seam, never mixed in one file; class homes per capability, never top-level generated/custom/hybrid|`tests/supra/supratap/hybrid/component/dataset-list.contract.small.i2.test.ts` pair|
|15c|Test subject|kebab operation/code subject; no issue/PR number in any test filename, reference only as code comment|`dataset-list`, never `dataset-list-9219`|

## Planning/delivery

| # | Entity | Rule | Example |
|---|---|---|---|
|16|Issue|SupraReg grammar|`[SupraHub: WisHub] Build`|
|17|PR|feat(slug):|`feat(supratap): list`|
|18|Branch|feat/<slug>-<entity>|`feat/supratap-dataset-list`|
|19|Migration|timestamp_slug|`20261225220000_supratap_dataset.sql`|
|20|Changelog|<issue>-<slug>.md|`8718-supratap.md`|

## Runtime surface

| # | Entity | Rule | Example |
|---|---|---|---|
|21|API endpoint|/api/v2/<slug>/<operation>|`/api/v2/supratap/list_datasets`|
|22|MCP tool|mcp_<slug>_<operation>|`mcp_supratap_list_datasets`|
|23|UI route|/<slug>/<entity>|`/supratap/datasets`|
|24|UI component|PascalCase|`SupraTapDatasetList`|
|25|Service|PascalCase+Service|`SupraTapDatasetService`|
|26|Job|<slug>.<entity>.<action>|`supratap.dataset.refresh`|
|27|Schedule|job+cadence|`supratap.dataset.refresh.daily`|
|28|Workflow|job grammar|`supratap.dataset.refresh`|
|29|Queue|<slug>.<entity>|`supratap.dataset`|
|30|Topic|event grammar|`supratap.dataset.refreshed`|

## Runtime observability

| # | Entity | Rule | Example |
|---|---|---|---|
|31|Event|<slug>.<entity>.<past>|`supratap.dataset.refreshed`|
|32|Exception|PascalCase|`SupraTapDatasetNotFound`|
|33|Error code|<slug>.<entity>.<reason>|`supratap.dataset.not_found`|
|34|Message code|same|`supratap.dataset.refresh_completed`|
|35|Metric|<slug>_<entity>_<measure>|`supratap_dataset_refresh_total`|
|36|Log|event code|`supratap.dataset.refresh_completed`|
|37|Trace|operation|`api_supratap_list_datasets`|
|38|Cache key|<slug>:<entity>:<id>|`supratap:dataset:42`|
|39|Env var|UPPER_SNAKE|`SUPRATAP_DATASET_REFRESH_INTERVAL`|
|40|Setting|config grammar|`supratap.dataset.page_size`|

## Data/content

| # | Entity | Rule | Example |
|---|---|---|---|
|41|Seed|<slug>-<entity>-seed|`supratap-dataset-seed`|
|42|Catalogue|<slug>-catalogue|`supratap-catalogue`|
|43|Report|<slug>-<entity>-report|`supratap-dataset-report`|
|44|Export|report+format|`supratap-dataset-report.csv`|

## Architectural layer / domain
- Data layer: table, column, migration, seed, catalogue
- Integration layer: operation, API, MCP, event, queue, topic
- Presentation layer: UI route/component, report, export
- Application layer: service, job, schedule, workflow
- Security layer: permission, role, exception, error
- Operations layer: metric, log, trace, cache, env var, setting
Operation = named action on entity, verb_entity, generates API/MCP/UI/job.

## Deployment / infrastructure / network / performance / environment
- Deployment: environment `prod|staging|dev`, release `<slug>-<version>`, workflow `ci-<slug>`, script `scripts/ci/<verb>-<entity>.mjs`
- Infrastructure: resource `<env>-<slug>-<entity>`, network `<env>-<slug>-net`
- Performance: budget `<slug>.<entity>.p95_ms`, load test `<slug>-<entity>-load`
- Observability separate operations: metric/log/trace/alert `<slug>.<entity>.<signal>`
- Operations: runbook `<slug>-<entity>-runbook`, incident `<slug>.<entity>.<severity>`

## Identity / registry
Identity `<slug>.<principal>`, One-Way register entry `<slug>.<entity>.<operation>`,
workflow `ci-<slug>-<action>`, script `scripts/ci/<verb>-<entity>.mjs`.
Yes belong here, generated registry names.

## Mapping
Slug+entity+operation generates all surfaces. Table=entity, operation=action.

## Equity, not Stock (owner-directed 2026-12-26)
The equity hub and every generated surface use Equity terminology only:
`EquityHub`, `equityhub`, `equity-hub`, `equities`, operation ids
`equityhub.*`. `StockHub`, `stockhub`, `stock-hub`, `stocks` as hub naming
are retired: no new occurrence in definition, generated API/MCP/client/UI,
routes/URLs, Ctrl+K, registry, tests, or docs. Existing occurrences are a
shrinking census cleared on touch through the one definition and
regeneration, never hand-renamed in generated output. Historical changelog
and archive entries keep their original names as records.

## Enforcement
Policy Gate CI and preflight census ratchet: Stock hub-naming census only
falls, new Stock hub naming fails. `scripts/ci/naming-conformance.mjs` does
not exist on main; naming it here as enforcement was a false claim, removed
until that gate is built and planted-violation proven in CI.
