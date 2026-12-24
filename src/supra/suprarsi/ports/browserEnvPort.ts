/** SupraRSI Browser tool env port (#8388) — doors depend on this
 * port only; binding reads live in adapters/browserEnvAdapter.ts. */
import type { Env } from "../../../types";
export interface SupraRsiBrowserEnvPort {
  browserAgent(env: Env): Env["BROWSER_AGENT"];
}
