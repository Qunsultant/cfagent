# SupraBox — the isolated sandbox capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md). **Execution account:**
[`supraflo.md`](supraflo.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraBox owns isolated sandbox compute: bounded, isolated execution for
research, evaluation, and agent work, separate from production runs. A sandbox
is a place where untrusted or exploratory work runs without touching
production state. **SupraBox is sandboxing, not research** (owner correction
2026-12-01, #7033): research questions, hypotheses, and screen definitions
are SupraRes's. SupraBox provides the isolated place; it does not ask the
questions.

SupraBox does not execute production jobs, evaluate strategies, or hold
research conclusions. SupraFlo executes production runs; SupraSim evaluates;
SupraRes holds the conclusions.

## 1. Isolation contract

1. **Isolation is the product.** A sandbox session runs bounded work inside
   an isolation boundary. Work that escapes the boundary is not sandboxed
   work.
2. **Sandbox work is not production work.** A sandbox run never writes
   production records, places orders, or publishes outputs as if it were a
   production run.
3. **Sessions are named.** A sandbox session, its isolation boundary, and its
   artifacts are named records. An unnamed sandbox is not a sandbox.
4. **Honest status.** Isolated sandbox compute is not a production path
   today. A binding and a gateway existing is not evidence that sandboxing ships
   as a production capability.

## 2. Sandboxing on main

The `SandboxAgent` Durable Object binding and the `run_sandbox_command` gateway
exist. Isolated sandbox compute is not a production path for research or
evaluation runs today.

## 3. Boundaries

- **SupraBox vs SupraRes:** SupraRes owns research questions, hypotheses,
  and screen definitions. SupraBox owns the isolated place. Research that
  needs isolation runs inside SupraBox; SupraBox does not ask research
  questions.
- **SupraBox vs SupraSim:** SupraSim evaluates strategies. SupraBox isolates
  the evaluation when it needs isolation. Isolation is not evaluation.
- **SupraBox vs SupraFlo:** SupraFlo executes production jobs under lifecycle
  controls. SupraBox never executes a production job.
- **SupraBox vs SupraSec:** SupraSec decides trust policy. SupraBox provides
  the isolation boundary. A boundary is not a policy decision.

## 4. Landed vs open

**Landed on main:**

- `SandboxAgent` DO binding and `run_sandbox_command` gateway.

**Open:**

- Isolated sandbox compute as a production path for research/evaluation runs
  (supralab.md §4). The gap is a stated boundary, not a tracked issue in this
  record.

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

| Product | Complete features | Evidence |
|---|---|---|
| Sandbox sessions | Named sessions; isolation boundaries; sandbox artifacts | `SandboxAgent` DO binding, supralab.md §3 |
| Sandbox commands | Bounded commands through the sandbox gateway | `run_sandbox_command`, supralab.md §3 |

**Qualities:** loosely coupled through named ports/gateway/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.
