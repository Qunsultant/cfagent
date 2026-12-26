/**
 * SupraRes core — the screener service home (#7838).
 * Outside code imports SupraRes only through the @supra/res barrel;
 * server consumers of the screener service import this core entry
 * or the service module directly (server-only, like screenerDoors).
 *
 * #8007 converged the remaining domain logic here: the strategy
 * vocabulary (strategyVocabulary, formerly taxonomy/), the doors'
 * pure selection decisions (screenerRunSelection), and the report
 * artifact plan (screenerArtifactPlan). Doors wire I/O over these.
 */
export * from "./screenerService";
export * from "./screenerCollation";
export * from "./optionsRunHistory";
export * from "./challengerPromotionD1";
export * from "./strategyVocabulary";
export * from "./screenerRunSelection";
export * from "./screenerArtifactPlan";
