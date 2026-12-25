# Data architecture design — standard data layer

- **Status:** target design, owner-directed 2026-12-20. Parent programme #6113 (ENEO); end-state assembly #6422.
- **Scope:** the data layer only. **This is an OLTP (transactional) data model.** It is not an analytical/OLAP model: dimensional modelling, star schemas, and snowflake schemas are out of scope at this time and enter only when analytics and reporting are built, as derived, rebuildable structures over this model — never as a second home for a fact, and never by denormalizing this model. This document defines what the data layer guarantees. It does not define how callers execute, wait, schedule, or present results — those belong above the data layer.
- **Relation to other documents:** `conceptual-data-model.md` is the target conceptual shape (subject areas, entities). `data-model.md` is the current-state reference. This document is the design contract both are judged against: integrity, transactional semantics, normalization, tenancy, and multi-node behaviour. Where current state disagrees with this contract, the gap is a defect to close in the programme slices, not an exception.

## 1. What the data layer is

A standard data layer. Nothing more is being built, and no other system's behaviour is the reference or the target.

The data layer provides exactly three guarantees:

1. **Integrity of the data, ensured by design** — invalid state cannot be written, whoever the writer is, from whichever node, in whichever order writes arrive.
2. **Transactional semantics, ACID compliant** — every operation is a unit of work that either completes wholly or not at all, isolated from concurrent operations, and durable once acknowledged.
3. **At least third normal form (3NF), zero exceptions** — every fact stored once, in one home, dependent on the key, the whole key, and nothing but the key.

And it must hold those guarantees in two deployment shapes:

4. **Multi-tenant** — many tenants in one deployment, with tenant isolation enforced by the data layer itself.
5. **Multi-node** — many application nodes against the same data, with no node holding authority, state, or locks that the data does not hold.

Explicitly **not** a data-layer concern: synchronous versus asynchronous execution. How a caller waits for a result is a property of the layer above. The data layer contract is operations with transactional semantics; it neither requires nor forbids any execution model above it, and no design decision in this layer is justified by one.

## 2. Principles

Principles govern every decision in this layer. A design that violates a principle is wrong even if it works; a conflict between principles is escalated, never silently traded off. The set below applies the TOGAF data architecture principles to this platform, followed by the platform's own data principles. Each principle states its rationale and its implications — what it forces in practice.

### 2.1 TOGAF data principles, applied

**P1. Data is an asset.** Data has value to the enterprise and is managed as an asset.
- Rationale: accurate, timely data is critical to trading, risk, billing, and audit decisions; its value is realized only when it is correct and complete.
- Implications: data quality is a design requirement, not a cleanup activity; every entity has an accountable owner capability; integrity (§3) and normalization (§5) are how the asset is protected.

**P2. Data is shared.** Users have access to the data necessary to perform their duties; data is shared across functions and capabilities.
- Rationale: shared data means one definition, one home, and consistent decisions across the platform; siloed copies diverge.
- Implications: one home per entity, one writer per table (§3); other capabilities consume through the owner's operations, never through private copies or projections maintained by hand; sharing never means shared write access.

**P3. Data is accessible.** Data is accessible for users to perform their functions, in the form they need.
- Rationale: data that cannot be reached, queried, or exported does not serve the business.
- Implications: every capability's data is reachable through its operations and surfaces (UI, API, download); accessibility is provided by the layers above over this contract, never by weakening constraints or exposing raw tables as the interface.

**P4. Data trustee.** Each data entity has a trustee accountable for its quality, definition, and lifecycle.
- Rationale: shared data without accountable ownership decays; somebody must answer for correctness.
- Implications: the owning capability is the trustee for its tables — definition, constraints, seed, migration, and retirement; trusteeship is recorded in the census and machine-checked as the writer set.

**P5. Common vocabulary and data definitions.** Data is defined consistently throughout the enterprise, and definitions are understandable and available to all users.
- Rationale: inconsistent definitions make shared data unusable and decisions incomparable.
- Implications: one vocabulary per domain as master tables (§5); canonical names platform-wide (e.g. `equity` is the asset vocabulary; a sector is never a universe); definitions live in one standards home, referenced — never restated per issue or per table.

