/**
 * SupraTik job catalogue entry — `@supra/tik/config/catalogue`.
 *
 * Separate from `@supra/tik/config` on purpose: the catalogue reader
 * imports the trading index (broker registry, client-safe), whose
 * graph reaches low-level schedule services. Aggregating it into
 * the pure config barrel would pull that graph into every guard/
 * mode consumer and create module cycles (schedule.ts,
 * consolidatedScheduling). Catalogue consumers — the client
 * create-form picker, system-job maps, planner, kind classifier —
 * import this entry; guard/mode/goal/system consumers import
 * `@supra/tik/config`.
 */
export * from "./jobCatalogue";
