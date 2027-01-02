/**
 * Narrow provider-catalogue entry (@supra/reg/catalogue, #7665 slice A).
 *
 * Provider identity is SupraReg catalogue data. Consumers that only
 * need the pure picker/vocabulary data (SupraTap provider contract,
 * feed jobs, provider-config adapters, SupraFlo vocabulary) import
 * through this entry, never the server barrel (@supra/reg re-exports
 * seeding/D1/route modules; pulling it into the SupraTap contract
 * dragged the server graph into the client bundle and cycled the
 * barrel graph). This entry re-exports only the pure catalogue
 * modules plus the capability-route bindings.
 */
export * from "./vocabulary";
export { BROKERS } from "./brokers";
export { DATASETS, type DatasetId } from "./capabilities";
export { PROVIDERS } from "./providers";
export { SECTOR_IDS } from "./sectors";
export { DEFAULT_CAPABILITY_ROUTES } from "../core/capabilityRoutes";