**P6. Data security.** Data is protected from unauthorized use and disclosure, in accordance with policy.
- Rationale: tenant data, credentials, and trading/billing records require protection by design, not by caller discipline.
- Implications: tenant isolation is structural (§6); no credentials or secrets are stored as data; access is scoped inside the data layer, fail-closed; audit of consequential operations is data, under the same integrity rules.

**P7. Technology independence.** The data architecture is independent of the technology choices that implement it.
- Rationale: engines, vendors, and deployment shapes change; the model and its guarantees must survive the change.
- Implications: portable ANSI/ISO SQL, dialect behind the adapter boundary (§7); guarantees in this document are properties of the design, not of one vendor's engine; no design decision rests on execution model above the layer (§1).

### 2.2 Platform data principles

**P8. Integrity by design.** Invalid state cannot be written; integrity is ensured by schema and statement design, never proven afterwards by audit or repaired by jobs. (Detail: §3.)

**P9. ACID transactional semantics.** Every operation is a unit of work — atomic, consistent, isolated, durable — and idempotent under retry. (Detail: §4.)

**P10. At least 3NF, zero exceptions.** Every fact stored once, in one home; no denormalization; performance from indexes and structure. Integrity over performance. (Detail: §5.)

**P11. Structure before runtime.** The data model is designed and built in 3NF first — entities, keys, constraints, domains, tenant scoping — and only then is the runtime layer built over it to deliver the transactional guarantees. Runtime mechanisms never compensate for a structure that cannot hold integrity; if the structure cannot enforce it, the structure is fixed first. (Detail: §8.)

**P12. One of everything.** One data model, one runtime layer, one transaction mechanism, one id-minting mechanism, one catalogue per domain. Reuse, enhance, and consolidate before building anything new; no per-capability variants of a platform mechanism.

**P13. Multi-tenant and multi-node by construction.** Tenancy and node count are properties the design holds under, not features added later. (Detail: §6, §7.)

**P14. No fabricated or silent state.** No defaults standing in for facts, no sentinels, no silent fallbacks, no partial application. A write that cannot be correct fails visibly and wholly.

## 3. Integrity by design

Integrity is a property of the schema and the write statements, established before any writer runs — not a property verified afterwards by audit, reconciliation, or repair jobs.

- **Constraints enforce, code validates.** Primary keys, foreign keys, unique constraints, and check constraints in the database reject invalid state at write time. Application validation exists to give good errors, never as the only line of defence: a writer that bypasses validation still cannot write invalid data.
- **Every value from a defined domain.** Enumerated values come from vocabulary/master tables referenced by foreign key, or from check constraints. No free-text status, no `unknown`, no sentinel, no default standing in for a missing fact. A value outside its domain is rejected, not stored.
- **Identifiers are never null and never reused.** Every entity has a primary key minted one way platform-wide; references are foreign keys to that key, never copied names or JSON documents. A JSON document is never a primary or foreign key.
- **One writer per table.** Each table has exactly one owning capability and one write path. Other capabilities read through the owner's operations; they never write the table directly. The writer set is machine-checked (census pin), so a second writer cannot appear silently.
- **No silent fallback.** A write that cannot satisfy its constraints fails visibly and wholly. The data layer never substitutes, approximates, zero-fills, or partially applies.

## 4. Transactional semantics (ACID)

- **Atomicity — unit of work.** Every operation that changes more than one row executes as one transaction (one batch). There is no sequence of independently-committed statements whose interruption leaves partial state. If any part fails, none of it persists.
- **Consistency — constraints hold at every commit.** A transaction may pass through no state that violates a constraint at commit time. Referential integrity is enforced by the database on every write, including deletes (restrict or cascade is a declared schema decision per relationship, never implicit).
- **Isolation — the database arbitrates concurrency.** No check-then-write: an operation never reads, decides in application code, then writes on the assumption nothing changed in between. Decisions are expressed in the write statement itself:
  - insert-or-ignore / insert-or-update via `ON CONFLICT` against a unique constraint, so concurrent identical writes converge to one outcome;
  - claim/lease via a single conditional `UPDATE ... WHERE <still claimable>` whose affected-row count decides the winner;
  - optimistic concurrency via a version column: `UPDATE ... WHERE id = ? AND version = ?`, incrementing version; zero rows affected means a concurrent writer won and the operation retries or fails — it never overwrites blindly.
