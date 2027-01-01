# Generation Standard

Status: active. Owner: CDO-mha7 with CTO-mbshr ruling authority. This
markdown standard is the generation requirements home and is completed
first, before dependent criteria, census, and test requirements; code
conforms and evolves to meet it, document first. The classification
model itself lives in the capability definition standard §2.8 and is
pointed to, never restated as a second model. A JSON technical file
is never the documentation answer for generation or for checks.

## Table of contents

1. Purpose
2. One definition, every surface generated
3. Generated, custom, hybrid — per capability
4. Tests — same model, naming, mapping
5. Mapping, catalogue, provenance, census
6. Generator registry, gen:all, gen:check, planted drift
7. No manual step, no noop
8. Residency and conversion
9. Enforcement
10. Conformance and named gaps

## 1. Purpose

One capability definition generates every derivable surface. Nothing
derivable is hand-authored, hand-copied, or hand-maintained. A
hand-authored derivable surface is duplication, a census defect, and
a merge-blocking conformance failure.

## 2. One definition, every surface generated

1. The single capability definition is the only authoring entry for
   an operation: identity, schemas, permissions, errors, limits,
   sections, and classification per aspect.
2. From that one definition the generator emits, with identical
   operation identity on every surface: API routes, MCP tools, user
   interface, tests, documentation, catalogues, registries, routes,
   and typed client. No surface is authored separately, and no
   intermediary, door, or second registry re-states the definition.
3. Generated names are derived, never chosen per surface: the API
   and MCP names share the identical remainder after their prefix,
   and every generated file names its generator and definition
   source in its header with DO NOT EDIT.
4. A surface that cannot yet be generated is named residue with
   owner and successor slice in census. Residue is never presented
   as generated coverage, and a generated claim without a named
   generator, definition source, or drift proof fails.

## 3. Generated, custom, hybrid — per capability

1. Every aspect and every file is classified exactly one of
   generated, custom (manual-custom), or hybrid, per capability
   definition standard §2.8. Unclassified fails validation.
2. Class homes are per capability, never top-level: code lives in
   src/supra/<capability>/generated, src/supra/<capability>/custom,
   or src/supra/<capability>/hybrid, and tests mirror the same homes
   at tests/supra/<capability>/generated, custom, or hybrid.
   Top-level generated, custom, or hybrid folders are a defect.
3. Generated: fully derived from the definition by a named
   generator; hand-editing the output fails the Policy Gate.
4. Custom: authored judgment, algorithm, experience, or narrative a
   generator cannot derive; resident in exactly one owning
   capability, behind a declared port or contract, with rationale,
   owner, and migration target declared.
5. Hybrid: generated base plus custom extension as a declared pair
   through a named seam, never mixed in one file. The generated base
   is never edited; the custom extension consumes it only through
   the seam; removing the extension leaves a working generated base.
6. Migration moves custom to hybrid to generated, one builder per
   unit, no parallel path: extract the derivable base behind a
   generated contract, move the manual residue behind the seam, then
   generate the enhancement when it becomes derivable and archive
   the manual seam losslessly at zero callers with successor named.

## 4. Tests — same model, naming, mapping

1. Tests follow the same three classes in the same per-capability
   homes: mirrored operation, contract, and component tests are
   generated; judgment, algorithm, experience, and journey tests are
   custom; generated base plus custom extension is a hybrid pair.
2. Naming grammar is
   tests/supra/<capability>/generated, custom, or hybrid, then
   <level>/<subject>.<type>.<size>.<integrity>.test.ts, where level
   is component, component-integration, system, system-integration,
   acceptance, or static, and subject is the kebab-case operation or
   code subject. The naming standard and quality assurance standard
   own the grammar detail; this standard points there.
3. No issue or pull-request number appears in any test filename,
   ever. An issue or pull-request reference lives only as a code
   comment where needed; traceability lives in the generated test
   catalogue.
