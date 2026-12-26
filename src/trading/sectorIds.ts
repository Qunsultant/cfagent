/**
 * DEPRECATED — superseded by src/supra/suprareg/catalogue/sectors.ts (issue #8016, 2026-12-20).
 *
 * This module held a redundant duplicate of the sector vocabulary.
 * The one definition now lives in the SupraReg catalogue; consumers
 * import SECTOR_IDS / SECTOR_GICS_NAME / SectorId from there. Zero
 * callers remain (verified both ways in the #8016 PR); the former
 * content is archived at archive/src/trading/sectorIds.deprecated.ts.
 * This stub remains only because the snapshot push cannot delete
 * files; it defines nothing and must not gain imports.
 */
export {};
