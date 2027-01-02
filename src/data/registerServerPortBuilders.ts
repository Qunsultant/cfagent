import { buildDataProviderPorts } from "@supra/tap/data/adapters/buildDataProviderPorts";
import { registerDataProviderPortsBuilder   } from "@supra/tap/data/ports/dataProviderPortsProvider";
import { createTradePorts } from "./createTradePorts";
import { registerTradePortsBuilder } from "./tradePortsProvider";

/** Register server-only builders for consumers reachable from the client graph. */
export function registerServerPortBuilders(): void {
  registerDataProviderPortsBuilder(buildDataProviderPorts);
  registerTradePortsBuilder((env, orm) => Promise.resolve(createTradePorts(env, orm)));
}
