/**
 * SupraSec public surface (#7577) — the barrel, only importable entry.
 * Consumers import via the @supra/sec alias; no deep imports (SW-45).
 */
export {
  IdpProfileConfigSchema,
  IdpProfileConfigWriteSchema,
  type IdpProfileConfigShape,
  type IdpProfileConfigWrite,
} from "./config/idpSchemas";
export {
  GovernedHaltStateSchema,
  GovernedHaltWriteSchema,
  GovernedHaltRowSchema,
  type GovernedHaltState,
  type GovernedHaltWrite,
  type GovernedHaltRowShape,
} from "./config/governanceSchemas";
export {
  readIdpProfileConfigD1,
  writeIdpProfileConfigD1,
} from "./core/idpProfile/idpProfileConfig";
export {
  setGovernedHaltD1,
  getGovernedHaltD1,
  isGovernedHaltedD1,
  createSupraSecGovernanceDb,
  type SetGovernedHaltD1Input,
} from "./core/governance/governedHalt";
export {
  resolveSupraSec,
  type SupraSecServices,
  type EnvWithAgentDb,
} from "./service/securitySettingsService";
export { registerSupraSecMcpTools } from "./mcp/securitySettingsTools";
export {
  SUPRASEC_API_ENDPOINTS,
  SUPRASEC_MCP_TOOLS,
  SupraSecDoorCatalogueSchema,
  supraSecDoorCatalogue,
  SUPRASEC_REGISTRY_ENTRY,
  type SupraSecDoorCatalogue,
} from "./doorCatalogue";
export * from "./core/seedingDispatch";
