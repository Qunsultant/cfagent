### Changed

- **Stock and options criteria panels are generated from the one filter definition (#8015):** all 29 stock and 29 options filter fields are now editable in the client (before: stock 7/29 with the rest carried invisibly, options 22/29 with the rest dropped on preset load). Rows, panel state, and preset load/save conversion generate from `src/supra/suprares/components/screenerFilterFields.ts` through the one `ScreenerCriteriaPanel`; parity with the server filter vocabulary is pin-enforced (`tests/screener_filter_parity_8015.test.ts`).

Re-conformed onto latest main as successor to #8156 (r4; conflicts resolved keep-both).