- **Durability — acknowledged means persisted.** Once an operation is acknowledged, its result survives node failure, restart, and redeploy. Nothing acknowledged lives only in node memory, a local file, or a cache.
- **Idempotency under retry.** Every write operation is safe to retry after an ambiguous failure (timeout, node death mid-response): replaying it produces the same final state, not a duplicate. Natural unique keys and idempotency keys carried on the operation are the mechanism; the unique constraint is the arbiter.
- **One store per transaction.** A unit of work never spans two stores. There is no dual-write and no cross-store atomicity pretence: an entity has one home, and its transaction completes there. Anything derived elsewhere is rebuilt from the home, never co-written.

## 5. Normalization (3NF, zero exceptions)

- Every table is in at least 3NF: atomic values (1NF), every non-key attribute dependent on the whole key (2NF), no transitive dependencies (3NF). The exception list is expected to be empty; a candidate exception gets an elimination path, not an acceptance.
- **No denormalization.** No copied attributes, no stored aggregates that can be derived, no JSON columns holding structured facts that belong in rows. Performance is achieved with indexes and structure, never by storing a fact twice. Integrity over performance, always.
- **Repeating groups are tables.** Lists, sets, and many-to-many relationships are join tables with foreign keys, never delimited strings or JSON arrays.
- **Vocabularies are data.** Pickers, statuses, types, and catalogues are master tables seeded from canonical seed, referenced by foreign key — one catalogue per domain, defined once.
- **History is rows, not overwrites, where the domain requires it** — versioned/audited entities keep their prior states as rows with validity, under the same normalization rules.

## 6. Multi-tenant guarantees

The data layer supports a multi-tenant deployment by construction; tenancy is not an application-level filter that a caller can forget.

- **Tenant is a master entity.** Every tenant-owned row carries a non-null `tenant_id` foreign key to the tenant master table. Platform-owned reference data is explicitly platform-scoped, never tenant-owned by accident.
- **Isolation is structural.** Unique constraints and foreign keys on tenant-owned tables include `tenant_id` (composite keys), so:
  - a row in one tenant can never reference a row in another — the foreign key itself rejects it;
  - natural keys are unique per tenant, so tenants cannot collide with or probe each other's identifiers.
- **Tenant context is required and fail-closed.** Every operation executes under an explicit tenant context supplied to the data layer; an operation without one is rejected, never defaulted. Reads and writes are scoped by that context inside the data layer, not by caller discipline.
- **No cross-tenant operation exists** in the data layer contract. Platform administration across tenants is a separate, explicitly privileged surface, audited as such — not a flag on ordinary operations.
- **Tenant lifecycle is data:** provisioning seeds the tenant's reference rows from canonical seed idempotently; suspension and erasure are operations on the tenant's rows under the same transactional rules, provable from the data itself.

## 7. Multi-node guarantees

Any number of application nodes may serve the same deployment concurrently. The data layer makes node count and node identity irrelevant to correctness.

- **Nodes are stateless with respect to data.** No node holds authoritative state, in-memory locks, local files, or cached copies that a write depends on. A node can die at any point; the only consequence is an operation that either committed wholly or not at all (§4).
- **The database is the sole arbiter.** Concurrency control lives in constraints and atomic statements (§4), never in node coordination, leader election in application code, or "only one node runs this" assumptions. Two nodes executing the same operation concurrently produce one correct outcome by construction.
- **Work claiming is a data operation.** Queues, schedules, and leases are rows claimed by conditional update with expiry; a dead node's claim expires and another node takes over. No node-local timers are the record of anything.
- **Clocks are not trusted for correctness.** Ordering and conflict decisions use database-assigned sequence/version values, not node wall-clocks. Timestamps are recorded facts (ISO 8601, UTC), never concurrency mechanisms.
- **Schema change is deployment, not runtime.** Schema is created and migrated pre-deploy by the migration mechanism, identically for every node; application code never issues DDL. All nodes run against the same schema version, and a migration is backward-compatible for the duration of a rolling deploy.
- **Portability:** statements are portable ANSI/ISO SQL (the subset the standard names); dialect specifics live behind the adapter boundary only, so the guarantees above are properties of the design, not of one vendor's engine.

