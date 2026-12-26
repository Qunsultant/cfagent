### Changed

- **Root scripts reorganized into subfolders, no files in root (#8667):** 28 root scripts moved to `scripts/generate/`, `scripts/qa/`, `scripts/ci/`, `scripts/docker/`, `scripts/data/`, `scripts/scaffold/` with every reference updated; Policy Gate check (t) rejects new root script/test files and root-script modification without a same-PR move. Six workflow-called root scripts remain as named blocker pending the workflow GUI edit packet (CTO #8516); flat tests retire per check (r) / #7772. #COO-spr9
