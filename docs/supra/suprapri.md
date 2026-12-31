# SupraPri

**Hub:** GRCHub · **Owner:** CLO · **Kind:** business capability · **Home:** `src/supra/suprapri/`

Privacy rights and obligations: consent, DSAR, export, erasure, retention, opt-out/GPC. COBIT MEA03 external compliance. SupraSec enforces access/security; SupraPri owns the subject-rights workflow and privacy record.

## Residency

Moved into this home from src/privacy (2 files) (capability residency census,
`docs/architecture/survey/platform/capability-residency-census.md`).
Originals archived path-mirrored `.deprecated.ts` with superseded-by
markers, zero callers. Meaningful module names only; no numbered files.

## Definition and generation

The SupraPri definition (`core/definition.ts`) declares identity
(GRCHub/CLO), privacy data (requests, consent records), the
privacy-settings and DSAR surfaces, and invariants that erasure
and export touch only the requesting subject. Operations generate
through the SupraVia gateway; no hand-built doors.
