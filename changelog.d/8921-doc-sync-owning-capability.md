### Changed

- Doc-sync gate (Policy Gate check (o)) now requires one declared owning capability with distinct owning-doc content or a named per-doc no-change reason; touched/consumed capabilities create no doc obligation, and an identical added paragraph stamped into more than two docs is rejected (one home + pointers). Full-verification gen-check runs `npm run gen:check` instead of the archived `scripts/ci/gen-check.mjs` (Qunsultant/cfagent#8921).
