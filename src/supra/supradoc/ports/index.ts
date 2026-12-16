/** SupraDoc ports: substrate + shared capabilities consumed only through named ports. */
import type { AssetRequest, AssetResult, ReportAssetMeta } from "../core/reportAssets";
export interface SupraDocReportAssetPort {
  generate(request: AssetRequest): Promise<AssetResult | null>;
  get(actingLogin: string, key: string): Promise<{ bytes: Uint8Array; fileName: string } | null>;
  list(actingLogin: string, limit?: number): Promise<ReportAssetMeta[]>;
}
/** Substrate (5): foundation every capability stands on. */
export const SUPRADOC_SUBSTRATE_PORTS = ["SupraSec","SupraReg","SupraSet","SupraRec","SupraWho"] as const;
/** Shared services (7): platform capabilities with their own domains. */
export const SUPRADOC_SHARED_PORTS = ["SupraQue","SupraTik","SupraVia","SupraPub","SupraSrv","SupraPay","SupraFlo"] as const;
export const SUPRADOC_CAPABILITY_PORTS = [...SUPRADOC_SUBSTRATE_PORTS, ...SUPRADOC_SHARED_PORTS] as const;
/** Extraction map: what left SupraDoc for its owning capability home. */
export const SUPRADOC_EXTRACTION_MAP = {
  vocabulariesAndRegistry: "SupraReg", configDefaults: "SupraSet", serve: "SupraSrv",
  gate: "SupraVia", identity: "SupraWho", authorization: "SupraSec", records: "SupraRec",
  scheduling: "SupraTik", queue: "SupraQue", publish: "SupraPub", payment: "SupraPay",
  executionLater: "SupraFlo",
} as const;
export const SUPRADOC_PORTS = [] as const;
