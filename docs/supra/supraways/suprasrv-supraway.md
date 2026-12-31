# SupraSrv — SupraWays

Ways owned by SupraSrv. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprasrv-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprasrv.md`](../suprasrv.md). Catalogue index: [`../supraway.md`](../supraway.md).

## Governing ways

Governing ways that apply to this capability: the cross-cutting ways in the [catalogue index](../supraway.md) (singular responsibility, isolate, consume, unify, one-way building, AOP-by-default, split-on-touch, move-on-touch, capability-maintenance) and the substrate ways of SupraSec, SupraReg, SupraSet, SupraRec, and SupraWho.

Capability-specific ways below are defined by #7779 (owner direction 2026-12-15). No design document and no build in that slice; the ways govern serving today (through the SupraDoc seed) and the future SupraSrv extraction alike.

### The serve way (suprasrv-SW-1)

Every stored artifact reaches a requester through the one serve
contract and only that contract: register artifact → served reference →
authorized fetch. Serve is pull; publish is push (SupraPub, suprapub-SW-1)
and the two never substitute for each other. No capability, agent,
channel, or UX surface hands over an artifact by its own path: UX pulls
through serve, chat and email and webhook inbound are triggers whose
artifact path back is serve, and SupraPub pushes the served reference.
Today the contract is implemented by the SupraDoc serve adapter — the
seed; when a second capability needs serving, that adapter is extracted
into `src/supra/suprasrv/` as a move, never a copy, and SupraDoc becomes
the first consumer. A second serve implementation anywhere is the
defect, removed at the source.

**Intent:** one retrieval mechanism, one link scheme, one expiry rule,
one access audit for every artifact on the platform. **Determinism:**
deterministic reference resolution and authorization; identical reference
+ identity + policy ⇒ identical outcome. **Dispatch:** direct gateway call
(MCP for agents, V2 API for UX/external — one core, one schema, pinned
identical). **Residency:** R2; D1 only, no DO, no agent in the path.
**Exec mode:** authorize → fetch → record, fail closed when identity or
the owning capability's authorization answer is absent. **Attendance:**
unattended; operator exceptions via the one serve UX. **Evidence:**
SupraRec serve record (reference, identity, outcome) + pin tests proving
no serve path exists outside the one contract.

### The serve-store way (suprasrv-SW-2)

Everything served is stored. Generate stores, publish stores, serve
stores: registrations, served references, grants, refusals, expiries,
and revocations are serve ledger/records in D1, written in the same
deterministic step as the serve act they evidence. A serve with no record
did not happen; a refused or expired serve is a coded outcome with a
record, never a silent log. The authorization decision stays with the
owning capability, asked via port on every fetch; SupraSrv stores the
decision it was given, it does not make it.

**Intent:** serve is auditable end to end — who was handed what, under
whose authorization, and who was refused. **Determinism:** record written
with the act, idempotent on the serve invocation id. **Dispatch:** as
suprasrv-SW-1. **Residency:** R2; D1 ACID. **Exec mode:** claim/record
semantics fail closed when the serve store is unbound. **Attendance:**
unattended. **Evidence:** the serve ledger itself, read through SupraRec;
pin tests proving no serve completes without its record.
