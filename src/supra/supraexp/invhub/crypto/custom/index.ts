/**
 * InvHub crypto custom sections (#7838): chart/digest/KPI typed
 * placeholders only — everything else on this surface is generated.
 */
import type { CustomSectionDescriptor } from "../../surface";

export const CRYPTO_CUSTOM_SECTIONS: ReadonlyArray<CustomSectionDescriptor> = [
  { id: "invhub.crypto.chart", area: "crypto", title: "Crypto chart", kind: "custom", customKind: "chart" },
  { id: "invhub.crypto.digest", area: "crypto", title: "Crypto digest", kind: "custom", customKind: "digest" },
  { id: "invhub.crypto.kpi", area: "crypto", title: "Crypto KPI", kind: "custom", customKind: "kpi" },
];
