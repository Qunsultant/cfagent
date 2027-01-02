/**
 * Browser-safe public surface of SupraTap (#8518 client bundle
 * boundary): pure universe definition constants only, so
 * SupraExp/client code never value-imports the server capability
 * (seeds/feed) graph into the browser bundle.
 */
export { UNIVERSE_DEFINITIONS, type UniverseDefinition } from "./seeds/universes";
/** Provider contract vocabulary (SupraReg identity, browser-safe data only). */
export * from "./core/providers/providerContract";
