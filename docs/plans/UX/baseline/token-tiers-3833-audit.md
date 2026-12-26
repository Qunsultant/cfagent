# Token tiers + Rule of Three + anti-drift audit (#3833)

Measured on main `17758ad` (post-#3830 merge), 2026-12-01. Auditor:
`node scripts/qa/tokens/token-tiers-audit.mjs`. Baseline:
`tests/token_tiers_baseline_3833.json` (zero violations). Gates:
`tests/token_tiers_gate_3833.test.ts`,
`tests/rule_of_three_survivors_3833.test.ts`,
`tests/anti_drift_gate_3833.test.ts`.

## 1. The tier model as implemented

§2.4's diagram shows a DTCG 3-tier model (Tier 1 global primitives
→ Tier 2 semantic → Tier 3 component). The code implements a version of
it with two honest differences, recorded here rather than papered over:

- **There is no Tier 1 color palette in code.** §2.4's diagram names
  `color.palette.slate.900` as a Tier 1 primitive. No `--palette-*` or
  `--color-palette-*` token exists. The theme maps ARE the palette: each
  of the 106 `--color-*` semantic roles holds its literal value directly
  in the dark / light / high-contrast maps. Tier 2 roles holding literals
  is the design, not a violation. Building a separate palette tier is a
  redesign, out of scope for this slice.
- **There are no Tier 3 component color tokens in code.** §2.4's diagram
  names `button.primary.bg`, `card.container.border`, `chip.action.hover`.
  None exists. The only Tier 3 tokens are three sizing tokens
  (`--card-padding`, `--table-row-height`, `--input-padding`), redefined
  per density, never per theme. Component colors come from Tier 2
  semantic roles used directly in `primitives.css`. The tier gate
  enforces the rule prospectively: a component color token added later
  must reference Tier 2, never a literal and never Tier 1.

The tier model this slice enforces, as implemented:

