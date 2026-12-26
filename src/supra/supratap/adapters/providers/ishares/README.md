# SupraTap adapters/providers/ishares/

Layout: docs/supra/suprahub.md §4 standard capability layout
(decided 2026-12-04), consumed per SW-45 (docs/supra/supraway.md):
one barrel per capability (`src/supra/supratap/index.ts`, alias
`@supra/tap`), one alias map, one registry (SupraReg). This folder
is structure + verified mapping landed in #7523; code moves are
#7553 (SupraTap separation programme), never a drive-by.

## Purpose
iShares holdings CSV source (IWM/IWB/IWV product ids today) for Russell membership.

## Verified current files moving in (paths read post-#7496, main 192d2ae85)
- `iShares half of src/services/indexListJob.ts`

## #7553 slice
Provider slice (ishares) of #7553, after contract + transports.

## Must NOT live here
Neutral types named for this provider outside this folder, orders, credentials at rest (SupraSec), schedules.

## Provider boundary (#8055, owner 2026-12-20)
Provider = supplies data, **read-only**: holdings CSV for Russell membership. SupraTap owns ingestion: this adapter fetches and normalizes; stored copy is the read path.
Seed/catalogue: index-list source, no provider seed row (SupraReg owns identity/precedence; seeds in `src/supra/supratap/seeds/providers.ts`).
Current code outside until move-in: iShares half of `src/services/indexListJob.ts`. Owning slice: #8032 / PR #8040.
Never here: orders, positions, balances, account credentials at rest (SupraSec, references only), schedules, execution. Broker half of iShares, if any, lives under `adapters/brokers/ishares/` — same company twice, never one file both.
