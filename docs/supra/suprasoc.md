# SupraSoc — the referrals and social capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraSoc owns growth through people: the referral program and the social
pipeline. Referrals earn trial extensions; the social pipeline publishes the
daily social post and carries the rewards program. One capability owns both
because both are the same motion — a user bringing the next user, or the
platform speaking to the audience it already has.

SupraSoc does not execute jobs, publish run outputs, or render UX. SupraFlo
executes the social jobs; SupraPub owns run-output publication; SupraExp
renders the referral and social surfaces.

## 1. Growth contract

1. **One referral, one record.** A referral is a link, a referrer, a
   referred user, and a ledger entry. A reward with no ledger entry did not
   happen.
2. **Rewards are time, never a purchase.** A referral extension adds free
   time; it never buys a plan and never moves money. Money movement is
   SupraPay's.
3. **Social posts are program output, not run output.** The daily social post
   is the program speaking. A run output published to a channel is SupraPub's
   delivery, even when the channel is social.
4. **Honest status.** A reward rule marked live must name its verification.
   A paused program stays paused; a disabled goal is not a live channel.

## 2. Referrals and social on main

### Referrals

The referral trial-extension model is live (#6141, closed): 7-day referrer
extension per qualifying referral, 14-day referred trial, forever-free tier.
Surfaces: `ReferralTrialSection`, `ReferralCodesSection`, and
`ReferralCreditRulesSection` in the Profile area; the referral link, earned
extensions, trial end date, and referred count render per signed-in user.
Reward accounting reuses the #2208/#2657 ledger; extension is time, never a
plan purchase; 90-day expiry applies.

### Social pipeline

The social pipeline exists (`src/agents/social/`, `SocialPostingPanel`,
`socialPostingApi`). The `daily-social-post` builtin goal
(`social.publish`, cron `0 6 * * *`, `America/New_York`) exists with
`enabled: false` — the daily post is paused by seed state, not by a missing
implementation. The social rewards program (#3476) remains open: reward
model/ledger, invite codes, Facebook/Instagram/Threads, notifications,
externalized config, management UX.

## 3. Boundaries

- **SupraSoc vs SupraPub:** SupraSoc owns the referral/social program and its
  pipeline. SupraPub owns run-output publication outcomes to Slack/email/
  webhook/store. A social post that carries a run output is published by the
  social pipeline and its evidence is recorded by SupraRec; it does not
  become a SupraPub delivery.
- **SupraSoc vs SupraExp:** SupraExp renders the referral and social
  surfaces. SupraSoc owns the program rules, the reward accounting, and the
  pipeline. The UX does not become the program.
- **SupraSoc vs SupraRec:** Reward grants and extensions are ledger entries.
  SupraSoc decides the reward rules; SupraRec records the grants so evidence
  names exactly what was earned and when it expires.
- **SupraSoc vs SupraPay:** A referral extension is free time, never money.
  SupraSoc never charges, refunds, or settles; any money movement is
  SupraPay's.

## 4. Landed vs open

**Landed on main:**

- Referral trial-extension model live (#6141): link, earned extensions, trial
  end date, referred count in Profile.
- Social pipeline code and posting panel exist; daily-social-post goal defined.

**Open:**

- #3476 — social rewards program (reward model/ledger, invite codes,
  Facebook/Instagram/Threads, notifications, externalized config,
  management UX). The daily-social-post goal stays paused (`enabled: false`)
  until that program enables it.

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product         | Complete features                                                                                                                                   | Evidence                                                                                        |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Referrals       | Referral link; earned extensions; trial end date; referred count; 7-day referrer extension; 14-day referred trial; forever-free tier; 90-day expiry | `ReferralTrialSection`, `ReferralCodesSection`, `ReferralCreditRulesSection`, #6141 closed      |
| Social pipeline | Daily social post goal (`social.publish`); posting panel; social stores and pipeline                                                                | `src/agents/social/`, `SocialPostingPanel`, `socialPostingApi`, goal `daily-social-post` paused |
| Social rewards  | Reward model/ledger; invite codes; Facebook/Instagram/Threads; notifications; externalized config; management UX                                    | #3476 open                                                                                      |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

**BizCopilot MCP-only administration (issue 7466):** tenant, account, and
channel administration in BizCopilot chat runs only through the
`manage_tenants`, `manage_accounts`, and `manage_channels` MCP tools over
the existing page-route executors. The deterministic branches and regex
parsers in the Orchestrator turn are deleted; the Orchestrator is a thin
think wrapper for this capability. `manage_accounts`/`manage_channels`
are SupraSoc capability-service doors
(`src/supra/suprasoc/doors/bizCopilotMcpTools.ts`, direct
`server.registerTool` on /mcp/v2, catalog/chat discovery from the one
operations registry) — not platform commands (issue 7793 shrink-only).

Commercial doors (Phase B batch 1, #7388): 24 referral/lifecycle operations live in `src/supra/suprasoc/doors/commercialRoutes.ts` behind the barrel, categorized as SupraSoc in the catalogue with response projection enforced — rule supravia-SW-9 in [`supraways/supravia-supraway.md`](supraways/supravia-supraway.md), programme state in [`supravia.md`](supravia.md). Distinct from the CLO #8008 biz/tenant direct doors (no operation-id overlap).

Referral door projection (#8569): `referralBalance` declares the full
handler view (expired/total/attribution/extension/rules) and one shared
referral-rules schema serves balance + rules GET/POST in
`src/api/commercialSchemas.ts`; undeclared fields are stripped at the
door, so schema and handler fields must match exactly
(`tests/referral_projection_8569.test.ts`).

Referral load regression (#8954): the balance schema stayed full, but
startup seeding failed before the `referralRules` area when legacy
transforms queried old-shape columns (`mas_delivery_claims.key`) on
baseline-renamed new-shape legacy tables; `agent_referral_rules/default`
never seeded and balance returned generic 500. Legacy transforms are
now column-shape aware (identity copy when every target column exists,
key-splitting only for old-shape tables), `referralCodeRules` GET/POST
schemas match their handler bodies (`{productId,rules}` / `{rule}`),
and referral route failures log route+code+error server-side. Proof:
`tests/referral_pristine_seeding.test.ts` (baseline DB rules 0 -> seeding
-> 1) plus the projection pin above.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 2 file(s) under `src/supra/suprasoc/`
(index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprasoc/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Generated operations (#7793 BIZ/TENANT slice, #8008)

SupraSoc is the BizHub home for the growth/monetization operations
retired from the legacy command estate: referral-category taxonomy,
referral links, external-ad placements, the revenue summary those
surfaces earn, and BizCopilot tenant administration. SupraSub is
FinHub billing servicing and no "biz" capability home exists, so
the slug is `soc`. Each operation is defined once with `defineDoor`
in `src/supra/suprasoc/doors/operations.ts` over the core service
`src/supra/suprasoc/core/bizService.ts`; the single existing
generator derives SupraReg/client/OpenAPI registration, REST
registers through the one SupraVia gateway registrar
(`api_soc_*`, `/api/v2/soc/api_soc_*`) and MCP through
`registerDoors` (`mcp_soc_*`) — no hand doors, no command registry,
no parallel generator. Operations: `manage_categories`,
`manage_referrals`, `manage_external_ads` (mcp:write),
`get_revenue_summary`, `manage_tenants` (mcp:admin). Legacy
command classes and the domain-tool entry are removed;
`bizCopilotTenantCommands.ts` is archived path-mirrored. Pinned by
`tests/supra/suprasoc/component/direct-doors.generated.contract.medium.i2.test.ts`.

Plan record: five biz operations defined once in the SupraSoc home feeding the single generator, legacy registry entries removed and tenant command archived (#7793, PR #8008).

Gateway #8769: the five biz/tenant operations are defineOperation definitions; registerApiOperations/registerMcpOperations generate REST+MCP, no doors.

Referral seeding serial landing note (#8954): required checks are re-triggered on this head so auto-merge can complete in serial order before #8989.

Main merged into this branch for serial landing; required checks re-triggered on the merged head (#8954).

Generated contract duplicate imports deduped; required checks re-triggered on this head for serial landing (#8954).

Redeclared generated imports dropped and PR body fields completed; checks re-triggered (#8954).
Main merged and conflicts resolved; required checks re-triggered for serial enroll (#8954).
Prettier format fixed on changed files; required checks re-triggered for serial enroll (#8954).
Generated files restored pre-prettier; required checks re-triggered for serial enroll (#8954).
AgenticPayments restored from main for Policy Gate; checks re-triggered (#8954).
ReferralTrial import path fixed to suprasoc core; checks re-triggered (#8954).

Serial landing note: #8970 before #8989 (v27).

