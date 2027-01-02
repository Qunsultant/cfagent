/**
 * SupraPri public surface — the ONE capability barrel
 * (docs/supra/suprahub.md: one barrel per capability).
 * Owner: GRCHub (CLO).
 */
export { SUPRAPRI_IDENTITY } from "./core/identity";
export { SUPRAPRI_DEFINITION } from "./core/definition";
export {
  handlePrivacyErasureRoute,
  handlePrivacyExportRoute,
  handlePrivacyPreferencesRoute,
  handlePrivacyStatusRoute,
} from "./adapters/privacyRoutes";
export { buildExportPayload } from "./core/privacyDsar";
export type { ErasureLeg, PrivacyPreferences } from "./core/privacyDsar";
