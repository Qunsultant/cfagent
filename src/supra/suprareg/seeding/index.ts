/**
 * SupraReg seeding barrel (#7558).
 *
 * The bundled file-definition loader, importable without the
 * server barrel's API/store graph — synchronous in-process
 * consumers (strategy runtime, pattern signals, taxonomy) read
 * definitions through here so no import cycle forms through the
 * v2 routes. Seed jobs land here in slice 11 (#7551).
 */
export * from "./fileDefinitions";
