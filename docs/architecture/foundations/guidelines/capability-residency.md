---
type: guideline
hub: platform
owner: CISO-bhdm
status: active
version: 1.0.0
issue: "#8121"
---

# Capability Residency Guideline

**Applies to everyone, every lane, every PR that creates or modifies
code.**

Anytime code is created or modified, it moves into its appropriate Supra
capability folder **in the same PR**. Code does not live outside its
capability home, and a change that touches code outside its home is the
occasion that moves it — never a reason to leave it where it was.

## The rule

1. **Home.** Every code unit belongs to exactly one Supra capability and
   lives in that capability's folder (`src/supra/<capability>/`), reached
   through its barrel/alias/registry. If ownership is unclear, settle it
   on the issue before building; unclear ownership is a named blocker,
   not a licence to place code in a shared or neutral folder.
2. **Move on touch.** Creating or modifying code outside its capability
   folder moves the touched unit — and the minimum closure it needs to
   stand in its home — into the folder in the same PR. Split/move-on-touch
   is part of the change, not follow-up work.
3. **Consumers through doors.** Consumers are rewired in the same PR to
   consume the moved code through the capability's doors only: published
   operations with one schema serving every door form, consumed by stable
   operation identity through the generated client/catalogue. No direct
   imports of capability internals, no reading another capability's
   tables, no deep imports past the barrel/alias.
4. **Old path archived with proof.** The old location is retired in the
   same PR by the deprecation lifecycle: ownership extracted, zero
   callers proven both ways (no caller of the old path; the new home
   serves every former consumer), deprecated marker naming the successor,
   then moved to the archive path-mirrored. Nothing is simply deleted,
   and no bridge, alias, re-export shim, or fallback to the old path
   remains as an end state.
5. **Proof in the PR.** The PR names: the capability home, the units
   moved (full source path → target path, itemized), consumers rewired to
   doors, zero-caller proof for the old path, and the census/pin updates
   in the capability's own home. A move without this proof is not done.

## What this prevents

Code scattered outside capability folders cannot be owned, secured,
tested, or deployed independently; consumers wired to internals make
every extraction a rewrite; and duplicated data ownership splits sign-in,
authorization, and audit truth. Residency is what makes a capability a
real, independently deployable unit instead of a label.

## Enforcement

Mechanical enforcement is the Policy Gate capability-residency check:
a PR that creates or modifies code outside its Supra capability folder,
or leaves a consumer wired to internals, fails the gate. That
enforcement is filed as #8117 (capability residency enforcement) and is
not built in the documentation PR that records this guideline; until it
lands, reviewers enforce this guideline by name and a violation blocks
merge. A guideline with no mechanism is a named failure — #8117 is the
mechanism, and its absence is tracked, not assumed away.

Worked example (#8602): moving `ApiKeysPanel`/`ServiceTokensPanel` and their API modules from `src/client/` into `src/supra/supraexp/hubs/exphub/security/` applied rules 1-3 together — one SupraExp home, consumers (`PlatformAdminPage`, `PlatformAdminPanel`, `IaaaAdminPanel`) rewired to `@supra/exp` in the same PR, and the old `src/client` paths retired by rename with no shim left behind. The capability record is `docs/supra/supraexp.md`; this guideline states the rule, not the inventory.

This guideline is vendor-independent and technology-neutral. Technology
detail belongs only in [`../technical/`](../../technical/README.md).
Listed once in the master index [`../../index.md`](../../../index.md);
referenced from the document index and the delivery rules, which point
here instead of restating it.

---

#CISO-bhdm — Issue #8121

- Residency (#8157): screener delivery config moved into `src/supra/supraexp/config/equityScreenerDelivery.ts` and the retired hand client is archived path-mirrored under the EquityHub fluent tree; no screener client code lives outside SupraExp residency.

- Residency (#8027): the 36 SupraFlo JOB operations are defined once in
  `src/supra/supraflo/operations.ts` with schemas and service run
  functions in `src/supra/supraflo/core/jobOperations/`; the generated
  operation client and catalogue entries derive from that definition,
  and the nine retired command files are archived path-mirrored with
  zero live callers.

Residency example (#8141): a hand route outside the capability home retires into the generated operation inside the home; served path preserved, archive path-mirrored.

Residency (owner 2026-12-30, nav-config completeness): the pure
selection ∩ availability merge `mergeVisibleTabs` moves from
`src/client/platformContextNav.ts` into its owning capability home
`src/supra/supraexp/core/platformContextNav.ts`, consumed only through
the `@supra/exp` barrel; outside-home residency shrinks by one file.
The navigation registry itself stays in SupraExp config as the one
schema-validated definition.

Residency example (#7683 slice C): SupraTap operation definitions
move from the legacy `doors/` home into the gateway-era registry
`src/supra/supratap/operations.ts` (per-responsibility definition
modules under `operations/`); the `doors/` barrel only re-exports
the registry for existing `@supra/tap/doors` consumers and no new
door is added. No ExpHub or client hand surface ships in this
slice (CPO boundary); all data, schemas and service logic stay in
the SupraTap home and reach any future ExpHub surface only through
generated operations, so non-resident census does not rise.
