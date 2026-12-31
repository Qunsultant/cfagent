# SupraSyn — the tool and code synthesis capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraSyn owns tool and code synthesis: agents writing, testing, and
registering new tools, parsers, and indicators. **SupraSyn is not available
as a controlled capability today.** There is no production runtime for it:
candidate generation happens only in an isolated authorized build/test
pipeline, not a Worker/DO production path. This document states the boundary
so the capability is not claimed before it exists — and states the split rule
for the day it is built.

SupraSyn does not execute anything. It synthesizes; SupraFlo executes.

## 1. Synthesis contract

1. **No controlled capability today.** Synthesis has no production runtime.
   A synthesized tool is not a shipped tool until it passes review, signing,
   and staged promotion.
2. **If built, registry identity splits to SupraReg.** Synthesized artifact
   creation must split registry identity to SupraReg: a synthesized tool's
   identity is a registered identity, and SupraSyn must not mint identities
   outside the registry. This is the W-matrix verdict for SupraSyn
   (Should-split), recorded before the capability exists.
3. **Candidate generation stays isolated.** Candidate generation happens only
   in an isolated authorized build/test pipeline, never on a production
   Worker/DO path.
4. **Honest status.** Not available means not available. An interface
   existing is not evidence that the capability ships.

## 2. Synthesis on main

No production Cloudflare runtime capability exists. Candidate generation only
in an isolated authorized build/test pipeline.

## 3. Boundaries

- **SupraSyn vs SupraReg:** SupraSyn creates synthesized artifacts.
  SupraReg owns their registered identities. If SupraSyn is built, its
  identity minting splits to SupraReg by rule.
- **SupraSyn vs SupraFlo:** SupraSyn synthesizes tools. SupraFlo executes
  jobs that use them. Synthesis never executes a production job.
- **SupraSyn vs SupraBox:** Candidate generation runs in an isolated
  authorized build/test pipeline. Isolation is SupraBox's shape; the
  synthesis itself is SupraSyn's — and neither is a production path today.
- **SupraSyn vs SupraSec:** A synthesized tool is usable only after review,
  signing, and staged promotion. Synthesis never ships an unsanctioned tool
  into production.

## 4. Landed vs open

**Landed on main:**

- Nothing. No controlled tool/code synthesis capability exists.

**Open:**

- The capability itself: no controlled synthesis path exists (supralab.md §4,
  Not available). The split rule (registry identity to SupraReg) is recorded
  here so the build, when it comes, does not invent a second registry.

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. There are no landed product surfaces; the contract is
the boundary above.

| Product | Complete features | Evidence |
|---|---|---|
| (none) | No production surface | supralab.md §4: Not available |

**Qualities:** loosely coupled through named ports/gateway/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.
