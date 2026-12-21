/**
 * Issue #8033 — delegate only. The one report-format status
 * vocabulary moved to src/supra/suprares/core/reportFormatStatus.ts;
 * this file re-exports it so existing importers (incl. client)
 * are unchanged. No logic lives here.
 */
export * from "../supra/suprares/core/reportFormatStatus";
