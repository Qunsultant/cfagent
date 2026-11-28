### Fixed
- Generic-chain runs now carry per-format download keys (#6087): the generate step persists rendered PDF/CSV bodies as R2 format assets under the report-serving key family, and the screener collation carries pdfKey/csvKey so run-detail downloads resolve. XLSX rendering for the generic chain is tracked separately in #6748.
