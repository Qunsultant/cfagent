### Fixed

- **Stock Screener v2 Run screen submits again (Qunsultant/cfagent#8103):** the generated run form now presents the delivery selection (pushToSlack, generatePdf) picked from the operation schema, generated section views project form data to declared schema properties so AJV can never refuse submit as "additional properties", and page form data plus wire body come from the one typed payload builder, pinned against the strict door schema and a dispatch-recorded run.
  CI pin: tests/stock_screener_v2_run_form_8103.test.ts.
