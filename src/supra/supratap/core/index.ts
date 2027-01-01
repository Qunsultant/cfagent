/**
 * SupraTap core — structural boundary completed by issue #7631.
 * Existing SupraTap code converges here; nothing moves in this slice.
 * Outside code imports SupraTap only through the @supra/tap barrel.
 */
export const SUPRATAP_CORE = [] as const;
export * from "./capabilityLeverage";
export * from "./indexListJob";
export * from "./indexListProducer";
export * from "./indexListStrategyFactory";
