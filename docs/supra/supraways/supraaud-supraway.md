# SupraAud — SupraWays

Ways owned by SupraAud. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supraaud-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supraaud.md`](../supraaud.md). Catalogue index: [`../supraway.md`](../supraway.md).

### The coded-failure way (supraaud-SW-1)


Every failure in the platform is a coded outcome from the one catalog, never a raw string, never a silent log. A failure names its code, its surface, and its remedy. The business message goes to the user, the technical detail goes to the log, and the raw upstream body reaches neither. A failed write that matters refuses by name or queues to SupraQue for retry/DLQ, never logs and continues. A genuine empty is explicit and distinguishable from a failure, and no surface renders another broker's failure under its own name. Every client fetch of a broker read goes through the one routing rule, which serves the tenant's selected broker only. Grounded on main by the outcome catalog, the single resolver, the worker error boundary, and the coded broker translation.

**Intent:** one code, one message, one record for every failure, so the user always knows what failed and what to do, and the platform always knows what happened. **Determinism:** deterministic — the same failure always produces the same code, message, and ledger record. **Dispatch:** as the failing surface's. **Residency:** R2 workflow for the record, with the boundary answering at the edge. **Exec mode:** the catalog resolves before any message is rendered, the boundary is the last resort and never invents a code, alerts fire once per episode, async failures go to the DLQ. **Attendance:** as the failing surface's. **Evidence:** the SupraRec ledger record carrying the code plus the tenant, the user, the selected broker, and the run and trace id, and the pin test proving every emitted code exists in the catalog and every client fetch goes through the one routing rule (`tests/client_broker_routing_7402.test.ts`).

The way is defined by #7402. **Enforcement:** the pin test proves every emitted code exists in the catalog and every client fetch goes through the one routing rule. Added 2026-12-08 by #7402.