| Tier | Where | Contents | Literals allowed |
|---|---|---|---|
| T1 primitives | `:root` in `tokens.css` | Scales (space / radius / font / shadow / transition), density defaults, brand constants (`--brand-<network>`) | Lengths; brand hexes (third-party identity colors, theme-invariant by definition, #471); shadow rgba composites |
| T2 semantic | The three theme maps | 106 `--color-*` roles + theme-varying composites (`--gradient-*`, `--shadow-*` per theme, `--scrollbar-*`, `--modal-backdrop-bg`, `--text-shadow-*`) | Yes — the maps ARE the palette |
| T3 component | `:root` + density blocks | 3 sizing tokens only | No color literals (must reference T2) |

## 2. Measurement results (main 17758ad)

- **Theme equivalence (C1): HOLDS.** All three theme maps define
  identical full token sets: 140 roles each (106 `--color-*` + 16
  Tier 1 shadows + 18 theme composites), zero differences.
- **Tier inversion (C2): ZERO.** No Tier 2 definition references a Tier
  3 token; no Tier 1 scale token references Tier 2 / Tier 3 / brand.
- **T3 literals (C3): ZERO.** The three sizing tokens hold lengths only.
- **Color outside maps (C4): ZERO.** No `--color-*` definition exists
  outside the three theme maps (`primitives.css` defines zero).
- **Brand use (C5): 5 grandfathered uses, baselined.** `var(--brand-*)`
  appears outside `primitives.css` only in the frozen
  `styles.deprecated.css` (Google yellow/text/gradient ×3, Slack
  gradient ×1 — brand surfaces, not UI chrome). Zero uses in any other
  file. The gate fails on any new use elsewhere.
- **Brand-alias use (C6): ZERO outside `primitives.css`.** The
  `--brand-bg / --brand-border / --brand-color` aliases are defined
  inside `.ui-btn.ui-brand-*` scopes; a use elsewhere would read an
  undefined custom property.

Baseline: **0 violations**. The gate fails on the first new violation and
on any inventory drift (a token added without a baseline bump in the
same PR fails until the baseline rides with the change and the PR body
names the reason).

## 3. Rule-of-Three survivors (registered, with justifications)

Most families sit at or under three and need no entry. Six deviation
families are registered in `tests/rule_of_three_survivors_3833.json`
(the gate re-measures each live):

| Family | Pinned | Justification (short) |
|---|---|---|
| margins | 7 utilities, no-new ratchet | Pre-#4913 set stands until the utilities slice tightens it to 3 |
| ui-grow | exactly 17 | No Flex grow prop exists; the grow-to-fill-a-Flex-row pattern needs it |
| ui-clip | exactly 1 | No Card clip prop exists |
| ui-workspace-grid | exactly 1 render | WorkspaceGrid's internal hook; pages never write it |
| truncation | both mechanisms, scoped | Neither can replace the other (block vs td scope) |
| SummaryCard | capped at 1 | Sunken surface + emphasized total row have no primitive equivalent |

### The §3.6 question, confronted

The issue asked for Rule-of-Three exceptions "registered with
justifications". §3.6 (the exceptions register) is **VOID per Q6**
(Ceos 2026-11-15 — "no exceptions, one consistent implementation";
`consolidated-design-system.md` §3.6). This slice does NOT revive it:
the file is named `rule_of_three_survivors`, not `exceptions`, and its
header states the VOID. What it registers is the current standard's
pinned survivor sets — families standing while their #3052 proposals
or follow-up slices are open — not exception entries granting
divergence. A family over the limit is still collapsed per Q6; the
register records which families are in that state and what would
collapse them.

## 4. §6.3 coverage — all four checks exist

| §6.3 check | Enforcer | Baseline |
|---|---|---|
| 1. Style conformance | `tests/ux_bespoke_ceiling_2177.test.ts` + `tests/ux_inline_baselines_3047.json` | Per-file baselines + global ceiling 551 |
| 2. Color-palette conformance | `tests/ux_token_coverage_ratchet.test.ts` | Zero raw literals outside the token sources |
| 3. Component re-export conformance | `tests/ux_token_coverage_ratchet.test.ts` | `tests/ui_primitives_1337.json`, exemptions pinned empty (ADR-0004) |
| 4. Brand neutrality census | `tests/neutrality_census_3525.test.ts` | Embedded shrink-only baseline |

The manifest (`tests/anti_drift_manifest_3833.json`) records these four
plus the adjacent guards (contrast drift, tokens:gen drift, token
tiers, RoT survivors). The manifest gate
(`tests/anti_drift_gate_3833.test.ts`) proves each check still exists
and still asserts: deleting or weakening a check without a manifest
update in the same PR fails.

## 5. Doc drift fixed in this slice

- **§6.3 item 1** stated an absolute ban ("asserts that no .tsx or
  .ts files contain inline `style={{...}}`"). The implemented
  enforcement is the ratchet (551 inline styles exist, grandfathered by
  per-file baselines; growth must bump the ceiling deliberately with a
  reason). The doc now states the ratchet.
- **§6.1 third button variant** read "Ghost / Destructive
  (transparent text-only or guarded red)". The code's survivors are
  primary / secondary / danger — ghost was folded to secondary and
  danger kept instead (the 48 danger sites are destructive
  confirmations where a ghost button would lose the warning signal).
  The doc now names Danger.

## 6. Known gaps NOT fixed here (recorded, not hidden)

- **DTCG Tier 1 color palette and Tier 3 component color tokens do not
  exist** (§2.4 diagram vs code — see §1). Building them is a redesign,
  not an enforcement slice. No issue filed from this slice (main chat
  owns filing).
- **`--color-on-gradient` contrast is unmeasured.** The token-contrast
  drift test checks token pairs; `--color-on-gradient` (#fff in light)
  is paired against `--gradient-trade`, which is a gradient, not a
  single color — the script cannot evaluate it. This is the Trade
  button white-on-white gap, owned by #6938 item 3 (and #6939 color
  standardization). The tier gate does not claim it.
- **The utilities slice has no issue number.** The margins ratchet's
  proposal field names the slice; filing it is main-chat work.

## 7. Baseline bumps (each names its reason)

- **#7320 S1 — the one content inset (2026-12-07).** Two tokens added,
  both `other`-tier sizing tokens: `--content-inset` (`tokens.css`,
  `var(--space-4)`, owned by the shell layer — every page's text sits
  at exactly this edge) and `--shell-inset` (`primitives.css`, set to
  `0` by `.ui-page-frame` so a shell hosted inside the frame adds no
  second inset; the inset applies exactly once). Inventory:
  `tokens.css:other` 73 → 74, `primitives.css:other` 0 → 1.