## 8. Build order — structure first, then runtime

The layer is built in two phases, in this order, per domain. The order is a principle (P11), not a scheduling preference: transactional guarantees cannot be retrofitted onto a structure that cannot hold integrity, and runtime code written against an unnormalized model encodes the model's defects permanently.

**Phase 1 — structure in 3NF.** Design and build the data model first:
- entities, relationships, and subject areas from the conceptual model, refined to a logical model in at least 3NF (§5);
- physical schema: tables, primary keys, foreign keys, unique and check constraints, domains as vocabulary/master tables, tenant scoping as composite keys (§6);
- one home per entity, one writer per table, recorded in the census;
- canonical seed for reference data, idempotent and re-runnable, so the structure can be created empty and seeded at any time;
- schema delivered pre-deploy by the migration mechanism; no runtime DDL.

Phase 1 is complete for a domain when the schema alone — with no application code running — already rejects invalid, cross-tenant, duplicate, and out-of-domain state.

**Phase 2 — runtime layer over the structure.** Build the one runtime layer that delivers the transactional guarantees (§4) over the Phase 1 structure:
- unit-of-work execution: every multi-row operation submitted as one transaction;
- atomic statement patterns (conflict-targeted upserts, conditional claims, version-guarded updates) as the only write shapes the runtime offers;
- idempotency handling: operation keys checked against unique constraints, safe retry after ambiguous failure;
- tenant-context enforcement: context required, fail-closed, scoping applied inside the layer;
- typed errors for constraint rejection, concurrency loss, and domain violation — failures visible, never substituted or partially applied.

The runtime is one mechanism platform-wide (P12), reused by every capability; capabilities supply operations, never their own transaction, locking, or retry machinery. The runtime contains no business rules and no execution-model assumptions: how callers wait, schedule, or present results remains above the layer (§1).

A domain's consumers move onto the new structure only when both phases conform for that domain. Structure without runtime is not done; runtime over unnormalized structure is not started.

## 9. What conformance means

A slice conforms when, for every table and operation it touches:

- the schema is 3NF with constraints, domains, and tenant scoping as above;
- every multi-row operation is one transaction; every write is atomic-statement or version-guarded; every operation is idempotent under retry;
- the table has one writer, machine-checked;
- no node-local state, lock, timer, or clock participates in correctness;
- nothing in the slice's justification rests on execution model above the layer.

Conformance is checked by pins over the schema and statement catalogue (writer census, portable-SQL pin, DDL/DML externalization) and against the numbered requirements: design-time (DT-1…DT-13), runtime (RT-1…RT-10), performance (PF-1…PF-6), security (SC-1…SC-7) — the pins guard the design; they are not a substitute for it.

## 10. Sources — TOGAF and DAMA-DMBOK

Requirements in this document are drawn from two established bodies of practice, plus platform rulings where they are stricter. Every requirement in §11–§14 carries its source tag; a requirement with no source is not added.

- **[TOGAF]** TOGAF data architecture principles (§2.1) and its data architecture discipline: conceptual/logical/physical models, data entity and component catalogues, matrices of entity-to-capability and entity-to-application, and architecture governance over change.
- **[DMBOK]** DAMA-DMBOK knowledge areas, applied as follows:
  - *Data Governance* — ownership/trusteeship, stewardship, policy and standards enforcement (§2 P4, §11).
  - *Data Architecture* — models at conceptual, logical, physical levels; one architecture, governed evolution (§8, §11).
  - *Data Modeling and Design* — normalization, keys, constraints, naming and definition standards (§5, §11).
  - *Data Storage and Operations* — availability, backup/recovery, retention, lifecycle, performance management (§12–§13).
  - *Data Security* — classification, access control, protection of sensitive data, audit (§14).
  - *Data Integration and Interoperability* — one definition shared across capabilities; integration through owner operations, not copies (§2 P2/P5).
  - *Reference and Master Data* — vocabularies and master entities as governed data (§5, §6).
  - *Metadata* — definitions, lineage, and catalogues as first-class, machine-checked where possible (§11).
  - *Data Quality* — accuracy, completeness, consistency, timeliness measured against defined dimensions; defects prevented by design, measured by checks (§11, §12).
  - *Documents and Content* and *Data Warehousing and Business Intelligence* — applicable only where the platform stores documents or analytical copies; analytical copies, where they exist, are derived and rebuildable, never a second home for a fact (§4).
