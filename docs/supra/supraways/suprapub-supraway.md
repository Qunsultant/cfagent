# SupraPub SupraWays

Capability: SupraPub (TekHub-owned, `docs/supra/suprahub.md`). Program:
#7579. Design record: `docs/architecture/design/suprapub-design.md`.
Catalogue: `docs/supra/supraway.md` (SW-59, SW-60); requirement mapping:
`docs/supra/suprahub.md` §11.

### The delivery way (SW-59)

Every completed run's outputs are delivered through SupraPub and only
SupraPub: one delivery invocation per run per channel, claimed through the
one suppressor before sending, recorded as SupraRec delivery evidence after.
No agent, pipeline, workflow, or service sends on any channel itself; it
calls the SupraPub port with a delivery key, a channel, a destination, and
the payload. A pair already claimed is `already_delivered` and the sender is
never called again. Delivery failure is a coded outcome (SW-54), never a
silent log; a failed send queues to SupraQue for retry/DLQ. Grounded by
`deliverOnce` (#7165) and the D1 claim store `mas_delivery_claims`.

**Intent:** exactly-once, one-path delivery so no run is sent twice and no
send bypasses suppression, identity, or evidence. **Determinism:**
deterministic claim semantics; transport outcomes recorded per attempt.
**Dispatch:** SupraFlo job / direct port call. **Residency:** R2; D1 only,
no DO. **Exec mode:** claim → send → record, fail closed when the claim
store is unbound. **Attendance:** unattended; operator exceptions via the
one delivery UX. **Evidence:** SupraRec delivery record (key, channel,
destination, outcome) + pin tests proving no sender exists outside
`src/supra/suprapub/`.

### The channel way (SW-60)

A delivery channel is an adapter behind the one transport port, registered
in the SupraPub channel registry (SupraReg). Slack, email, webhook, and
social are channels, not capabilities: none owns a contract, a store, a
config definition, or a door of its own. Channel credentials, destinations,
and rate limits are externalized config (SupraSet) managed through the one
delivery UX; webhook signing and replay are SupraSec, consumed via port.
Adding a channel means one adapter + one registry entry + pin tests; it
never means a new service, agent, or send path.

**Intent:** channels stay interchangeable transports so the delivery
contract never forks per channel. **Determinism:** deterministic registry
and config resolution. **Dispatch:** as SW-59. **Residency:** R2.
**Exec mode:** adapter invoked only by the core after a successful claim.
**Attendance:** unattended. **Evidence:** registry pin test + the SW-59
delivery record naming the channel adapter used.
