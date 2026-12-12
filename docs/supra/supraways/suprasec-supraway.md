# SupraSec — SupraWays

Ways owned by SupraSec. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprasec-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprasec.md`](../suprasec.md). Catalogue index: [`../supraway.md`](../supraway.md).

### The identity way (suprasec-SW-1)


One identity model — authentication once, authorization enforced at the door, audit stamped on the record. Identity is resolved once per request (session first, service token second — supravia-SW-4); no handler re-resolves auth; authorization is enforced where the door admits (observed vs enforced staged explicitly); every consequential action carries the actor (per-login identity) on its run/audit record. A second identity store, a re-resolved auth, or an unenforced door is drift.

**Intent:** authenticate once, authorize at the door, stamp the actor on every consequential action. **Determinism:** deterministic — the same credential resolves to the same identity on every request. **Dispatch:** any door. **Residency:** as the identity store's (D1). **Exec mode:** n/a. **Attendance:** n/a. **Evidence:** the one identity resolution per request, the enforced door, the actor stamped on run/audit records, the pin tests.

The way is defined by #7320; its mechanism is the identity resolver + the door's auth mode (supravia-SW-4 contract) + SupraWho context ways; CISO owns IAAA. Added 2026-12-10 by #3837.
