# Conceptual data model — SupraHub platform

**Status:** v1, 2026-12-02. **Issue:** #6422 (partial delivery — section 1, conceptual model, of the 14-section contents list locked as [comment 7360741651](https://github.com/Qunsultant/cfagent/issues/6422#issuecomment-7360741651)). **Parent programme:** #6113. **Sources:** S0 census 2026-12-02 (main tip `54fe2f70`), picker census 2026-12-02 (main tip `9aeae1d0`), ADR 0035 (`docs/architecture/adr/data/0035-d1-first-write.md`).

**What this is:** the conceptual model — the business-level shape of the data. Subject areas, entities, and relationships, in business language. No tables, no columns, no types. The logical model (entities, attributes, keys, 3NF) and the physical model (D1 tables, PKs, FKs, migrations) are built by the #6113 slices (S1–S8) and assembled into #6422 at the end.

**Relation to `data-model.md`:** that document is the current-state reference. This document is the *target* conceptual shape. Where the two disagree, this document wins for the target and the slices close the gap.

**How to read the target:** one home per entity. The current state has 15 D1↔DO twin tables and picker lists defined in 2–6 homes each; the slices collapse each twin and each duplicated list to the one entity named here. Nothing here is copied from the old stores — new writes go to the D1 home, old rows are emptied at cutover (owner rulings 2026-11-25, 2026-12-02).

## 1. Subject areas

| # | Subject area | SupraStack capability |
|---|---|---|
| 1 | Identity & context | SupraWho, SupraSec |
| 2 | Runs & ledger | SupraRec, SupraFlo |
| 3 | Events & audit | SupraRec, SupraLin |
| 4 | Reports & knowledge | SupraKno |
| 5 | Screening & discovery | SupraBox, SupraTap |
| 6 | Providers & feeds | SupraTap, SupraExe |
| 7 | Products & billing | SupraPay, SupraSku |
| 8 | Settings & configuration | SupraSet, SupraReg |
| 9 | Research | SupraBox |
| 10 | Resources & telemetry | SupraLin, SupraAud |
| 11 | Trading & execution | SupraExe |
| 12 | Messaging & social | SupraSoc |

## 2. Entities by subject area

### 2.1 Identity & context (SupraWho, SupraSec)

