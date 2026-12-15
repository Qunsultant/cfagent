/** SupraDoc ports (#7153): the capability consumes other capabilities only through named ports. */
import type { AssetRequest, AssetResult, ReportAssetMeta } from "../core/reportAssets";
export interface SupraDocReportAssetPort {
  generate(request: AssetRequest): Promise<AssetResult | null>;
  get(actingLogin: string, key: string): Promise<{ bytes: Uint8Array; fileName: string } | null>;
  list(actingLogin: string, limit?: number): Promise<ReportAssetMeta[]>;
}
/** Capability consumption map: Reg/Set/Who/Sec/Via/Rec via existing seams; Flo/Pub/Tik only where a real consumer exists. */
export const SUPRADOC_CAPABILITY_PORTS = ["SupraReg","SupraSet","SupraWho","SupraSec","SupraVia","SupraRec"] as const;
