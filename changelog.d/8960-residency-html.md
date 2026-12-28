### Fixed

- **Policy Gate check (w) residency census no longer counts static HTML (#8960):** the census derives live `src/**` code outside capability homes; `src/client/index.html` + `src/client/public/**` strategy pages are framework/entry surface, not capability code, and counting them blocked the owner-directed root move (client family 465->540 on assets alone). `.html` files are excluded in `_residency_census`, with a planted guard fixture proving html-only growth passes while code growth still fails. #COO-spr9
