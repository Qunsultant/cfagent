# SupraOps solution — one generation pipeline

Capability: [`docs/supra/supraops.md`](../../supra/supraops.md).
Pipeline issue #8163 under SupraOps #8109; CTO-mbshr single
owner (#8116), CDO-mha7 builds the pipeline (registry, runner,
drift gate, data-schema derivation), collaborators build
modules: CISO security proof, CBO gateway proving slice and
the operation-contract test generator (#8612), CAIO Copilot
MCP-client leg as NLQ retires.

## Design

- One definition per capability in its folder, registered in
  SupraReg; the pipeline generates catalogue/census/barrels
  (#8116 module), SupraVia route table, MCP tool list,
  OpenAPI, typed client, Zod validation, permission checks,
  and generated tests. Hand-written code is only the business
  service.
- Module contract (#8612): `Generator` (Strategy) registered
  in the one `GeneratorRegistry` (duplicate registration
  fails closed), run by the one `GenerationRunner`
  (Template Method): `runAll`/`gen:all` regenerates,
  `check`/`gen:check` fails CI on any drift between generated
  content and disk. Deterministic seeded generation; same
  definition + seed, same artifacts.
- Operation-contract generator: seeded valid/invalid cases
  from the one zod schema's JSON Schema projection,
  invariants, REST/MCP alias parity, catalogue parity,
  default-deny permission matrix (anonymous/wrong-scope/
  exact-scope/wrong-tenant/expired-credential). Unsupported
  schema constructs and strict-mode missing security metadata
  fail closed named.
- Doors and NLQ retire into generation + gateway on
  equivalence + zero-caller proof; no new hand-built doors.

## Partial, named

Definition fields consumed today: method, path, description,
inputSchema, outputSchema, operation, apiName, mcpName,
scope. Waiting #8578: persona/audience, tenant binding,
HITL proposer/approver, audit declaration, immutable
operationId, credential audience/TTL. Declared = registered
= gated = audited full equality completes when those land.

## Derived zero-DO invariant (#8477)

Policy Gate check (s) ratchets Durable Objects derived from
`wrangler.jsonc`: binding names and class_names at head must be
subsets of base, and no new migration tag may add
`new_sqlite_classes`/`new_classes`. Shrinking always passes; growth
requires editing the trusted gate itself. The mirrored generated
contract `tests/supra/supraops/component/do-exit-derived.generated.contract.small.i2.test.ts`
derives bound classes == migration arithmetic == Env
`DurableObjectNamespace` fields == registry bindings (all zero after
#8485). No hand-maintained pin/list.

- **Manual census ratchet (#8643):** generation pipeline output
  is consumed by Policy Gate check (r) census/pairing verdict;
  generated families retire equivalent manual tests same PR,
  net manual growth fails CI.

- **Docker workerd optional dependency (#8679):** build stage
  `npm ci --include=optional`, runtime
  `npm ci --omit=dev --include=optional` plus arch-aware presence
  check (`workerd-linux-64` x64 / `workerd-linux-arm64` arm64)
  failing the image build closed. Mirrored generated contract
  `tests/supra/supraops/component/docker-workerd-optional.generated.contract.small.i2.test.ts`
  derives cases from every root `Dockerfile*`.