- **[Platform]** Owner rulings recorded in the programme: 3NF zero exceptions, integrity over performance, one of everything, structure before runtime, sync/async above the layer.


### 10.1 Standards register

Adopted standards govern the requirements tagged with them; reference standards inform design but do not govern. Analytical-modelling standards are explicitly deferred: this is an OLTP model (§1, DT-13).

**Adopted**

| Standard | Governs | Requirements |
|---|---|---|
| TOGAF (data architecture) | Principles, model levels, catalogues, governance | §2.1, DT-4, DT-5, DT-9 |
| DAMA-DMBOK | Knowledge areas: governance, architecture, modelling, storage/operations, security, integration, reference/master, metadata, quality | §10, DT-1…DT-9, RT-4…RT-9 |
| ISO/IEC 11179 | Metadata registries: definition, naming, administration of data elements | DT-5, P5 |
| ISO/IEC 25012 | Data-quality characteristics | DT-7, RT-7, PF-5 |
| ISO/IEC 9075 (SQL, incl. temporal) | Statement language, temporal/history modelling | DT-12, PF-6 |
| ISO 8601 | Date/time representation | DT-12 |
| Object-Role Modeling (fact-based) | Conceptual modelling method | DT-12, §8 Phase 1 |
| FIBO (EDM Council/OMG) | Reference vocabulary for financial entities only — not the whole model, never imported as schema | DT-11, P5 |
| ISDA Common Domain Model | Reference model for trading product/event/lifecycle only | DT-11 |
| ISO 6166 / 17442 / 10383 / 4217 / 3166, FIGI | Securities, entity, exchange, currency, country, instrument identifiers | DT-11, DT-3 |
| ISO/IEC 27001 + 27701 | Information-security and privacy management controls | SC-1…SC-7 |
| Privacy regulation (GDPR/CCPA class) | Erasure, export, purpose limitation as design inputs | DT-8, SC-6 |

**Reference only**

| Standard | Use |
|---|---|
| Zachman Framework | Completeness checklist across perspectives; TOGAF governs process |
| DCAM (EDM Council) | Capability-maturity yardstick to score this layer honestly |
| ISO 20022, FIX | Interface data dictionaries informing entity definitions (DT-11) |
| RDF/OWL/SKOS, schema.org | Inherited through FIBO; not a storage model |

**Deferred — analytical layer, not this model**

| Standard/technique | When |
|---|---|
| Kimball dimensional modelling, star/snowflake schemas | Only when analytics/reporting is built, as a derived OLAP layer over this OLTP model |
| Data Vault, Anchor Modeling | Analytical/history techniques; auditability ideas may inform history tables, structures do not enter the OLTP model |


### 10.2 Open / industry data models — adoption assessment

No open data model is adopted wholesale as our implementation schema. None exists that is a complete, production-grade OLTP model for this platform; importing one would import its assumptions and violate P11/P12. Industry models are used as reference vocabulary and pattern sources, scoped to their domain:

| Model | Domain | Disposition |
|---|---|---|
| FIBO | Financial concepts | Reference mapping for financial entities only (DT-11) |
| ISDA CDM | Derivatives/trading lifecycle | Reference mapping for trading entities only (DT-11) |
| FpML | Derivatives messaging | Interface reference; definitions inform entities, not storage |
| FIX / ISO 20022 | Trading / financial messaging | Interface dictionaries (DT-11) |
| MDDL (FISD) | Market-data definitions | Reference for market-data entities |
| FDX / Open Banking | Consumer financial data sharing | Reference only if/when that surface exists |
| BIAN | Banking service landscape | Reference for capability boundaries, not data structure |
| Silverston Universal Data Models; Hay Data Model Patterns; Fowler Analysis Patterns | Generic domains: party, product, order, billing, accounting | Pattern source for Phase 1 design; adapted into our 3NF model, never copied as schema |
| ACORD, HL7 FHIR, TM Forum SID, ARTS | Insurance, health, telecom, retail | Not applicable — named so the assessment is complete |

