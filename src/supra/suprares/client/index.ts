/**
 * SupraRes client barrel — pure seed definitions only, safe for the
 * client bundle. Consumers import through `@supra/res/client`, never
 * the server barrel (`@supra/res` re-exports doors/adapters/D1 modules
 * that drag server-only code into the browser graph and blank the
 * signed-in page at import time; #8328 invariant, regressed by the
 * catalogue projections in #8763).
 */
export { listFileDefinitions } from "../seeds/definitions";
export {
  RESEARCH_SERVICE_DEFINITIONS,
  SERVICE_DEFAULT_DEFINITIONS,
  type ResearchServiceDefinition,
  type ServiceBrokerDefault,
  type ServiceDefaults,
} from "../seeds/researchServices";
