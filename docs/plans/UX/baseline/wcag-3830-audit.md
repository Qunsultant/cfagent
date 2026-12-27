# WCAG 2.2 AA audit — baseline (#3830, S7 of #3695)

**Date:** 2026-12-01 · **Main audited:** `39faa3d` · **Auditor:** `node scripts/qa/wcag/wcag-audit.mjs`
**Standard:** `docs/architecture/domains/UX/consistent-ux-standards-and-patterns.md` §2.1,
enforced by the definition of done (`docs/architecture/domains/UX/ux-architecture.md` §20:
"Keyboard and relevant assistive-technology flows are tested").

## Method

Static audit of the whole client tree (`src/client`, 47 routes: template 11,
shell 20, hub 15, exception 1 — `tests/ux_shell_exceptions_3047.json`).
No browser, no axe: jsdom has no layout engine, so rendered bounding boxes
are out of scope (the same caveat the #4825 composed gate states). Target
size is measured at the primitive level (min-height in `primitives.css`),
not per rendered element; rendered colours other than the token pairs
need a browser runner and are out of scope here.

The auditor is deterministic and re-runnable; the machine-readable
baseline is `tests/wcag_baseline_3830.json` (126 findings) and the gate
is `tests/wcag_gate_3830.test.ts`, which fails on NEW violations against
the baseline — never on the recorded baseline itself. Fixing a finding
removes it from the baseline in the fixing PR.

## Results by §2.1 dimension

| Dimension (§2.1) | Result | Verdict |
|---|---|---|
| Contrast (token pairs) | 75 pairs, 0 below AA 4.5:1, 2 manual-review (translucent bg) | PASS — owned by `scripts/qa/tokens/token-contrast.mjs` + `tests/ux_token_contrast_drift.test.ts`; recorded here by pointer only |
| Focus appearance (2.4.11/2.4.13) | 18 `outline: none` sites; 10 paired with a visible indicator, 8 unpaired | 8 findings (F1–F8) |
| Focus order | 0 positive tabindex | PASS |
| Keyboard reachability | 30 clickable non-interactive elements without role + tabIndex + onKeyDown | 30 findings (K1–K30) |
| Accessible naming (1.3.1/4.1.2) | buttons 10/1022 unnamed, inputs 62/469, selects 11/150, textareas 0/1, images 0/3 without alt | 83 findings (N1–N83) |
| Live regions | polite 5, explicit assertive 0, role=status 26, role=alert 29; chat stream 0 | 2 findings (L1, L2) |
| Reduced motion | 2 `prefers-reduced-motion` queries; skeleton static, transitions/toast stop, spinners only slow to 1.6s | 1 finding (R1) |
| Target size (2.5.8) | min 26px (pill-sm), max 40px (segmented-lg); no 44px primary-trigger size | 1 finding (T1); 24px minimum met everywhere |

## Findings

### Focus — 8 unpaired suppressions (high)

`outline: none` with no `:focus` / `:focus-visible` / `:focus-within`
replacement in the same file. A keyboard user tabbing to these controls
gets no visible focus indicator.

- F1 `src/client/components/ui/primitives.css:541` — `.ui-modal:focus`.
  The dialog container is a programmatic focus target (focus trap entry)
  with its outline suppressed and nothing in its place.
- F2 `src/client/components/ui/primitives.css:1244` — `.ui-drawer-panel:focus`.
  Same pattern as F1, drawer container.
- F3 `src/client/landing.ts:1048` — `.search-input`. The landing search
  input; the file's focus rules are all `:hover`.
- F4 `src/client/options/flows/optionsFlows.css:39` — `.flows-subtab-btn`.
  A tab button; the file contains no `:focus` rule at all.
- F5 `src/client/options/flows/optionsFlows.css:720` — `.flow-range-slider`.
- F6 `src/client/options/flows/optionsFlows.css:858` — `.flow-comp-select`.
- F7 `src/client/options/flows/optionsFlows.css:883` — `.flow-comp-input`.
- F8 `src/client/options/riskAnalysis.css:535` — `.risk-sizing-input-wrap input`.

Fix shape (follow-on, not this slice): give each a `:focus-visible`
replacement in the shared layer — the primitives' `--shadow-focus-ring`
for the shared cases, a local ring/border for the page CSS. F4–F7 are
four sites in one file and belong in one fix.

Paired and conforming (10 sites, not findings): `.ui-btn`, `.ui-tab`,
`.segmented-btn`, `.pill-btn`, `.ui-notice-dismiss`, `.ui-toast-dismiss`
(all `:focus-visible` with `--shadow-focus-ring`); `.ui-input` /
`.ui-select` (`:focus` ring + border); `.ui-input-bare` (via
`.ui-input-shell:focus-within`); `.ui-menu-item` (background change on
`:focus-visible`); research-reports inputs (`:focus` border-color).
28 further suppressions live in frozen `*.deprecated.css` files —
recorded in the baseline as informational, never gated.

### Keyboard — 30 inoperable clickables (high)

Clickable `div`/`span`/`tr` elements with `onClick` but without the
role + tabIndex + onKeyDown triple. A keyboard user cannot reach or
operate them at all.

- **Expand/collapse toggles, 14:** `ToolResultView.tsx` tool-card-header
  ×11 (53, 83, 130, 285, 310, 340, 404, 452, 491, 521, 549),
  `ReasoningView.tsx:8` reasoning-header, `OptionsStrategyCard.tsx:307`
  options-card-header, `WorkflowsHub.tsx:1184` FAQ row. The fix belongs
  in the shared card-header pattern, not per site.
- **Selectable cards, 7:** `McpApiExplorer.tsx` tool-item-card ×4
  (379, 500, 569, 652), `StrategyLibraryModal.tsx:174` strat-library-card,
  `FlowFiltersSidebar.tsx:175` flow-preset-card,
  `StrategyDiscoveryPanel.tsx:2062` strat-card.
- **Dropdown items, 2:** `StrategyDiscoveryPanel.tsx:1719, 2563`
  strat-dropdown-item.
- **Selectable rows, 3:** `FlowSummaryDualBars.tsx:29, 64` flow-bar-row,
  `StrategyDiscoveryPanel.tsx:2724` strat-ruler-tick.
- **Single controls, 4:** `GoogleAdUnit.tsx:157` google-ad-body (the
  whole ad body navigates on click — keyboard users cannot activate the
  ad), `PartnerDealsModal.tsx:210` network-item-chip,
  `AskAgentWidget.tsx:348` minimize trigger (`role="button"` with
  `aria-label` but no tabIndex and no key handler — inside a `<Button>`,
  so the trigger itself is mouse-only), `Table.tsx:79` `<tr onRowClick>`
  — in the shared Table primitive, so one fix covers every table.

Exemptions (auditor-enforced, not findings): `role="option"` rows are
listbox options driven by the owning input's arrow keys via
`aria-activedescendant` (`StockSearchBar.tsx` — verified pattern);
`*backdrop*` dismiss surfaces (keyboard path is Escape — verified in
Modal/Drawer — or the owning trigger); stopPropagation-only handlers
(event containment, not an action).

### Naming — 83 unnamed controls (high)

Every input/select/button must have an accessible name
(`<label>`, `aria-label`, or `aria-labelledby`). Placeholder is not a
name; `title` is not a reliable name.

- **Inputs, 62.** Dominant pattern: a `FieldShell` label whose `htmlFor`
  dangles — the wrapped `TextInput`/`Select` carries no matching `id`,
  so it auto-generates a different one (e.g. `RevenueTab.tsx:324`
  `FieldShell id="ext-title"` wrapping an id-less `TextInput`; same in
  `AdsTab.tsx` ×5, `ReferralsTab.tsx` ×4, `RevenueTab.tsx` ×12 total).
  The fix is one line per site: pass the matching `id` to the control,
  or use the control's own `label` prop (which wires `FieldShell`
  correctly — `TextInput.tsx` auto-generates the id and the label
  association). Remainder are placeholder-only bare inputs
  (`WorkflowsHub.tsx:1161` FAQ search, `MemoryBrowser.tsx:48, 58`,
  `McpApiExplorer.tsx:368, 442, 701`) and two labelless `Checkbox`
  usages (`AdminQueueWipePanel.tsx:751`, `StrategyLibraryModal.tsx:192` —
  `Checkbox` documents `label` as the one way to label it).
