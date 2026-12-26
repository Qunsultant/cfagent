### Root folders and files reorganized into their homes (#8698)

Root folders move where they belong: `.backstage/`, `infra/`,
`policy/`, `rules/` and movable tool configs under `config/`;
`generated/` and the knip report under `src/generated/`;
evaluation datasets under `src/data/evaluations/` and injection
fixtures under `tests/evaluations/`; `specs/` under `docs/specs/`.
Policy Gate check (t) now enforces the externalized
`config/root-layout.json` allowlist from the trusted base — no new
root files or top-level folders, residual root entries named with
owner/blocker and moving on touch. #COO-spr9