- **Platform** — the deployment the data belongs to. There is no platform registry in code today; this entity is created by the masters slice.
- **Tenant** — the customer boundary. Today a string key carried on rows; becomes a master table.
- **User** — a person (or service identity) inside a tenant. Today keyed by `(internal_user_id, tenant_id)` in `agent_user_profiles`; becomes a master table.
- **Session** — one signed-in working session of a user. Migrates to D1 as part of the programme (SessionStore, #6131).
- **Identity Binding** — the link between a user and an external identity (broker login, IdP subject).
- **Identity Alias** — an alternate identifier for the same user.
- **Privacy Request** — an export or erasure request by a user, with its lifecycle (requested → completed).

### 2.2 Runs & ledger (SupraRec, SupraFlo)

- **Job** — a defined unit of work (a scheduled job, a scan, a feed run, a strategy run).
- **Run** — one execution of a job. The run ledger's canonical record.
- **Stage** — one stage inside a run, with its checkpoint.
- **Shard Job** — a unit of a run fanned out across shards.
- **Outcome** — the coded result of a run or stage (from the 278-code outcome catalog).
- **Run Record** — the single D1 ledger row for a run (the #6101 home).

### 2.3 Events & audit (SupraRec, SupraLin)

- **Event** — one thing that happened, recorded with its run and tenant.
- **Audit Record** — the durable, queryable audit entry for a run or action.
- **Ledger Projection** — a derived read view over the ledger (kept only where a named read path needs it; the #6099 projector is retired).

### 2.4 Reports & knowledge (SupraKno)

- **Report** — a produced document (screening report, research report, run summary).
- **Search Entry** — one indexed item in the agent search index (R2-backed, rebuildable).
- **Corpus Document** — a curated source document (seed corpus).
- **Memory** — a stored vector memory (Vectorize, derived and rebuildable).

### 2.5 Screening & discovery (SupraBox, SupraTap)

- **Screening Run** — one scan of a universe for setups.
- **Discovery Run** — one strategy-discovery execution.
- **Opportunity Scan** — one candidate setup found by a scan.
- **Screener Task** — one unit of screening work, with its value.
- **Watchlist** — a user's named list of symbols.
- **Universe** — a named symbol set a scan runs over.
- **Index List** — a stored index-constituent list.
- **Sector** — a GICS sector.
- **Exchange** — a trading venue.
- **Asset** — one tradable instrument (equity/stock — the canonical name is an open ruling, see §6).

### 2.6 Providers & feeds (SupraTap, SupraExe)

- **Data Provider** — a market-data source (broker or vendor).
- **Provider Route** — how a provider is reached for a given axis.
- **Feed Job** — a scheduled feed run (quotes, chains, fundamentals).
- **Schedule** — the timing rule for a job (cron, interval, trigger).
- **Quote** — one market quote.
- **Option Chain** — one expiry's chain for one underlying.

### 2.7 Products & billing (SupraPay, SupraSku)

- **Product** — one sellable product.
- **Price** — one price entry for a product.
- **Subscription Plan** — one plan a tenant subscribes to.
- **Billing Policy** — the billing rules for a tenant (typed settings).
- **Product Bundle** — a set of products sold together.
- **Tier** — one entitlement tier (freemium and above).
- **Quota** — one usage allowance (requests, runs) with its charges.
- **Ad** — one advertisement served on the platform (platform ads, external ads).

### 2.8 Settings & configuration (SupraSet, SupraReg)

- **Setting** — one schemaless setting (EAV stores: `mas_settings`, `research_settings`, `agent_billing_policy`).
- **Tenant Setting** — one typed per-tenant setting (typed table, not EAV).
- **Vocabulary** — one canonical list for a picker domain (17 domains).
- **Vocabulary Alias** — an alternate spelling for a vocabulary value.
- **Configuration** — one job definition, parameter, or catalogue entry (job catalogue, step registry).
- **Agent** — one agent class/surface in the fleet (the registered agent identity).
- **MCP Tool** — one callable tool in the MCP catalogue (the registered tool identity).

### 2.9 Research (SupraBox)

- **Research Run** — one research execution.
- **Research Finding** — one result produced by research.
- **Research Setting** — one schemaless research setting.

### 2.10 Resources & telemetry (SupraLin, SupraAud)

- **Resource Usage** — one measured resource operation (get/put/delete/consume/list), identified by time, namespace, operation, and caller.
- **Resource Namespace** — one usage bucket (sessions, broker-specific, …).
- **Telemetry Event** — one observed event (OTEL).
- **Usage Event** — one billable usage event.

### 2.11 Trading & execution (SupraExe)

- **Broker Account** — one linked brokerage account (one brokerage provider and later providers) a user's orders and positions hang off. Today only the login link exists (Identity Binding, §2.1); the account itself has no entity.
- **Order** — one broker order placed through the API (preview → placed → filled/cancelled).
- **Position** — one open holding in a broker account, against an Asset.
- **Trade** — one filled trade settling an Order.

### 2.12 Messaging & social (SupraSoc)

- **Message** — one Slack or social message sent or received.
- **Social Account** — one linked social identity a user's messages go through.
- **Referral** — one referral and its balance/rules (a user bringing the next user).

## 3. Relationships

The core chain is ADR 0035's: Platform → Tenant → User → Session → Job → Run → Report/Event.

```mermaid
erDiagram
    PLATFORM ||--o{ TENANT : has
    TENANT ||--o{ USER : has
    USER ||--o{ SESSION : opens
    USER ||--o{ IDENTITY-BINDING : links
    SESSION ||--o{ JOB : starts
    TENANT ||--o{ JOB : owns
    JOB ||--o{ RUN : executes
    RUN ||--o{ STAGE : contains
    RUN ||--o{ SHARD-JOB : fans-out-to
    RUN ||--o{ REPORT : produces
    RUN ||--o{ EVENT : emits
    RUN ||--o{ OUTCOME : ends-with
    RUN ||--o{ AUDIT-RECORD : audited-by
    RUN ||--o{ RESOURCE-USAGE : consumes
```

Screening and discovery:

```mermaid
erDiagram
    UNIVERSE ||--o{ ASSET : contains
    WATCHLIST ||--o{ ASSET : lists
    INDEX-LIST ||--o{ ASSET : lists
    ASSET }o--|| SECTOR : belongs-to
    ASSET }o--|| EXCHANGE : trades-on
    SCREENING-RUN }o--|| UNIVERSE : scans
    SCREENING-RUN ||--o{ OPPORTUNITY-SCAN : finds
    DISCOVERY-RUN ||--o{ OPPORTUNITY-SCAN : finds
    SCREENER-TASK }o--|| SCREENING-RUN : belongs-to
```

Providers, feeds, and schedules:

```mermaid
erDiagram
    DATA-PROVIDER ||--o{ PROVIDER-ROUTE : serves-through
    FEED-JOB }o--|| DATA-PROVIDER : pulls-from
    FEED-JOB }o--|| SCHEDULE : runs-on
    FEED-JOB ||--o{ QUOTE : collects
    FEED-JOB ||--o{ OPTION-CHAIN : collects
    JOB ||--o{ SCHEDULE : scheduled-by
    QUOTE }o--|| ASSET : prices
    OPTION-CHAIN }o--|| ASSET : underlies
```

Products, billing, and settings:

```mermaid
erDiagram
    PRODUCT ||--o{ PRICE : priced-by
    PRODUCT-BUNDLE ||--o{ PRODUCT : contains
    SUBSCRIPTION-PLAN ||--o{ TIER : grants
    TENANT ||--o{ SUBSCRIPTION-PLAN : subscribes-to
    TENANT ||--o{ BILLING-POLICY : billed-by
    TENANT ||--o{ QUOTA : limited-by
    TENANT ||--o{ TENANT-SETTING : configured-by
    TENANT ||--o{ SETTING : configured-by
    VOCABULARY ||--o{ VOCABULARY-ALIAS : also-known-as
```

Trading, execution, and messaging:

```mermaid
erDiagram
    USER ||--o{ BROKER-ACCOUNT : holds
    BROKER-ACCOUNT ||--o{ ORDER : places
    ORDER ||--o{ TRADE : settles-into
    BROKER-ACCOUNT ||--o{ POSITION : holds
    POSITION }o--|| ASSET : holds
    USER ||--o{ SOCIAL-ACCOUNT : links
    SOCIAL-ACCOUNT ||--o{ MESSAGE : sends
    USER ||--o{ PRIVACY-REQUEST : files
    TENANT ||--o{ REFERRAL : earns
    TENANT ||--o{ AGENT : runs
    AGENT ||--o{ MCP-TOOL : exposes
```

## 4. Capability mapping

Every entity maps to the capability that owns or uses it. The mapping is the SupraStack anchor for the slices: a slice that touches an entity names its capability in the issue, and the logical/physical models carry the tag per table.

| Capability | Subject areas | Entities |
|---|---|---|
| SupraReg | Settings & configuration | Vocabulary, Vocabulary Alias, Configuration, Agent, MCP Tool |
| SupraRec | Runs & ledger; Events & audit | Job, Run, Stage, Shard Job, Outcome, Run Record, Event, Audit Record, Ledger Projection |
| SupraWho | Identity & context | Platform, Tenant, User, Session, Identity Binding, Identity Alias |
| SupraSec | Identity & context | Platform, Tenant, User, Session |
| SupraTap | Screening & discovery; Providers & feeds | Universe, Index List, Sector, Exchange, Asset, Data Provider, Provider Route, Feed Job, Quote, Option Chain |
| SupraBox | Screening & discovery; Research | Screening Run, Discovery Run, Opportunity Scan, Screener Task, Watchlist, Research Run, Research Finding |
| SupraExe | Providers & feeds; Trading & execution | Data Provider (broker execution), Option Chain, Broker Account, Order, Position, Trade |
| SupraSoc | Messaging & social | Message, Social Account, Referral |
| SupraMkt | Products & billing | Ad |
| SupraFlo | Runs & ledger | Job, Run, Stage |
| SupraTik | Providers & feeds | Schedule, Feed Job |
| SupraKno | Reports & knowledge | Report, Search Entry, Corpus Document, Memory |
| SupraPay | Products & billing | Product, Price, Subscription Plan, Billing Policy, Tier, Quota |
| SupraSku | Products & billing | Product, Product Bundle, Tier |
| SupraSet | Settings & configuration | Setting, Tenant Setting, Configuration |
| SupraWay | Settings & configuration; Runs & ledger | Vocabulary, Schedule (dispatch mode), Stage |
| SupraLin | Events & audit; Resources & telemetry | Event, Audit Record, Resource Usage, Telemetry Event |
| SupraAud | Resources & telemetry | Resource Usage, Usage Event |
| SupraSim | Screening & discovery | Discovery Run, Opportunity Scan |
| SupraQue | Runs & ledger | Job, Shard Job |
| SupraCap | Products & billing | Quota, Subscription Plan |
| SupraPre | Screening & discovery | Opportunity Scan |
| SupraSyn | Settings & configuration | Configuration |
| SupraVia | Identity & context | Session, Identity Binding |
| SupraExp | Reports & knowledge | Report |
| SupraPub | Reports & knowledge | Report |

## 5. Target-shape notes

- **One home per entity.** Twins collapse to the D1 home; duplicated picker lists collapse to the vocabulary tables; the old stores are emptied at cutover, never copied.
- **Masters first.** Platform, Tenant, User, Session, and the broker/mode/asset/account masters exist before anything FKs to them (#6427, #7100).
- **Values from lists, or rejected.** Every picker value comes from its vocabulary table; a value outside the list is rejected, never defaulted or recorded as "unknown" (owner ruling 2026-12-02).
- **Integrity in the model.** PKs, FKs, NOT NULL, and domain CHECKs are declared in the logical/physical models; the conceptual model states the relationships they enforce.
- **No rules in the DB.** Validation and business rules live in application code (Q9); the model carries integrity only.

## 6. Open questions (not decided by this document)

- **Asset's canonical name** — `equity` vs `stock` (3 homes each). The picker census recommends `equity` with `stock` as an alias. Needs an owner ruling before S7 seeds the asset vocabulary.
- **TECH** — a universe in code, a sector in the vocabulary. Needs an owner ruling before S7 seeds universes/sectors.
- **One default per axis** — five conflicting default statements exist; S7 records one default per axis and deletes the other four.
- **Orphan counts** — the live orphan census is blocked on a credentialed run; S1's zero-orphan acceptance waits on it.
- **Caller domain list** — the `Resource Usage` caller domain does not exist yet; the S0 build enumerates actual caller values at call sites.

## 7. What comes next

- The **logical model** (entities, attributes, keys, 3NF) is written by the slices as they land (S1 spine, S3 keys, S4 join tables, S6 domains, S7 vocabularies + masters).
- The **physical model** (D1 tables, migrations, Drizzle mappings) is the slices' DDL.
- **#6422** assembles the full 14-section document at the end of the programme from the slices' outputs. This file is section 1 of that list, delivered early at the owner's direction.

#CDO-mha7
