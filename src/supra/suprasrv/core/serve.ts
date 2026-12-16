/** SupraSrv serve seed: extraction-as-move from SupraDoc adapters/serve. Authorization decision stays with owning capability via port; mechanism here. */
export { verifySupraDocServe as verifySupraSrvServe, type SupraDocServeDeps as SupraSrvServeDeps, type SupraDocServeVerdict as SupraSrvServeVerdict } from "../../supradoc/adapters/serve";
export const SUPRASRV_SERVE_STAGES = ["register","authorize","fetch","audit"] as const;
