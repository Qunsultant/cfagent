# SupraOps plan — full automation of GitOps and CI/CD

Owner direction 2026-12-21; renamed 2026-12-25 (#8604) from
the former automation name to the `<capability>-plan` pattern
(cf. `supraexp-plan.md`; hub plans use `<hub>-plans`, cf.
`sechub-plans.md`). Capability: SupraOps
(`docs/agents/supraops/README.md`). Ways: `docs/supra/supraway.md`
(suprahub-SW-24…suprahub-SW-31). Solution:
`docs/architecture/solution/supraops-solution.md`.
Listed only from `docs/index.md`.

## Generation sequencing (owner 2026-12-25)

Design-first: solution and this plan land before pipeline code; the
fleet conforms to the written design, code follows. The definition
contract is versioned with generated migration and contract tests;
security invariant fields live inside the contract, generated
invariant tests fail closed (see solution amendments).

CTO single accountable owner platform-wide including #8116/#8117;
slices are collaboration, not ownership. Sequence:

1. Definition contract (CTO, SupraVia #8578): one definition per
   capability in its folder, capability owner authors, registered in
   SupraReg.
2. Pipeline (CDO collaborator, #8163): registry/runner/drift gate,
   data-schema derivation; #8152 catalogue/census/barrels module
   inside the one pipeline.
3. Security proof (CISO collaborator): permission verdict, generated
   invariant tests, gate; SupraSec proof case. Generation never
   widens auth/permission, drops HITL, creates live-order path
   outside SupraExe, or carries credentials beyond SupraSec
   references.
4. Gateway slice (CBO collaborator): same schema object for gateway
   validation; doors/NLQ retire into one Hono gateway.
5. Copilot MCP-client (CAIO collaborator): MCP protocol only, never
   in-process, as NLQ retires.
6. Residency enforcement #8117 consuming the generated census;
   deep-import census → 0. One-language TypeScript census → 0
   shell/Python. Nightly full suite, release only on green.

## Existing issues brought under SupraOps (no new programme)

Enrollment/queue: #7447, #7725, #7938, #7942. Stacked PRs: #5176.
GitOps core: #7061, #6578, #6409 (reconcile to one parent), #7724.
Process rules: #4073, #4089, #4079, #4052, #4087, #4081, #4083.
CI selection: #7748. Anti-work-loss: #3437.

## Gaps (new sub-issues under SupraOps parent)

1. Baseline/pin re-derivation when main moves.
2. Completion-report (§15) drafting from merged PR.
3. Superseded close after replacement merges, with proof.
4. Known-class red-CI auto-fix (stale baseline, census doc, barrel
   import).
5. Daily-duty evidence collection automation.
6. Trusted-enrollment diagnosis (why green PRs were not enrolled).

## Sequence

Enrollment first, windows, stacked-PR rule, process rules, CI
selection, then gap fills, generation sequencing above in parallel
slices. Each reuses watchdog/auto-merge machinery; no new system.

#CDO-mha7 #CISO-bhdm
