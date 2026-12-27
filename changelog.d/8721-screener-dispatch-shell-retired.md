### Changed

- **Screener A2A dispatch shell retired (#8721 first slice):** `src/agents/screenerA2aDispatch.ts` was a 2-line re-export of the SupraRes doors; production already imports `src/supra/suprares/doors/screenerA2aDoors.ts` directly, remaining test imports repointed, shell archived path-mirrored as `.deprecated.ts` with superseded-by marker. `src/agents/**` dispatch-matching files 22 -> 21; hand dispatch entries for this family 1 -> 0. No behavior change: same exports, same operations (`SCREENER_A2A_OPERATIONS` unchanged).
