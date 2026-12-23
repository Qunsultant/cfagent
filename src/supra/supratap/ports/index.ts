/**
 * SupraTap ports — structural boundary completed by issue #7631.
 * Existing SupraTap code converges here; nothing moves in this slice.
 * Outside code imports SupraTap only through the @supra/tap barrel.
 */
export const SUPRATAP_PORTS = [] as const;
export * from "./indexListStrategy";
