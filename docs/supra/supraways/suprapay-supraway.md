# SupraPay — SupraWays

Ways owned by SupraPay. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprapay-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprapay.md`](../suprapay.md). Catalogue index: [`../supraway.md`](../supraway.md).

### Paid and saga ways (suprapay-SW-1)


The paid way composes SupraVia door → SupraPay price/budget/coverage gate →
SupraFlo run → SupraPub delivery, with receipt evidence recorded. The saga
way composes paid screener → journey approval → trade leg with compensation
on failure. Payment/saga stage adoption onto the one SupraFlo engine remains
#3554/#3555 (open), so SupraWay names those ways as current compositions, not
as completed one-engine stage families.


### The metered way (suprapay-SW-2)


Metering is a real gate: pay-per-use and/or subscription coverage is checked in D1 before the work is served, and no payment or subscription means no usage. The D1 usage-events write must succeed before the work is served; a failed meter write refuses the operation or queues for retry/DLQ — it never logs and continues and never falls through to a DO-only write. Grounded on main by ADR 0045 and the D1 usage-events table.

**Intent:** usage is charged before it is served, so every metered call has a billing record. **Determinism:** deterministic — the coverage check and the meter write are D1 reads/writes with named refusals. **Dispatch:** as the metered surface's. **Residency:** R2 workflow. **Exec mode:** the coverage gate runs before execution; the meter write is ACID in D1 with the operation's own record where atomicity is required. **Attendance:** as the metered surface's. **Evidence:** the D1 usage-events row + the SupraRec audit record; the refusal names the missing coverage.

The way is defined by ADR 0045. **Enforcement:** the D1 coverage check and usage-events write precede serving; a failed meter write refuses by name. Implementation state: the enforcement slice deletes the DO usage-events table so the D1-primary write is the only path (#7378). Added 2026-12-08 by #7378.
