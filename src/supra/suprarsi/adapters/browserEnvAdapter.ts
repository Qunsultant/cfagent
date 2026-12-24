/** SupraRSI Browser tool env adapter (#8388). */
import type { SupraRsiBrowserEnvPort } from "../ports/browserEnvPort";
export const supraRsiBrowserEnv: SupraRsiBrowserEnvPort = {
  browserAgent: ({ BROWSER_AGENT }) => BROWSER_AGENT,
};
