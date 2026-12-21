/**
 * SupraRec doors (#7793): the one-schema operations registry.
 * Outside code imports SupraRec only through the @supra/rec barrel.
 */
export * from "./operations";
export const SUPRAREC_DOORS = ["operations"] as const;
