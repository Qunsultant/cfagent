/**
 * #7953 — job catalogue seed surface. The one externalized job
 * catalogue reader is SupraTik-owned (scheduling capability,
 * `src/supra/supratik/config/jobCatalogue.ts` over its
 * job-catalogue.json); SupraFlo seeds re-export it so job
 * definitions and the catalogue share one seed home surface —
 * never a second list or reader.
 */
export * from "@supra/tik/config/catalogue";