- **Selects, 11.** Same FieldShell pattern (`RevenueTab.tsx:333, 344,
  604`, `AdsTab.tsx:177`, `ReferralsTab.tsx:368`, `PaymentsPage.tsx:303,
  325`, `FlowFiltersSidebar.tsx:536, 569`, `AuditVaultPage.tsx:306`,
  `McpApiExplorer.tsx:635`).
- **Buttons, 10.** Title-only direction buttons
  (`FlowFiltersSidebar.tsx:327–377`, six `flow-dir-btn` with `title=`
  and icon-only children — `title` does not name the button);
  icon-only filter chips (`SetupCatalogPanel.tsx:43`,
  `StrategyReviewPanel.tsx:56`, `StrategyLibraryModal.tsx:158`);
  `OmnichannelPanel.tsx:338`. Fix: `aria-label` (the codebase's
  dominant pattern — 245 `aria-label` uses vs 5 raw `<label>` tags).

### Live regions — 2 findings

- L1 (high) **The chat stream is unannounced.** `Chat.tsx` contains
  0 `aria-live` and 0 `role=`; `AgentChatTabContent.tsx` contains 0
  `aria-live`. §2.1.3 requires streaming Copilot responses in
  `aria-live="polite"` (`aria-atomic="false"`). The composer itself is
  named (`aria-label="Ask the agent"`) — only the response stream is
  missing.
