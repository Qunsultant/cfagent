// @deprecated superseded-by: src/supra/suprakit/generators/operations/generate-operations.mjs (superseded delta from #8005 preserved path-mirrored zero-live, #7793)
/**
 * #7793 — SupraDoc operation declarations for SupraReg, derived
 * in-home from the one SUPRADOC_OPERATIONS definition (doors/schema.ts).
 * The generated aggregator imports this export; no hand adapter in
 * SupraReg. Method/path/scope/description live on the definition;
 * the fallback map only covers a definition shape that drops them
 * (sequenced after the SupraDoc singularity slice, #7800), so the
 * declaration home survives that rebase without a second list edit
 * in SupraReg.
 */
import {
  defineOperation,
  type OperationDeclaration,
  type OperationMethod,
  type OperationScope,
} from "../../suprareg/catalogue/operations";
import { SUPRADOC_OPERATIONS } from "./schema";

interface DoorMeta {
  method: OperationMethod;
  path: string;
  scope: OperationScope;
  description: string;
}

const FALLBACK_META: Record<string, DoorMeta> = {
  generate_report_asset: {
    method: "post",
    path: "/api/v2/supradoc/generate",
    scope: "write",
    description:
      "Generate report asset from canonical payload (formats selectable; optional schedule/publish/payment)",
  },
  get_report_asset: {
    method: "get",
    path: "/api/v2/supradoc/assets/{key}",
    scope: "read",
    description: "Get one report asset by key",
  },
  list_report_assets: {
    method: "get",
    path: "/api/v2/supradoc/assets",
    scope: "read",
    description: "List acting user report assets",
  },
};

export const SUPRADOC_OPERATION_DECLARATIONS: readonly OperationDeclaration[] =
  Object.entries(SUPRADOC_OPERATIONS).map(([operation, op]) => {
    const declared = op as Partial<DoorMeta> & {
      input?: unknown;
      output?: unknown;
    };
    const meta = { ...FALLBACK_META[operation], ...declared };
    return defineOperation({
      capability: "supradoc",
      slug: "doc",
      operation,
      apiName: operation,
      mcpName: operation,
      scope: meta.scope,
      method: meta.method,
      path: meta.path,
      description: meta.description,
      inputSchema: declared.input as never,
      outputSchema: declared.output as never,
      source: "supradoc/doors/schema.ts:SUPRADOC_OPERATIONS",
    });
  });
