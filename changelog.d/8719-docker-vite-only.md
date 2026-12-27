### Fixed

- Docker build runs vite only on committed generated artifacts; gen:check remains CI gate on full tree, gen:all dev/CI regeneration only. Partial Docker context (archive/ excluded) no longer derives zero census counts or masks proof drift (#8719, merged #8950 defect).
 Reconformed onto latest main as the fix-only vehicle for #8945.