4. Every test maps to exactly one owning capability folder
   residency. Flat root tests, unmapped tests, duplicate tests, and
   non-resident tests fail. Manual tests in a touched capability
   convert to automated generated or mirrored tests in the same
   pull request, the manual original is archived in the same pull
   request, and the manual census falls, or a named dedicated
   conversion slice is declared.

## 5. Mapping, catalogue, provenance, census

1. The mapping from definition to every generated surface, test, and
   catalogue row is itself generated from the definition, never a
   hand registry. The generated catalogue records provenance per
   artifact: class, generator, definition source, owning capability,
   and proof status.
2. Census is gate-computed against current main, never hand-counted
   or claimed in a pull-request body: generated, custom, and hybrid
   split, unclassified at zero, non-resident and manual-test counts
   ratcheting only down, reviewed daily so nothing silent-success or
   manual is introduced.
3. A change that moves an aspect toward manual is a named downgrade
   with reason and owner, never absorbed silently into a baseline.
   Baselines only fall, in the pull request that removes the debt.

## 6. Generator registry, gen:all, gen:check, planted drift

1. Every generator is registered once with its definition inputs,
   outputs, and drift check. One generator per surface; a second
   generator for the same surface is duplication and fails.
2. gen:all regenerates every surface from the definitions;
   gen:check fails on any drift between definition, generated
   output, catalogue, registry, and documentation. Hand-edited
   generated or baseline output without its generator or definition
   in the same diff fails as a manual step.
3. Every generator and every check carries planted bypass or
   planted drift fixtures proving the failure fires: hand-edited
   generated output, generated marker without header, custom content
   in a generated file, hybrid without seam or pair, flat, unmapped,
   or duplicate test, and issue-numbered test filename.
4. Checks documentation is markdown first: the verify document
   defines every check requirement categorized conformance,
   convergence, generation, optimization, maturity, or other,
   classified mechanical or judgment, with mechanism and proof. The
   JSON registry is generated from that markdown for machine
   consumption and drift-fails against it; it is never the
   documentation.

## 7. No manual step, no noop

1. No manual CI/CD step is introduced, ever. Every pull request
   removes a manual step or the gate verifies none is in scope;
   census, baseline, and body-claim manual steps count until their
   automation lands. A remaining manual step fails the gate.
2. No noop anywhere: silent-success patterns — noop identifier,
   empty handler, swallowed catch, notice-only success, workflow
   step succeeding without acting, manual claim — fail mechanically
   in the diff and merge group, with legitimate default callback,
   test stub, or gate detection only through the externalized
   allowlist. Daily census on main proves the count only falls.

## 8. Residency and conversion

1. All code for a capability lives in its generated, custom, or
   hybrid home. New code outside the class home fails; touched code
   outside the class home moves whole, consumer wired and proven,
   with the original archived on successor proof, or a named
   dedicated conversion slice or dispensation is declared.
2. Conversion slices are file-disjoint, one builder per requirement,
   small and vertical with consumer wired, declared dependencies,
   shared surfaces generated in CI rather than hand-edited, and
   census delta computed by the gate. Everybody opens conversion
   pull requests alongside improve, mature, and optimize work;
   nobody waits on an owner to start.

## 9. Enforcement

Policy Gate checks (r), (ai), (ak), (al), and (am) plus SupraOps QA
census enforce this standard as required checks on pull request and
merge group, each with planted fixtures, externalized patterns and
allowlists in the existing config home, and no hardcoded lists in
code. Every check is categorized conformance, convergence,
generation, optimization, maturity, or other in the verify document
registry fields, and every check maps to a criterion there.

## 10. Conformance and named gaps

Generation coverage is the proven-generated share from census
provenance, not a claim. Residue aspects carry owner and successor
slice; unclassified is zero or conformance fails. This document
evolves first when the model changes, and code, generators, checks,
and census conform to it in the same or the named successor slice.
