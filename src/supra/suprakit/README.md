# SupraKit — foundation kit code home

Issue #9162 (first code slice, decided architecture solution
§16, Venus 2026-12-30). Documents: `docs/supra/suprakit.md`
(capability), `docs/architecture/solution/suprakit-solution.md`
(solution), `docs/plans/suprakit/suprakit-plan.md` (plan),
`docs/architecture/standards/capability-definition-standard.md`
(normative definition standard §§2.6/2.7/2.8/2.9).

## What exists in this slice

| Folder | Contents |
|---|---|
| `definition/` | Canonical capability-definition contract (identity, ownership §2.6, operations subsection reusing defineOperation types, every §2.1/§2.7 section declared-or-none, classification §2.8 required-aspect catalogue), Zod definition schema, and the generated canonical JSON Schema `capability-definition.schema.generated.json` (drift-checked in CI). |
| `creator/` | Hybrid creator: `defineCapability` typed authoring entry (plain typed object, thin inference builder, deep freeze), `none(reason)`, `defaultClassification(...)` enumerating every required aspect with honest residue proof status. |
| `validator/` | Fail-closed coded validator (`CLASS_*` §2.8.6 plus ownership/section/operation codes) and generated classification census. Wired into CI via `scripts/ci/validate-definitions.mjs`, run by the SupraOps QA workflow "definition validator" step. |
| `generators/` | Generator contract/registry/runner, registered operation-contract/component-contract/codeowners generators, operations generator and catalogue entrypoint (#9170, build-time only). |
| `projections/` | Pure definition → catalogue artifact projection, registered as `capability-catalogue`, drift-checked in gen:check. |
| `index.ts` | The one barrel (`@supra/kit`); generator types only, no runtime generator code. |

## What does not exist yet (named residue, decided sequence §16.12)

Generator extraction landed as a subset (#9170): 14 of 25 engine
files moved as-is with equivalence + planted-drift proof; 11
`scripts/generate/` entrypoints remain named residue for the
follow-up slice under #8116. `projections/` api/mcp/a2a/client,
`bindings/`, `operator/`, `tck/` land with their slices, then the
Stock Screener v2 reference end to end. No empty stub folders are
created ahead of real code. Generated/hybrid classification bases
stay `proofStatus: residue` except the Screener catalogue aspect
proven in #9170; residue is never claimed as generated coverage.

## Authoring a definition

Author in the capability home as `<name>Definition.ts` exporting
`<NAME>_DEFINITION = defineCapability({...})`; discovery and CI
validation are automatic (`npm run validate:definitions`).
Vocabulary (lanes, review domains, hubs) is externalized in
`config/definition-validator.json` under `suprakit`.
