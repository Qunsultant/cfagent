### Changed

- TekHub per-hub Docker image (#7879): compose `tekhub` builds parameterized `Dockerfile.hub` bundling only the hub entry (5,013 KiB) instead of the whole platform tree; contents pinned, budgets in `config/hub-image.json`.