- L2 (medium) **No explicit assertive region.** `aria-live="assertive"`
  appears 0 times. Assertive announcements currently ride on
  `role="alert"` (29 sites: Notice/Toast/error surfaces, e.g.
  `ErrorBoundary.tsx`, `TradeExecutionPreview.tsx`). Verify the
  high-consequence events (§2.1.3: circuit-breaker trip, order
  rejection, trade fill, safety stop) actually announce through it,
  or add an explicit assertive region.

Conforming: 5 polite regions (`DocsAndReportsPanel`, `TabHoverItem`,
`MarketStatusPill`, `StockSearchBar` visually-hidden announcer,
`StrategyDiscoveryPanel` empty-state `role="status"`); ticker tape
correctly `aria-live="off"`.

### Contrast — 1 finding (rendered colour, not tokens)

- C1 (high) **Trade button white-on-white in light mode.**
  `.nav-trade-btn` (`styles.deprecated.css:9981`) sets
  `color: var(--color-on-gradient)!important` (#fff in light) while the
  primitive supplies a white background in light mode. The token audit
  cannot see it (it audits token pairs, not the bespoke override).
  Owner: #6938 item 3 (later PR) — recorded here, NOT fixed in this
  slice. Do not duplicate that fix here.

Token pairs themselves pass: 75 pairs, 0 below AA, 2 manual-review
(translucent `--color-muted` backgrounds, pinned in
`tests/ux_token_contrast_drift.test.ts`).

### Reduced motion — 1 finding (low)

- R1 **Spinners slow instead of stopping.** Under
  `prefers-reduced-motion: reduce` the skeleton goes static and
  transitions/toast animations stop, but `.ui-spinner` /
  `.ui-btn-spinner` only slow to 1.6s. §2.1.5 requires loaders to
  collapse to static indicators. No streaming-cursor animation exists
  to collapse (verified: no blink/caret animation in the client).

### Target size — 1 finding (medium)

- T1 **No 44px primary-trigger size.** Largest primitive button
  min-height is 40px (`segmented-lg`); `.ui-btn.size-md` is 38px.
  §2.1.1 requires 44×44 for primary operational triggers
  (Buy/Sell/Cancel/Confirm). The 24px minimum is met everywhere
  (smallest is 26px, `pill-sm`).

### Documentation drift — 1 finding (low)

- D1 **§2.1 cites a token that does not exist.** §2.1 names the focus
  ring token `ring-focus` (`rgba(59, 130, 246, 0.5)`, "2px solid ring
  with offset 2px"); the code uses `--shadow-focus-ring` (3px; dark
  3.80:1, light 3.31:1 vs card, #3606). The implementation is stronger
  than the doc. Fix: update §2.1 to name `--shadow-focus-ring`.

## Conforming (verified, not findings)

- Focus order: 0 positive tabindex anywhere in `src/client`.
- `tabIndex={-1}` appears in exactly three files, all legitimate
  focus management: `Chat.tsx:1621` (`#main-content`, the skip-link
  target), `Modal.tsx`, `Drawer.tsx` (focus traps).
- Skip link is mounted (`Chat.tsx:1563` `<SkipLink />`) and its
  target exists.
- `LeftNavBar.tsx:257` is the correct `role="button"` pattern:
  `tabIndex={0}` + `onKeyDown` (Enter/Space) + `aria-label`.
- Chat composer is named (`aria-label="Ask the agent"`).
- 1012/1022 buttons, 407/469 inputs, 139/150 selects named.
- 0 images without `alt` (3 total); 0 unnamed textareas.
- The `sr-only` class is unused (0 files); icon-only buttons rely on
  `aria-label` instead — that satisfies §2.1.4, so it is a pattern
  note, not a finding. A button whose `aria-label` is removed silently
  becomes unnamed; the gate now catches that.

## Limitations

- Static only: no rendered bounding boxes, no real screen-reader pass,
  no keyboard walkthrough of the live app. Rendered colours beyond the
  token pairs (e.g. bespoke overrides like C1) need a browser run.
- The auditor cannot see names supplied at runtime (dynamic `aria-label`
  expressions are treated as named; a variable that resolves to an
  empty string would be missed).
- `title=` is treated as "not a name" — correct per ARIA, though some
  browsers expose it as a last-resort name.

## What this slice does not do

Fixing the findings is follow-on work (one fix per family, in the
shared layer where the defect lives — per Ceos's "no partial fix"
rule). This slice measures, records, and gates the delta. The
highest-value follow-ons, in order: the FieldShell `id` pass-through
(the dominant root cause across the 73 unnamed form controls), the
card-header keyboard pattern (14 toggles), the optionsFlows focus file
(4 sites, one file), the chat live region (L1).
