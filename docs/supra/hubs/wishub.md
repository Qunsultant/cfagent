---
type: hub
hub: wishub
owner: CDO-mha7
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  hubs-overview: README.md
issue: "#7665"
---

# WisHub — Data and knowledge hub (CDO-mha7 lane)

Owner lane: CDO-mha7 (`lane:cdo-mha7`). Hub document created
2026-12-28 under the Composable Platform Program (#7665), completing
the hub-document set named in [`../suprahub.md`](../suprahub.md) §1,
where WisHub was listed with its hub document owed. Capability
detail stays in the capability documents; this document defines the
hub and links them. Hubs overview: [README.md](README.md).
Ownership table: [`../suprahub.md`](../suprahub.md) §1. Daily
optimization sequence:
[`../../plans/composable-platform-program.md`](../../plans/composable-platform-program.md).

## Purpose

WisHub is the data and knowledge hub of SupraHub: ingest and
classify data, curate knowledge, and hold the one run ledger and
its lineage. It is the `PLT-WISHUB` platform product in the
hierarchy defined in [`../suprahub.md`](../suprahub.md); products
and features delivered by its capabilities map to it in the
SupraReg generated mapping, both ways.

## 1. Capabilities owned

- **SupraTap** ([`../supratap.md`](../supratap.md)) — market-data
  ingestion and normalization: providers, feeds, universes/index
  lists, and feature inputs; holds provider data and stored copies.
  Feed jobs are provider×dataset only; the universe is run input.
- **SupraKno** ([`../suprakno.md`](../suprakno.md)) — institutional
  memory: reports, search, and stored knowledge; the searchable
  record.
- **SupraLin** ([`../supralin.md`](../supralin.md)) — lineage,
  observability, and audit trace over SupraRec records; it observes
  and traces, never executes, and does not own the run ledger.
- **SupraRec** ([`../suprarec.md`](../suprarec.md)) — the platform's
  single run-ledger contract: what a run record is, what each stage
  must record, where those records live (decided 2026-12-02: the
  ledger contract follows the data store, not the engine). D1 holds
  checkpoint/run/stage records; R2 holds bodies only, linkage shown.

## 2. Consumes

SupraFlo (ingestion and curation jobs run on it, R2 residency),
SupraQue (ingest and change events), SupraReg (one registry),
SupraSet (one configuration), SupraSec/SupraWho (security and
identity context), SupraVia (generated gateway operations; no
hand-built gateway). Data flow: SupraTap → SupraRes.

## 3. Daily optimization role

WisHub slices ride the daily loop in the plan: P2 (homes, seeds,
config), P4 (D1-only, FK integrity, canonical seed), P5 (feeds),
P6 (archive resolution in touching PRs). Measures owned here:
non-resident files in WisHub homes, feed delete-and-rerun counts,
ledger completeness (stage records with counts, Stages > 0),
lineage coverage. Evidence feeds the OrgHub dashboard trend;
OrgHub owns the trend, WisHub owns its measures.

## 4. Boundaries

- All durable data in D1 on the ORM foundation; no hand-rolled
  raw-SQL track beside it; never remove an FK to make a run pass.
- Seed definitions live in the owning capability `seeds/` home;
  SupraReg owns the one seeding engine; smart seeding in one table
  per thing.
- SupraSku is a listing capability only; WisHub planning/delivery
  tracking lives in the plan, the tracking register, and GitHub
  issues — never in a listing surface.
