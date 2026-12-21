### Fixed

- **Enroll race no longer fails the enrollment check (#7725):** when the rollup reads green but `enqueuePullRequest` rejects with UNPROCESSABLE ("Required status check … is in progress"), the enroll step now classifies the rejection as pending — notice, exit green, next gate completion retries — instead of failing red. Genuine failures still fail red (#5930 unchanged). Pinned by 7725-P01; cicd.md contract updated.

- **Census/ratchet test budgets catalogued (#7725 re-conform):** six full-tree scan tests (commercial URL catalog, console migration ratchet, screener execution-context definition, orchestrator route parity, universal context census, one-way capability descriptors) now carry 120s budgets from `config/timeouts.ts` — full-shard coverage contention inflated their intrinsic cost ~5x past the 25s default on main (measured 2026-12-21). No assertions changed.

### Removed

- **`.github/CODEOWNERS` retired (#7725):** renamed to `archive/.github/CODEOWNERS` per owner decision 2026-12-13. Every lane authors through the single OpenAIMP account, so code-owner review would be self-review and cannot gate merges; the Policy Gate is the enforcement and cicd.md's ownership table is the record. Lane-mapped CODEOWNERS returns only under #4078 if per-lane identities ever exist.

### Added

- **Investment Research and Strategy Selection Framework** at `docs/architecture/business/investment-research-and-strategy-selection.md` (document-first target-state specification for the catalog, #6593/#6606) with a new business-folder index, and the **InvHub hub document** at `docs/supra/hubs/invhub.md`, indexed from suprahub.md §1. #cio-aimp
