/**
 * src/supra/supratap/ports/buildDataProviderPorts.ts — #2303 (#1976 step 1):
 * the one production build for the data-provider platform
 * ports. Every host (orchestrator routes, screener agent,
 * options service, shard hosts) builds its ports through here
 * so the wiring cannot drift: adapters come from the
 * composition roots (AGENT_DB → D1 adapters; unbound →
 * fail closed, no legacy DO-store path), and the
 * platform tables are schema-ensured exactly once per build —
 * hosts memoize the returned promise per instance.
 *
 * #CDO-mha7
 */

import { BusinessError } from "../../../outcomes/outcomeAspects";
import {
  createProviderCaptureAdapter,
  ensureProviderCaptureTables,
} from "./createProviderCapturePorts";
import {
  createProviderConfigAdapter,
  ensureProviderConfigTables,
} from "./createProviderConfigPorts";
import type { D1ProviderCaptureAdapter } from "./d1ProviderCaptureAdapter";
import type { D1ProviderConfigAdapter } from "./d1ProviderConfigAdapter";

export interface DataProviderPorts {
  config: D1ProviderConfigAdapter;
  captures: D1ProviderCaptureAdapter;
}

export async function buildDataProviderPorts(env: {
  AGENT_DB?: unknown;
}): Promise<DataProviderPorts> {
  const config = createProviderConfigAdapter(env);
  const captures = createProviderCaptureAdapter(env);
  if (!config || !captures) {
    throw new BusinessError(
      "PROVIDER_PORTS_D1_UNBOUND: AGENT_DB is not bound, so provider config/capture cannot run (fail closed, #7530)",
    );
  }
  await ensureProviderConfigTables(config);
  await ensureProviderCaptureTables(captures);
  return { config, captures };
}
