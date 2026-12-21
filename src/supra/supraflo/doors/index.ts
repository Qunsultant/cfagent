/**
 * SupraFlo doors (#7654 §4 layout): ingress adapters validate
 * and route into core. The step registrations are the engine
 * doors; the operation registry (#7793) is the generated
 * api_flo_/mcp_flo_ door surface, registered directly from
 * this home. Server-only entry (@supra/flo/doors, the
 * @supra/pub/doors pattern): the handlers dispatch over the
 * mesh-door graph, which must not enter the client-safe
 * @supra/flo barrel.
 */
export { registerSeedingStep } from "../core/seeding/seedingStep";
export * from "./operations";
export const SUPRAFLO_DOORS = [] as const;
