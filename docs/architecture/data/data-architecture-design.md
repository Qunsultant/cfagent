# Data architecture design — standard data layer

- **Status:** target design, owner-directed 2026-12-20. Parent programme #6113 (ENEO); end-state assembly #6422.
- **Scope:** the data layer only. This document defines what the data layer guarantees. It does not define how callers execute, wait, schedule, or present results — those belong above the data layer.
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

## 2. Integrity by design

Integrity is a property of the schema and the write statements, established before any writer runs — not a property verified afterwards by audit, reconciliation, or repair jobs.

- **Constraints enforce, code validates.** Primary keys, foreign keys, unique constraints, and check constraints in the database reject invalid state at write time. Application validation exists to give good errors, never as the only line of defence: a writer that bypasses validation still cannot write invalid data.
- **Every value from a defined domain.** Enumerated values come from vocabulary/master tables referenced by foreign key, or from check constraints. No free-text status, no `unknown`, no sentinel, no default standing in for a missing fact. A value outside its domain is rejected, not stored.
- **Identifiers are never null and never reused.** Every entity has a primary key minted one way platform-wide; references are foreign keys to that key, never copied names or JSON documents. A JSON document is never a primary or foreign key.
- **One writer per table.** Each table has exactly one owning capability and one write path. Other capabilities read through the owner's operations; they never write the table directly. The writer set is machine-checked (census pin), so a second writer cannot appear silently.
- **No silent fallback.** A write that cannot satisfy its constraints fails visibly and wholly. The data layer never substitutes, approximates, zero-fills, or partially applies.

## 3. Transactional semantics (ACID)

- **Atomicity — unit of work.** Every operation that changes more than one row executes as one transaction (one batch). There is no sequence of independently-committed statements whose interruption leaves partial state. If any part fails, none of it persists.
- **Consistency — constraints hold at every commit.** A transaction may pass through no state that violates a constraint at commit time. Referential integrity is enforced by the database on every write, including deletes (restrict or cascade is a declared schema decision per relationship, never implicit).
- **Isolation — the database arbitrates concurrency.** No check-then-write: an operation never reads, decides in application code, then writes on the assumption nothing changed in between. Decisions are expressed in the write statement itself:
  - insert-or-ignore / insert-or-update via `ON CONFLICT` against a unique constraint, so concurrent identical writes converge to one outcome;
  - claim/lease via a single conditional `UPDATE ... WHERE <still claimable>` whose affected-row count decides the winner;
  - optimistic concurrency via a version column: `UPDATE ... WHERE id = ? AND version = ?`, incrementing version; zero rows affected means a concurrent writer won and the operation retries or fails — it never overwrites blindly.
- **Durability — acknowledged means persisted.** Once an operation is acknowledged, its result survives node failure, restart, and redeploy. Nothing acknowledged lives only in node memory, a local file, or a cache.
- **Idempotency under retry.** Every write operation is safe to retry after an ambiguous failure (timeout, node death mid-response): replaying it produces the same final state, not a duplicate. Natural unique keys and idempotency keys carried on the operation are the mechanism; the unique constraint is the arbiter.
- **One store per transaction.** A unit of work never spans two stores. There is no dual-write and no cross-store atomicity pretence: an entity has one home, and its transaction completes there. Anything derived elsewhere is rebuilt from the home, never co-written.

## 4. Normalization (3NF, zero exceptions)

- Every table is in at least 3NF: atomic values (1NF), every non-key attribute dependent on the whole key (2NF), no transitive dependencies (3NF). The exception list is expected to be empty; a candidate exception gets an elimination path, not an acceptance.
- **No denormalization.** No copied attributes, no stored aggregates that can be derived, no JSON columns holding structured facts that belong in rows. Performance is achieved with indexes and structure, never by storing a fact twice. Integrity over performance, always.
- **Repeating groups are tables.** Lists, sets, and many-to-many relationships are join tables with foreign keys, never delimited strings or JSON arrays.
- **Vocabularies are data.** Pickers, statuses, types, and catalogues are master tables seeded from canonical seed, referenced by foreign key — one catalogue per domain, defined once.
- **History is rows, not overwrites, where the domain requires it** — versioned/audited entities keep their prior states as rows with validity, under the same normalization rules.

