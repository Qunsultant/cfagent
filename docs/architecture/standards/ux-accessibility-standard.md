---
type: standards
hub: platform
owner: CPO lane
status: active
version: 1.0.0
standards: [WCAG-2.2-AA, ISO-9241]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# User Experience and Accessibility Standard

**Owner capability:** SupraExp (experience platform and design system), each capability (its surfaces).

## Purpose

Every surface is usable, accessible, and consistent: one design system, generated from schema where possible, verified with real journeys.

## Standards adopted

| Standard | Role here |
|---|---|
| WCAG 2.2 AA | Perceivable, operable, understandable, robust; contrast, keyboard, focus, naming |
| ISO 9241 | Usability and human-centred design |
| Atomic design | Composable components from tokens to pages |

## Normative requirements

1. Design tokens have one source of truth and are generated into code structures; hand-copied token values are non-conformant.
2. Text and interactive elements meet AA contrast (4.5:1 normal, 3:1 large); all interactive components are keyboard navigable with visible focus, correct roles and names, and screen-reader announcements.
3. Pages render inside the standard page shell under the route-table navigation standard; deep links are catalogued and generated, not hand-maintained.
4. Forms and tables for operations are generated from the operation schema where the generator supports it; hand-built duplicates of generated surfaces are retired with proof.
5. Layouts adapt without horizontal scroll or content truncation across supported viewports; errors state what happened, what to do, and preserve entered data.
6. Accessibility is tested per surface: automated checks plus keyboard journey, classified under the quality assurance standard.

## Enforcement

- Generated token and deep-link catalogues with drift checks.
- Accessibility checks in presubmit for touched surfaces.
- Design-system component census; one-off components named with successor.

## Evidence

- Surface inventory with accessibility result per surface.
- Journey evidence on the tracking issue for new surfaces.
- Token generation drift-pin result.

## Conformance and named gaps

Generated-surface coverage is partial; hand seams are replaced capability by capability under the generator program. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
