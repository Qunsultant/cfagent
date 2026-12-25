/**
 * SupraVia core — structural boundary completed by issue #7631.
 * Door identity + coded refusals converged here in #8128 slice 6c-1.
 * Outside code imports SupraVia only through the @supra/via barrel.
 */
export const SUPRAVIA_CORE = [] as const;
export { MeshDoorError, requireActingLogin, type MeshDoorErrorCode } from "./doorIdentity";
