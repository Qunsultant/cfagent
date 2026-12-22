---
type: standards
hub: platform
owner: CTO lane
status: active
version: 1.0.0
standards: [DDD, EIP, OpenAPI-3.1, MCP, RFC-9110, AIP]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Application and Integration Standard

**Owner capability:** SupraVia (naming and grammar), SupraReg (catalogue and generated client), each capability (its operations).

## Purpose

One operation definition generates every door — API, tool interface, catalogue, client, and documentation — so names, paths, and payloads cannot drift apart.

## Standards adopted

| Standard | Role here |
|---|---|
| Domain-Driven Design | Bounded contexts, aggregates, entities, value objects, domain events |
| Hexagonal architecture | Core logic decoupled from infrastructure through ports and adapters |
| Enterprise Integration Patterns | Content-based routing, idempotent receiver, circuit breaker, rate limiting |
| OpenAPI 3.1 | Machine-readable API description generated from the definition |
| Model Context Protocol | Tool door parallel to the API door over shared services |
| RFC 9110 and API design guidance | Resource-oriented paths, methods carrying verbs, consistent error semantics |

## Normative requirements

1. One field-level schema per operation is the single definition; API and tool doors carry the exact same operation string after their prefix and bind consumers by immutable operation identity, so renaming has no consumer effect.
2. Consumption across boundaries is through doors only: versioned API paths, parallel tool door over shared services, generated client and catalogue by operation identity. No deep imports, no reading another capability's tables, no intermediary aliases.
3. Auth scope, errors, pagination, idempotency, versioning, audit, quota, and tool annotations are part of the definition, not hand-written per door.
4. Mutating receivers are idempotent; retries use bounded backoff with jitter; circuit breakers and rate limits protect every external connector.
5. Events are structured, correlation-identified, and schema-validated; consumers tolerate additive change and reject unknown critical fields by name.
6. Advertised surfaces are implemented surfaces: a documented operation that does not answer at runtime is a defect, pinned by runtime tests.

## Enforcement

- Generated catalogue and client with drift checks in continuous integration.
- Policy Gate rejects hand-edits to generated files and unclassified operations.
- Contract tests for every cross-capability door, both doors as consumers.

## Evidence

- Operation catalogue with operation identity, auth scope, and successor listing for renames.
- Runtime pin evidence: every registered route answers.
- Contract verdicts recorded per release.

## Conformance and named gaps

Runtime registration still hand-wires some doors and documented operations have been found unreachable; generation completion is tracked under the generator program. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
