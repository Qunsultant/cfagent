# SupraOps Solution — delivery automation and generation

Capability: SupraOps. Plan: `docs/plans/supraops-plan.md`.
Ways: `docs/supra/supraway.md` (suprahub-SW-24…suprahub-SW-31).
Capability pointer: `docs/agents/supraops/README.md`.
Listed only from `docs/index.md`. Owner direction 2026-12-25 (#8604):
single owner, single implementation, multiple collaborators.

## Model

One definition per capability, authored by its owner in its folder,
registered in SupraReg; everything generated from it. CTO single
accountable owner platform-wide including #8116/#8117; slices are
collaboration, not ownership: CDO pipeline, CISO security proof,
CBO gateway slice, CAIO Copilot MCP-client.

## Amendments (owner 2026-12-25)

1. Design-first: this solution and `docs/plans/supraops-plan.md` land
   before pipeline code; the fleet conforms to the written design,
   code follows. No mechanism built before its consumption boundary.
2. Versioned definition contract: the contract is versioned, and a
   shape change migrates every capability mechanically with generated
   contract tests; no lane breaks one by one.
3. Security invariant inside the contract: permission scope, HITL
   (proposer ≠ approver), audit, and credential-reference fields are
   definition fields; generated invariant tests fail closed. The CISO
   proof slice plugs into the contract, not beside it.

## Artifact table

| Artifact                  | Home                                   | Owner                             | Generated from                                 |
| ------------------------- | -------------------------------------- | --------------------------------- | ---------------------------------------------- |
| Capability definition     | `src/supra/<capability>/`              | Capability owner; CTO contract    | Authored once                                  |
| Registry entry            | SupraReg                               | CDO pipeline                      | Definition                                     |
| Catalogue                 | SupraReg catalogue                     | CDO pipeline (#8152 module)       | Definition                                     |
| Census                    | SupraOps generation                    | CDO pipeline (#8152 module)       | Definition + tree                              |
| Barrels                   | `src/supra/<capability>/index.ts`      | CDO pipeline (#8152 module)       | Definition                                     |
| API routes                | SupraVia gateway                       | CTO/CBO gateway slice             | Definition                                     |
| MCP tools                 | SupraVia gateway                       | CTO/CBO gateway slice             | Definition                                     |
| OpenAPI document          | SupraVia gateway                       | CTO                               | Definition                                     |
| Client types/client       | SupraExp consumption                   | CPO collaborator                  | Definition                                     |
| Zod schemas               | Capability doors                       | Capability owner                  | Drizzle table via drizzle-zod                  |
| Door validation           | Hono gateway                           | SupraVia/CTO                      | Zod schema (`@hono/zod-validator`)             |
| Tests                     | `tests/supra/<capability>/`            | Capability lane; SupraIVV verdict | Definition + fixtures                          |
| Documentation             | `docs/supra/`, `docs/index.md` listing | Capability owner                  | Definition + decision register                 |
| Doc-sync map              | `config/doc-sync-map.json`             | SupraOps                          | Definition (target; hand rows until generated) |
| CI selection              | SupraOps CI                            | SupraOps/SupraIVV                 | Definition + change graph                      |
| Drift gate verdict        | Policy Gate / CI                       | SupraOps; CISO invariant          | Generated vs committed diff                    |
| Security proof            | SupraSec proof case                    | CISO collaborator                 | Definition permission fields                   |
| Gateway validation schema | SupraVia gateway                       | CBO collaborator                  | Same schema object                             |
| Copilot MCP-client        | SupraSyn/Copilot                       | CAIO collaborator                 | MCP protocol catalogue                         |
| Edge configuration        | API Shield config                      | SupraOps; SupraSec quota          | Definition                                     |
| Duty proof census         | SupraOne daily proof                   | Duty lead                         | Census deltas                                  |

## Invariants

Generation never widens auth/permission scope, drops HITL
(proposer ≠ approver), creates a live-order path outside SupraExe,
or carries credentials beyond SupraSec references. SupraAud records
allow and deny. Fail closed: missing verdict is pending/failure,
never pass. Every PR declares `SupraWays:`; Policy Gate fails a
missing declaration by name. #CISO-bhdm
