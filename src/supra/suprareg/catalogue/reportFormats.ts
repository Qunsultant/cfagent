/** Issue #7743 — catalogue: reportFormat picker. */
import { picker, type PickerEntry } from "./types";

export const REPORT_FORMATS: readonly PickerEntry[] = [
  picker("reportFormat", "pdf", "PDF", "Report format pdf.", "report", 1),
  picker("reportFormat", "xlsx", "XLSX", "Report format xlsx.", "report", 2),
  picker("reportFormat", "csv", "CSV", "Report format csv.", "report", 3),
];