Rule: reference models inform definitions and patterns; our model remains one 3NF OLTP model designed under §2 principles. A mapping to a reference concept is recorded in metadata (DT-5); the reference model never becomes a second home, a generated schema, or a runtime dependency.

**Leveraging, not just referencing.** Where a proven specification already defines a concept we need, we leverage it — we do not redefine it locally and we do not leave the specification unused:

- **Definition alignment:** a financial entity's definition is taken from FIBO/CDM where one exists; a local definition that differs must state the difference and why, in metadata. Silence means the specification's definition applies.
- **Vocabulary from specification:** enumerated values that a specification enumerates (instrument types, corporate-action types, order/event types, identifier schemes) are seeded from that enumeration into the vocabulary master (DT-3), extended only by governed addition.
- **Mapping recorded and checked:** every financial entity records its FIBO/CDM concept mapping (DT-5); Phase 1 design review checks the mapping exists and the structure can represent the specification's distinctions (e.g. option contract vs option position vs exercise event are different entities because the specification distinguishes them).
- **Identifier schemes from specification:** external identifiers use the ISO schemes (DT-11); provider codes are stored as provider-scoped aliases mapped to the standard identifier, never as the entity key.
- **Pattern reuse:** generic-domain structures (party, product, order, billing) start from the proven pattern (Silverston/Hay/Fowler) and adapt; starting from a blank page where a proven pattern exists requires justification.


### 10.3 Governance and operations frameworks — ITIL, COBIT, and related

Data design alone does not keep data correct in production; governance and operations frameworks supply that discipline. Each is applied scoped to what it actually governs — none replaces TOGAF/DMBOK for the model itself.

| Framework | What it governs here | Applied as |
|---|---|---|
| **COBIT 2019** | Governance and management of enterprise IT | APO14 *Managed Data* is the direct objective: data governance, architecture, quality, and lifecycle under COBIT control objectives; EDM (evaluate/direct/monitor) for principle conflicts escalated under §2; APO12 risk, APO13 security, BAI06 change, DSS01 operations, DSS05 security services, MEA01 performance monitoring, MEA03 compliance map to RT/SC requirements |
| **ITIL 4** | Service management practices around the data layer | Incident/problem management for data defects (a data-quality violation is an incident with problem record, not a silent fix); change enablement for schema migration (DT-9); service configuration management — the census/catalogues are the configuration record; monitoring and event management for RT-7 quality checks; capacity/availability management for PF-3/RT-6; release management for rolling deploy (§7); service continuity for backup/restore (RT-6) |
| **BCBS 239** (Basel risk-data aggregation) | Risk data aggregation and reporting principles for banks | Applied as design discipline for risk/trading data: accuracy and integrity, completeness, timeliness, adaptability, governance — mapped into DT-7 quality characteristics for risk entities |
| **DCAM / CDMC** (EDM Council) | Data-management capability maturity, incl. cloud | Maturity scoring of this layer; gaps in §15 tracked as capability gaps |
| **NIST CSF / SP 800-53** | Cybersecurity controls | Control mapping behind SC-1…SC-7 alongside ISO/IEC 27001/27701 |
| **IT4IT** | IT value-chain reference architecture | Reference for how data operations fit the wider IT operating model; not a data standard |
| **SOX ITGC** (where applicable) | Financial-reporting IT controls | Change/access/operations controls over billing and ledger data if/when in scope |

Rule: frameworks govern process and control; they never override §2 principles or the model requirements. A framework practice that conflicts with a principle is escalated under §2, not adopted silently.

## 11. Design-time requirements

Requirements satisfied when the model and schema are designed, before runtime code exists. Each is checkable from the schema and catalogues alone.

