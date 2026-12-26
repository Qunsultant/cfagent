# SupraSrv — the one serve (pull) capability

**Status:** Capability document, 2026-12-15 (owner direction). Issue:
#7779. **Owner: OpsHub (COO)** — shared substrate, consumed by all hubs,
stewarded/owned by OpsHub. **Capability map:** [`suprahub.md`](suprahub.md).
**SupraWay:** [`supraways/suprasrv-supraway.md`](supraways/suprasrv-supraway.md).
No design document and no build in this slice: this document names the
capability, its boundary, and how it will be created by leveraging
SupraDoc.

Governed by the SupraHub governing rule: every change is full-stack and
platform-wide by default, defined and implemented once and only once, and
reused without duplication; exceptions require named grounds.

SupraSrv owns serving: the one shared retrieval service by which a stored
artifact is handed over on request. Serve is **pull** — someone asks, the
store answers, authorized and audited. Publishing is **push** and is
SupraPub's: nobody asked, the platform sends. Publishing was never
serving, and serving is not publishing; the two acts have different
gates. Push needs consent/opt-in, channel rules, and a delivery receipt.
Pull needs authorization and an audit of access.

## 1. Where serve sits in the pipeline

```text
fetch → analyze → store → fetch → analyze → generate → store → serve
```

That chain is one capability's life cycle: data in, analysis, artifact
out, artifact served on request. Serve is the read side of store — the
last step, not a channel. Every capability that generates output
(SupraDoc reports today; research, simulations, market views tomorrow)
produces something UX pulls and SupraPub pushes. SupraSrv is the one
mechanism both pull through, so no capability builds its own serve, link
scheme, expiry rule, or access audit.

## 2. What SupraSrv owns

| Serve fact | SupraSrv rule |
|---|---|
| One serve contract | Register artifact → served reference. The registering capability keeps its store; SupraSrv owns the reference, its resolution, and its lifecycle. |
| Authorized fetch | Every retrieval is identity-checked (SupraWho context, SupraSec decision) before bytes or content move. Unmatched or unauthorized references fail closed, by name. |
| Authorization decision | Stays with the owning capability, asked via port: "may this identity read this artifact?" SupraSrv owns the mechanism; the owner owns the decision — the same split as the SupraVia gate. |
| Link expiry / revocation | Served references carry expiry and can be revoked by the owner or by policy; an expired or revoked reference serves nothing and says so. |
| Access audit | Every serve — granted or refused — is recorded: who, what reference, when, outcome. Evidence lands in SupraRec; lineage over it is SupraLin's. |
| Content negotiation | One negotiation for the requesting surface (UX panel, chat summary + link, download, API payload) — format selection is data, not a per-channel serve path. |
| Serve stores | Everything served is stored. Generate stores, publish stores, serve stores: SupraSrv keeps the serve ledger/records — registrations, references, grants, refusals, expiries, revocations — in D1, ACID, like every deterministic store. A serve with no record did not happen; a record with no serve is named, never silent. |
| Doors | Agents consume SupraSrv via MCP through their built-in MCP client, never HTTP APIs. UX and external clients use the V2 API door. Both doors derive from one core and one field-level schema, pinned identical — they cannot drift. |

## 3. Channels are doors and triggers, not serve paths

Pull vs push is about who initiates and what moves, not about the
channel. Every channel can do both:

- **UX** pulls: the user opens the app and fetches through serve. A UX
  notification ("your report is ready") is push — SupraPub's — and links
  back to the served reference.
- **Chat**: a user asking is a pull request; the reply carries the
  served reference or summary. A proactive chat message is push.
- **Email**: inbound email is a trigger ("send me the report") — fetch /
  generate / register follow; the reply email is SupraPub delivery, and
  any link inside resolves through serve.
- **Webhook**: outbound webhook is SupraPub push. Inbound webhook is a
  trigger pushed to us; the artifact path back is still serve.

Four channels, one retrieval mechanism, one audit. No channel invents
its own way to hand over an artifact.

## 4. Boundary with neighbours

- **SupraDoc** generates and stores the artifact. Today SupraDoc also
  serves it (see §5). In the target state SupraDoc registers with
  SupraSrv and never exposes anything itself.
- **SupraPub** pushes: Slack, email, webhook, UX notifications. Pub
  fetches through serve (or carries the served reference), then pushes.
  Pub never generates and never serves.
- **SupraExp** renders what serve returns; the UX shell is not a serve
  path.
- **SupraSec / SupraWho** decide and carry identity; SupraSrv consumes
  both via port and owns neither decision nor context.
- **SupraRec** holds serve evidence; **SupraReg** registers serve
  surfaces; **SupraSet** holds serve configuration (expiry defaults,
  negotiation policy) — externalized, UX-managed, never hardcoded.
- **Agents** hold no serve capability. An agent that needs an artifact
  calls the SupraSrv MCP door; no agent imports a capability home
  directly, and no agent or DO is in the serve path.

## 5. Today: serving via SupraDoc (the seed)

Today exactly one serve exists: SupraDoc's serve adapter
(`src/supra/supradoc/adapters/serve.ts`) behind its one-schema V2 API +
MCP doors (#7153). That is correct for one consumer and is the seed of
SupraSrv — its contract (authorized fetch, verify-before-serve, named
failure) is the shape §2 generalizes. No second serve may be built
beside it: a capability that needs serving before SupraSrv exists
registers through the SupraDoc seam or waits for the extraction, it does
not fork serve.

## 6. Future: creating SupraSrv by leveraging SupraDoc

When a second capability needs serving, SupraSrv is created by
**extraction as a move, never a copy**: SupraDoc's serve adapter, its
door schema, and its verify seam move into `src/supra/suprasrv/` in the
conformed layout (`config/`, `core/`, `ports/`, `adapters/`, `doors/`,
one barrel, one alias, one registry entry), and SupraDoc becomes
SupraSrv's first consumer — registering artifacts and answering the
authorization port. The old copy is removed in the same slice with the
successor named. The serve ledger (§2) is created then, in D1, from the
Drizzle schema as single source of truth; no data migration from any DO,
ever — logic and schema move, data does not.

Until that slice, SupraSrv is a named, owned capability with a governing
way and no implementation home. That is deliberate: naming it now, with
OpsHub ownership, is what prevents the second serve from being built
inside another capability.

## 7. Ownership

Shared substrate consumed by all hubs; owned and stewarded by **OpsHub
(COO)** (owner ruling 2026-12-15) — serving is service-delivery, the
OpsHub domain, beside SupraExe and SupraTik. SupraSrv is the 32nd
ownable capability (SupraRSI 30th, SupraIVV 31st, both recorded in
[`suprahub.md`](suprahub.md) §1).