## 5. Multi-tenant guarantees

The data layer supports a multi-tenant deployment by construction; tenancy is not an application-level filter that a caller can forget.

- **Tenant is a master entity.** Every tenant-owned row carries a non-null `tenant_id` foreign key to the tenant master table. Platform-owned reference data is explicitly platform-scoped, never tenant-owned by accident.
- **Isolation is structural.** Unique constraints and foreign keys on tenant-owned tables include `tenant_id` (composite keys), so:
  - a row in one tenant can never reference a row in another — the foreign key itself rejects it;
  - natural keys are unique per tenant, so tenants cannot collide with or probe each other's identifiers.
- **Tenant context is required and fail-closed.** Every operation executes under an explicit tenant context supplied to the data layer; an operation without one is rejected, never defaulted. Reads and writes are scoped by that context inside the data layer, not by caller discipline.
- **No cross-tenant operation exists** in the data layer contract. Platform administration across tenants is a separate, explicitly privileged surface, audited as such — not a flag on ordinary operations.
- **Tenant lifecycle is data:** provisioning seeds the tenant's reference rows from canonical seed idempotently; suspension and erasure are operations on the tenant's rows under the same transactional rules, provable from the data itself.

## 6. Multi-node guarantees

Any number of application nodes may serve the same deployment concurrently. The data layer makes node count and node identity irrelevant to correctness.

- **Nodes are stateless with respect to data.** No node holds authoritative state, in-memory locks, local files, or cached copies that a write depends on. A node can die at any point; the only consequence is an operation that either committed wholly or not at all (§3).
- **The database is the sole arbiter.** Concurrency control lives in constraints and atomic statements (§3), never in node coordination, leader election in application code, or "only one node runs this" assumptions. Two nodes executing the same operation concurrently produce one correct outcome by construction.
- **Work claiming is a data operation.** Queues, schedules, and leases are rows claimed by conditional update with expiry; a dead node's claim expires and another node takes over. No node-local timers are the record of anything.
- **Clocks are not trusted for correctness.** Ordering and conflict decisions use database-assigned sequence/version values, not node wall-clocks. Timestamps are recorded facts (ISO 8601, UTC), never concurrency mechanisms.
- **Schema change is deployment, not runtime.** Schema is created and migrated pre-deploy by the migration mechanism, identically for every node; application code never issues DDL. All nodes run against the same schema version, and a migration is backward-compatible for the duration of a rolling deploy.
- **Portability:** statements are portable ANSI/ISO SQL (the subset the standard names); dialect specifics live behind the adapter boundary only, so the guarantees above are properties of the design, not of one vendor's engine.

## 7. What conformance means

A slice conforms when, for every table and operation it touches:

- the schema is 3NF with constraints, domains, and tenant scoping as above;
- every multi-row operation is one transaction; every write is atomic-statement or version-guarded; every operation is idempotent under retry;
- the table has one writer, machine-checked;
- no node-local state, lock, timer, or clock participates in correctness;
- nothing in the slice's justification rests on execution model above the layer.

Conformance is checked by pins over the schema and statement catalogue (writer census, portable-SQL pin, DDL/DML externalization) — the pins guard the design; they are not a substitute for it.

## 8. Known gaps against this contract

Stated honestly, as of 2026-12-20; each closes in its programme slice:

- The model is not yet fully 3NF: JSON columns remain outside the transactional conversion set; counters/aggregates (S5), integrity completion (S6), vocabularies and seed (S7), and EAV elimination (S8) are ahead in #6113.
- Not every existing write path is yet one transaction or atomic-statement based; write paths are brought under §3 as slices touch them, and no consumer moves onto a write path that does not conform.
- Tenant scoping is not yet structural on every tenant-owned table (composite keys including `tenant_id`); it is applied domain by domain with the normalization work.
- Until the model has one home per entity, cross-store operations exist in the current state; they are migration residue, not design, and disappear with the exit slices.

#CDO-mha7
