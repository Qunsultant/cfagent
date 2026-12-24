### Fixed

- Managed D1 volumes whose migration markers outlived their tables now reconcile the baseline schema (missing tables/columns, e.g. user-profile tables) on every predeploy plan instead of reporting up-to-date forever (#8377).
- The shared 401 refusal body now carries the coded `message` field alongside `error`, so coded-error clients render the real sign-in message instead of a generic fallback (#8377).
