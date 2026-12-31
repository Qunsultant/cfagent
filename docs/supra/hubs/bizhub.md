---
type: hub
hub: bizhub
owner: CBO-mlops
status: active
version: 1.0.0
standards: [TOGAF-10, C4, ArchiMate-3.2]
links:
  master-entry: ../../index.md
  hubs-overview: README.md
issue: "#8051"
---

# BizHub — Business architecture and commercial hub (CBO-mlops lane)

Owner lane: CBO-mlops (`lane:cbo-mlops`). Hub document, consolidated
2026-12-22 from `docs/agentic-org/platforms-cbo.md` (documentation reorganization slice 2,
Qunsultant/cfagent#8051); the original is archived path-mirrored at
`archive/docs/agentic-org/platforms-cbo.deprecated.md`. Companion to the fleet
operating plan (`docs/plans/agentic-fleet-operating-plan.md`); this document
holds the CBO-mlops lane's hub substance so the overall plan holds no
lane's work. Capability detail stays in the capability documents;
this document defines the hub and links them. Hubs overview:
[README.md](README.md). Ownership table: [`../suprahub.md`](../suprahub.md) §1.

## Purpose

BizHub is the business architecture and commercial hub of SupraHub: the product catalogue, growth through people, and marketing demand, consuming subscription, payment, and revenue capabilities from the finance hub through gateway.

## Hub substance (consolidated from the lane platform document)

Owner lane: CBO-mlops (`lane:cbo-mlops`). Companion to the fleet operating plan
(`docs/plans/agentic-fleet-operating-plan.md`); this doc holds the CBO lane's substance so the
overall plan holds no lane's work.

## 1. What SupraHub platform this lane owns

**The Commercial platform.** The owned SupraHub capabilities are **SupraSoc**
(growth through people: the referral program and the social pipeline) and
**SupraMkt** (marketing: the demand side — ads, the curated partner marketplace,
developer sponsorships, and the deal feed): `docs/supra/suprahub.md` names BizHub
(CBO, business architecture and commercial) as their owner. SupraFlo (workflow
execution) is CTO-owned ("Technology platform"); SupraTik (scheduling) is
COO-owned ("Operations platform"); this lane consumes both and owns neither.

Honest gap: `config/brand.json` (15 capabilities on main) does not yet carry
SupraSoc or SupraMkt — the commercial surfaces sit in `unmappedFeatures`
(Billing, Checkout, Payments, Revenue Analytics, Marketing Hub, Product Hub,
Platform Admin, Payment Assurance). Ownership today rests on `suprahub.md`, not
on `brand.json`; mapping them is gap 11 in §4.

## 2. Capabilities, runtime, dependencies

**Capabilities:** SupraSoc + SupraMkt + SupraSku (owned — SupraSku
transferred from ExpHub 2026-12-12, #7634); SupraRev (consumed — revenue by channel; FinHub-owned),
SupraSub (consumed — subscription and billing servicing; FinHub-owned), SupraPay
(consumed — the payments leg; FinHub-owned), SupraKno (consumed — market and
customer evidence; CDO-owned). Common: SupraRec (one ledger — the D1 commercial
journal behind `JournalPort`), SupraReg (one registry), SupraSet (one
configuration), SupraWho (identity), SupraSec (security), SupraPub (delivery),
SupraFlo (the only executor), SupraTik (the only scheduler), SupraQue (queues
behind the payment and trade-approval workflows).
**Runtime:** Cloudflare Workers + D1. No DOs for deterministic work. Agents stay
think wrappers in DOs (owner ruling 2026-12-03) and call services over MCP;
deterministic commercial paths run Worker-side over D1 ports.
**Non-SupraHub products:** Unified Goal Screener / NextGenTP (the product being
monetized); broker integrations (external services, direct fetch — not MCP); Stripe + x402 (native payments); Cloudflare API Shield (edge
schema validation, free tier). All ride Workers + D1; external services over HTTPS.
**Common capabilities used:** SupraRec, SupraReg, SupraSet, SupraWho, SupraSec,
SupraPub, SupraFlo, SupraTik — the single substrate for runs, bindings, config,
identity, security, delivery, execution, scheduling.
**Not used, with why:** SupraBox (sandboxing — commercial paths are deterministic,
no sandbox needed), SupraSim (simulation — not in commercial scope), SupraAud /
SupraSyn (RSI — separate scope), SupraCap / SupraExe (live capital / execution —
not commercial scope; execution is OpsHub's).

## 3. Areas building / optimizing / retiring

- **Building:** #6928 unidirectional program / #6935 fix — slices 1–5 merged
  (PRs #7114, #7122, #7133, #7135, #7147). Enables: deterministic commercial
  paths call Worker services, never agent DOs. S6 D7 re-wire in this PR — the
  chains/reconcile route now runs Worker-side over the D1 home #7167 (landed
  2026-12-04 as PR #7171, migration 0107, `agent_synthesized_source`; SW-18
  the service way); D8 waits on CDO #7168 (F5); D9 waits on the owner's #7169
  decision.
- **Building:** gap fixes, G-series — G2 #6665 done (chat scheduling tool callable
  in one round, PR #6685); G3 #6666 next. Enables: chat can schedule, then create.
- **Optimizing:** entitlements / tiers live — Free 10, Basic 20, Premium 30 runs
  per product per month; subscription prices approved (Free $0, Basic $49.99,
  Premium $59.99); per-run prices proposed-only, no live charge verified.
  Enables: paid use without a second gate.
- **Optimizing:** BizCopilot chat-first commercial surface — slices 1–3 done;
  slices 4–8 ON HOLD pending the discussion the owner asked for (not building).
  Enables, when directed: every commercial activity through chat.
- **Retiring:** deterministic route→agent DO calls, slice by slice (#6935 S1–S16).
  The DO alarm plane and the SessionStore DO stay until the redesign lands and
  the CISO DO-exit completes. Enables: one implementation, one store, one path.
- **Products:** Unified Goal Screener / NextGenTP monetization; Flagship
  monetization flag; entitlements; referral codes (#3307, seeds proposed/inactive);
  upgrade offers (#3246); free-for-lifetime (#3247, configurable/revocable).

## 4. Gaps and prioritized plan

| # | Gap | Close it | Enables |
|---|-----|----------|---------|
| 1 | #6935 S6 privacy reconciles — D7 done in this PR, D8/D9 blocked | CDO builds #7168 (F5); owner rules #7169 (D9); then re-wire D8/D9 | Reconciles run Worker-side over D1 |
| 2 | #6935 S7 trading + S9 admin/lifecycle not started | Build next after S6 (design records exist) | Trading + admin reads off the agent |
| 3 | #6935 S8 ledger — needs a money sign-off (D1 JournalPort to authoritative) | Owner + CISO sign-off, then promote the port | The ledger leaves the Orchestrator DO |
| 4 | #6935 S10/S11 — D1 homes first (enrichment/track record, settings) | Build the homes, then move the reads | One store per concern |
| 5 | #6935 S12 cron firing — needs the alarm-plane design (redesign DQ3) | Redesign program go, then replace DO alarms | Firing without DO alarms |
| 6 | #6935 S13 DSAR — cannot be half-moved (D1-only delete leaves DO copies) | Design the full erasure, then move it whole | Erasure that actually erases |
| 7 | #6935 S14 saga audit — waits on #5868 (cross-isolate serialization) | CDO answers #5868, then move the audit chain | The audit chain leaves the DO |
| 8 | #6935 S16 ticker-push MCP — waits on #4237 | Bring the record into the single schedule first | The last ticker-push agent call goes Worker-side |
| 9 | #6504 — no per-day limit on the trigger path (monthly counters only) | Build the triggered counter + enforcement | Triggered runs bounded per day |
| 10 | G3-chat #6666 — chat turn derives no resolvable principal (PDP wall) | Build #6666; CISO half is #6667 (CISO-owned) | Chat can create schedules |
| 11 | `brand.json` carries no CBO-owned capability (SupraSoc/SupraMkt unmapped) | Map them (owner CBO, platform Commercial) | The commercial platform is addressable like every other capability |
| 12 | BizCopilot slices 4–8 + parity tail #5612/#5613 — no build directed | Owner taps: the slices 4–8 discussion, then #5612 → #5613 | Full chat commercial surface; AOP + verify-first audit read |

Prioritization follows the strategic-enhancement rule: business value, technical
effort, risk reduction, user impact — reuse / enhance / consolidate first, one
RCA per set of related changes, platform-wide, no one-off changes.

## 5. One-Way — enforced by hand, no sub-issues filed

Mars decided 2026-12-02: the #7048 machine check is built by CPO; CBO does
not take S1 and files no #7048 sub-issues. CBO enforces one-way by hand in its
own PRs (naming the entry reused). The one-ways this lane enforces:

1. **One implementation of everything** — no duplicate implementations; reuse /
   enhance / optimize / extend before creating anything new. Forbidden: a second
   implementation of an existing capability. Enforcing test: hand-enforced in PR
   review; the #7048 census test (CPO) when it lands.
2. **One API server + one MCP server** — canonical endpoints
   `https://api.openaimp.com/api` and `https://mcp.openaimp.com/mcp` (ADD.md).
   Forbidden: a second server, a scattered entry point. Enforcing test:
   `tests/api_zero_do_boundary.test.ts`.
3. **One scheduler store** — D1 `unified_schedules` only (ADR 0042, SupraTik).
   Forbidden: a derived schedule, a second schedule table (the #7167 D7 home is
   a named interim exception, folding into the one store when the redesign lands).
   Enforcing test: `tests/suprahub_conformance_7111.test.ts`.
4. **One ledger / journal** — the D1 commercial journal behind `JournalPort`;
   one run ledger (SupraRec). Forbidden: a second journal, an in-DO ledger write.
   Enforcing test: the ledger gate (fail-closed production writes).
5. **One payment gate** — `src/services/nativeMonetization.ts` gate order; one
   checkout path. Forbidden: a second gate, a client-supplied price or tenant.
   Enforcing test: the gate's fail-closed `priceFor()` + audit-before-allow.
6. **One scheduling service, consumed over MCP** — the ScheduledAgent (SupraTik)
   is the owning agent and consumes the D1-backed service over MCP; agents hold
   no service code. Forbidden: a route or service importing agent code, an agent
   holding service logic. Enforcing test:
   `tests/unidirectional_do_boundary.test.ts`.

The machine check itself (#7048, CPO; seed audit #7049) is the check this lane
consumes when it lands — CBO does not build it.

## 6. References

- Fleet operating plan: `docs/plans/agentic-fleet-operating-plan.md`
- Unidirectional program: #6928 (slices 1–6 closed; #6935 open, fix slices 1–5 merged + S6 D7 re-wire in this PR)
- One-Way process: #7048 (CPO); seed audit #7049
- One Agent Platform program: #7118 (CAIO)
- Platform definition: `docs/supra/suprahub.md`; capability owners: `config/brand.json`
- Endpoints + one-server alignment: `docs/architecture/ADD.md`; one scheduler: ADR 0042