- **DT-1 [DMBOK Modeling][Platform]** Every domain has conceptual, logical, and physical models; the logical model is in at least 3NF, zero exceptions (§5).
- **DT-2 [DMBOK Modeling]** Every entity has a defined primary key, foreign keys for every relationship, unique constraints for every natural key, and check constraints or vocabulary foreign keys for every domain (§3).
- **DT-3 [DMBOK Reference/Master][TOGAF P5]** Vocabularies, statuses, and catalogues are master tables with canonical seed; one definition per concept platform-wide.
- **DT-4 [DMBOK Governance][TOGAF P4]** Every table has a named trustee capability and exactly one writer, recorded in the census and machine-checked.
- **DT-5 [DMBOK Metadata][TOGAF]** Definitions, ownership, lineage, and entity-to-capability mapping live in catalogues; naming follows the one naming standard; definitions are referenced, never restated.
- **DT-6 [DMBOK Security][Platform]** Tenant scoping is designed into keys (composite unique/FK including `tenant_id`); data classification (public, internal, tenant-confidential, secret) is assigned per entity at design time (§6, §14).
- **DT-7 [DMBOK Quality][ISO/IEC 25012]** Data-quality characteristics per entity are defined at design time from ISO/IEC 25012 — accuracy, completeness, consistency, credibility, currentness, accessibility, compliance, confidentiality, efficiency, precision, traceability, understandability, availability, portability, recoverability — with the constraint or check that enforces each applicable characteristic; quality is prevented by design first, measured second.
- **DT-8 [DMBOK Storage/Operations]** Retention, archival, erasure, and lifecycle are designed per entity, including tenant erasure provable from the data (§6).
- **DT-9 [TOGAF][Platform]** Schema change is designed as pre-deploy migration, backward-compatible through rolling deploy; no runtime DDL (§7).
- **DT-10 [Platform]** No design decision rests on execution model above the layer; no structure encodes a single-node or single-tenant assumption.
- **DT-11 [FIBO][ISDA CDM][ISO identifiers]** Financial entities only (instruments, trading, positions, market data, corporate actions) map to FIBO reference concepts and, for trading lifecycle, ISDA CDM; FIBO/CDM do not govern the rest of the model (identity, runs, schedules, audit, settings, billing) and are reference vocabularies, never imported as schema; external identifiers are ISO-standard identifiers in master tables — ISIN (ISO 6166), LEI (ISO 17442), MIC (ISO 10383), currency (ISO 4217), country (ISO 3166), FIGI — never a provider's private code as the key. ISO 20022 and FIX data dictionaries inform entity definitions at interfaces.
- **DT-12 [ORM][DMBOK Modeling]** Conceptual modelling is fact-based (Object-Role Modeling): facts, roles, and constraints are verbalized and validated before tables are derived, so the logical model reaches 3NF by construction. Dates/times follow ISO 8601; SQL follows ISO/IEC 9075 including its temporal model where history is required.
- **DT-13 [Platform]** OLTP only: no dimensional, star, or snowflake structures, no analytical aggregates stored in this model. Analytics/reporting structures, when built, are a separate derived layer over this model.

## 12. Runtime requirements

Requirements the one runtime layer (§8 Phase 2) must satisfy for every operation, every capability, every node.

- **RT-1 [Platform][DMBOK Storage/Operations]** ACID unit of work: multi-row operations execute as one transaction; partial application is impossible (§4).
- **RT-2 [Platform]** Atomic write shapes only: conflict-targeted upserts, conditional claims, version-guarded updates; no check-then-write (§4).
- **RT-3 [Platform][DMBOK Quality]** Idempotency: every operation safe to retry after ambiguous failure; duplicates prevented by unique constraints, not by caller memory.
- **RT-4 [DMBOK Security][Platform]** Tenant context required and fail-closed on every operation; scoping enforced inside the layer (§6).
- **RT-5 [DMBOK Governance]** Constraint, domain, and concurrency failures surface as typed, visible errors; no silent fallback, substitution, or zero-fill (P14).
- **RT-6 [DMBOK Storage/Operations]** Availability and recovery: acknowledged writes are durable; backup and restore are defined operations with tested recovery; a restored database is seedable/consistent to a known point, never hand-repaired into correctness.
- **RT-7 [DMBOK Metadata][DMBOK Quality]** Lineage and audit: consequential operations record who/what/when as data under the same integrity rules; data-quality checks run as scheduled operations over the model, reporting violations of DT-7 dimensions.
- **RT-8 [Platform]** Multi-node correctness: no node-local state, lock, timer, or clock participates in correctness; work claiming by conditional-update lease with expiry (§7).
- **RT-9 [DMBOK Integration]** Integration through owner operations only; no direct cross-capability table access, no dual-write, no hand-maintained copies (§4).
- **RT-10 [Platform]** The runtime is one mechanism platform-wide (P12); capabilities supply operations, never their own transaction, locking, or retry machinery.

