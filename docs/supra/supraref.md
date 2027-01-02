# SupraRef - Reference Capability

| Field   | Value                                                              |
| ------- | ------------------------------------------------------------------ |
| Type    | Capability definition (docs/documentation/templates/capability.md) |
| Owner   | OrgHub / CEO                                                       |
| Status  | Defined; implementation: not recorded                              |
| Updated | 2026-12-31                                                         |

## 1. Purpose

SupraRef records domain strategy, objectives, and workforce inputs once, in one authoritative place. Hubs and capabilities reference that record; they do not copy it. Every downstream decision is therefore traceable to a single recorded reference.

## 2. Scope and boundaries

### 2.1 In scope

- Recording strategy, objectives, and workforce inputs from WisHub / CDO.
- Publishing stable references other capabilities cite instead of duplicating.
- Providing the baseline for evidence, benefits, and verdicts.

### 2.2 Out of scope

- Evidence itself (SupraKno), benefits (SupraRev), verdicts (SupraAud).
- Hub-local copies: no hub carries its own copy of a capability.

## 3. Inputs and outputs

| Direction | Item                                        | Counterparty                   |
| --------- | ------------------------------------------- | ------------------------------ |
| Input     | Strategy, objectives, workforce inputs      | WisHub / CDO                   |
| Output    | Stable citable references                   | Consuming hubs                 |
| Output    | Baseline for evidence / benefits / verdicts | SupraKno / SupraRev / SupraAud |

An input that has not been supplied is **not recorded**. Consumers surface that state explicitly and never substitute an assumed value.

## 4. SupraWay alignment

SupraRef follows the SupraWay pattern catalogue (src/supra/supraway/, stewarded by OrgHub): one reference cited many times; record home separate from actor; unknown reported as not recorded, never zero or assumed.

## 5. Roles and accountability

| Role                           | Accountability                                  |
| ------------------------------ | ----------------------------------------------- |
| OrgHub / CEO                   | Owns SupraRef and this definition               |
| WisHub / CDO                   | Supplies strategy, objectives, workforce inputs |
| SupraKno / SupraRev / SupraAud | Evidence / benefits / verdicts vs baseline      |

## 6. Controls and evidence

Every published reference is traceable to its recorded input and supplying party. Changes are versioned through normal repository review; consumers cite the version relied on. Untraceable assessments are not recorded, not passes or failures.

The wired consumer is `scripts/metrics/scorecard/collect.mjs`: it reads the
capability ownership row in `docs/supra/suprahub.md`, and the generated OrgHub
dashboard/test pipeline verifies that `SupraRef` is owned by OrgHub and cited
in the capability inventory. `docs/architecture/solution/supraref-solution.md`
owns the solution pointer, `docs/plans/supraref-plan.md` owns delivery status,
and `docs/supra/supraways/supraref-supraway.md` owns the use pattern.

## 7. Measures

| Measure                         | Target       | Current      |
| ------------------------------- | ------------ | ------------ |
| Reference coverage              | not recorded | not recorded |
| Input currency                  | not recorded | not recorded |
| Citations resolving to a record | not recorded | not recorded |

Targets are recorded only when a governing source records them; this document does not invent targets.

## 8. Landed vs open

- Landed: assignment to OrgHub / CEO in docs/supra/suprahub.md (34/34 assigned, 0 open); this definition.
- Open: implementation not recorded; targets and values not recorded; OI-007 in suprahub.md.

## 9. References

- docs/supra/suprahub.md; docs/supra/suprakit.md; docs/supra/supraways/suprakit-supraway.md
- docs/documentation/templates/capability.md; docs/documentation/templates/supraway.md; src/supra/supraway/

## 10. Changelog

| Date       | Version | Change                         |
| ---------- | ------- | ------------------------------ |
| 2026-12-31 | 1.0     | Initial capability definition. |
