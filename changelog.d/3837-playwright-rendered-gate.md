### Added

- **Playwright rendered-page conformance gate (#3837, automation half):** the §8 checklist is now enforced on the rendered page, not only on declared styles. `e2e/rendered-conformance.spec.ts` mounts every template-state route in real Chromium and measures it: the one-inset doctrine in pixels (H1 and card border at `--content-inset`, card text one card pad inside the border), no horizontal overflow, exactly one visible h1, plus a screenshot baseline per route. jsdom has no layout engine — S1 (#7520) shipped a 0px card-text gap past a green jsdom suite — so this gate is the one that can see it. Canonical route URLs live in one shared table (`tests/template_canonical_urls.ts`) used by both the jsdom composed gate and this gate. CI runs it as the `playwright-gate` job (workflow change applied through the GitHub web UI; the GitHub App cannot write `.github/workflows/*`). #cpo-dhmp

- **SupraWay definitions SW-55–SW-58 landed (Ceos's direction 2026-12-10):** the data-layer way (SW-55), the resolution way (SW-56), the identity way (SW-57), and the client-to-server communication way (SW-58) are now defined in `docs/supra/supraway.md` §2 and catalogued in `docs/supra/suprahub.md` §11 (58 named patterns). #cpo-dhmp

### Fixed

- **`listSchedules` no longer hands a non-array to the panel (#3837):** the vite SPA fallback answers `/api/schedules` with index.html (200), so the JSON parse failed to `{}` and the old `data.schedules || data || []` returned that `{}` as the "list" — SchedulesPanel crashed on `schedules.filter` instead of showing its error state. A payload that is not an array (and carries no schedules array) now throws, so the caller renders its error state. #cpo-dhmp
