/**
 * SupraTik job catalogue — light catalogue entry
 * (`@supra/tik/catalogue`, #7585 slice 1).
 *
 * Split from `@supra/tik/config` on purpose: the catalogue reader
 * imports the broker registry (`src/trading`), whose graph reaches
 * schedule services that read pure config at top level. Keeping the
 * catalogue in its own entry means pure-config consumers (schedule
 * modes, gates, heartbeat) never pull the trading graph, and no
 * evaluation-order cycle can form. Catalogue consumers (client
 * pickers, planner, kind classifier) already lived in that graph.
 * The catalogue JSON is capability config data, not the SupraReg
 * platform catalogue (#8116 generated-catalogue input).
 */
export * from "./jobCatalogue";