## 13. Performance requirements

Performance is achieved within the integrity design, never by trading it away (P10: integrity over performance).

- **PF-1 [Platform][DMBOK Storage/Operations]** Indexes on foreign-key and access-path columns are part of the physical design; query plans for defined access paths are reviewed at design time, not after slowdowns.
- **PF-2 [Platform]** No denormalization, stored aggregate, or JSON shortcut for speed; a measured performance problem is solved by index, structure, or access-path redesign — or escalated as a principle conflict, never silently excepted.
- **PF-3 [DMBOK Storage/Operations]** Workload characteristics per domain (volume, growth, read/write mix, latency need) are stated at design time; capacity and retention (DT-8) are sized from them.
- **PF-4 [Platform]** Transactions are short and bounded: a unit of work touches the rows its operation owns, holds no transaction open across caller interaction, and never locks beyond its statement/transaction scope.
- **PF-5 [DMBOK Quality]** Timeliness is a quality dimension (DT-7): freshness requirements per entity are defined, and staleness is visible, never presented as current.
- **PF-6 [Platform][TOGAF P7]** Portable SQL only; performance features specific to one engine are used, if at all, behind the adapter boundary and never change semantics.

## 14. Security requirements

Data is secure by design: classification, isolation, access, and audit are properties of the layer, not of caller discipline.

- **SC-1 [DMBOK Security][TOGAF P6]** Classification per entity at design time (DT-6) drives handling: tenant-confidential data is tenant-scoped structurally (§6); secrets and credentials are never stored as data.
- **SC-2 [DMBOK Security][Platform]** Least-privilege access: each capability's operations reach only its own tables; cross-capability access goes through owner operations (RT-9); platform administration across tenants is a separate privileged, audited surface (§6).
- **SC-3 [DMBOK Security]** Authentication and authorization context is required for every operation and enforced inside the layer together with tenant context (RT-4); absence fails closed.
- **SC-4 [DMBOK Security][DMBOK Governance]** Auditability: consequential reads/writes are recorded as integrity-protected data (RT-7); audit records are append-only under the same constraint rules.
- **SC-5 [DMBOK Security]** Protection in transit and at rest is a deployment requirement of the store; the layer never weakens it by copying sensitive data into logs, errors, or derived stores. Logs and errors carry no credentials, secrets, or tenant-confidential payloads.
- **SC-6 [DMBOK Security][Platform]** Erasure and retention (DT-8) are enforceable operations: tenant erasure removes or irreversibly anonymizes that tenant's rows provably, without affecting other tenants.
- **SC-7 [TOGAF P6][Platform]** No security decision rests on obscurity of identifiers; unguessable ids are not an access control. Access control is SC-2/SC-3, enforced on every operation.

## 15. Known gaps against this contract

Stated honestly, as of 2026-12-20; each closes in its programme slice:

- The model is not yet fully 3NF: JSON columns remain outside the transactional conversion set; counters/aggregates (S5), integrity completion (S6), vocabularies and seed (S7), and EAV elimination (S8) are ahead in #6113.
- Not every existing write path is yet one transaction or atomic-statement based; write paths are brought under §4 as slices touch them, and no consumer moves onto a write path that does not conform.
- Tenant scoping is not yet structural on every tenant-owned table (composite keys including `tenant_id`); it is applied domain by domain with the normalization work.
- Until the model has one home per entity, cross-store operations exist in the current state; they are migration residue, not design, and disappear with the exit slices.
- Classification (DT-6/SC-1), per-entity quality dimensions (DT-7), retention/erasure design (DT-8/SC-6), and workload statements (PF-3) are not yet recorded for every domain; they are completed domain by domain in Phase 1 (§8).
- Backup/restore as a tested operation (RT-6) and scheduled data-quality checks (RT-7) are not yet uniformly in place.

#CDO-mha7
