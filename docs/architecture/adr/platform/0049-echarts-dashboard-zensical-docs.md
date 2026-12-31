# ADR-0049: ECharts dashboard, lightweight trading exception, and Zensical docs

- **Status:** Accepted
- **Date:** 2026-12-30
- **Domain:** platform
- **Issue:** #1872
- **Related:** `docs/operations/cobit-balanced-scorecard.md`, `docs/architecture/foundations/technology/technology.md`

## Context

The COBIT balanced-scorecard dashboard needs rich, executive-grade visualisation (verdict first, goals-distance, gap inventory, per-capability views, delivery and backlog flow, framework mapping, trend, and provenance) without becoming a trading terminal or a second product surface. At the same time the documentation site needs a maintained static-docs toolchain, run reproducibly in Docker, with a clear link from docs to the dashboard. The dashboard completion spec records MkDocs end-of-life risk and selects Zensical 0.1.8.

Technology choices for this slice must be recorded once, in the consolidated technology register (`technology.md`), with version, licence, source, where-used, and ADR for each row, using the status vocabulary adopted / pending / futuristic / rejected / deprecated.

## Options considered

1. **Apache ECharts for dashboard visualisation** - mature charting library, Apache-2.0, strong support for the chart types the scorecard needs.
2. **Heavyweight trading/dashboard framework** - rejected for this surface: disproportionate weight, licensing and operational burden, and it would blur the boundary between governance reporting and trading.
3. **Hand-rolled charts** - rejected: reinvents accessibility, interaction, and rendering behaviour the scorecard depends on.
4. **Zensical 0.1.8 in Docker for docs** - selected by the dashboard completion spec; reproducible containerised build; docs link out to the dashboard.
5. **MkDocs for docs** - rejected: end-of-life risk recorded in the spec; do not build a new docs home on an end-of-life toolchain.

## Decision

1. **Adopt Apache ECharts** as the visualisation library for the COBIT balanced-scorecard dashboard. Its version must be pinned in the dashboard manifest on first release; until that pin exists the register carries the pin as `pending` evidence, and no unpinned build is treated as production evidence.
2. **Lightweight trading exception:** the dashboard may present trading-adjacent measures (for example delivery, flow, and outcome measures) as governance reporting only. This is an exception to any rule that would require a full trading stack for such displays, and it is bounded: no order placement, no execution controls, no real-time trading terminal behaviour. If a future requirement needs those, it needs its own ADR and controls.
3. **Adopt Zensical 0.1.8**, run in Docker, for the documentation site. The docs site links to the dashboard; the dashboard specification itself lives in one home, `docs/operations/cobit-balanced-scorecard.md`, and is not restated in the docs site.
4. **Reject MkDocs** for this docs home (end-of-life risk).
5. Record all of the above in `docs/architecture/foundations/technology/technology.md`; `tech-stack.md` and `tech-standards.md` become archived pointers only.

## Consequences

- Dashboard work can proceed against a named library and a bounded exception, instead of re-litigating framework choice per chart.
- The exception must be policed in review: features that cross into execution/trading-terminal behaviour are out of scope for the dashboard.
- Zensical is a young version line (0.1.8): pin the Docker image, verify its licence before redistribution, and keep the docs source in portable Markdown so the toolchain can be replaced without rewriting content.
- ECharts and Zensical rows in the technology register must be updated when pins/licence verification land; `not recorded` is an explicit gap, not compliance.

## Conformance

- A pull request that adds dashboard charts uses ECharts (pinned) or updates this ADR and the register in the same pull request.
- A pull request that changes the docs toolchain updates this ADR (or supersedes it) and the register rows for Zensical/MkDocs.
- Scorecard measures shown on the dashboard follow the measures registry and provenance rules in `docs/operations/cobit-balanced-scorecard.md`: merged is not live, and unknown is shown as not recorded.

## Status history

| Date | Status | Note |
| --- | --- | --- |
| 2026-12-30 | Accepted | Recorded with the dashboard/technology consolidation for issue #1872. |
