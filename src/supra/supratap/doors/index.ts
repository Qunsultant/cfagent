/**
 * SupraTap doors — structural boundary completed by issue #7631.
 * Existing SupraTap code converges here; nothing moves in this slice.
 * Outside code imports SupraTap only through the @supra/tap barrel.
 */
export const SUPRATAP_DOORS = [] as const;
export * from "./indexListDoors";
