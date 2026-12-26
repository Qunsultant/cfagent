/**
 * #7952 — the ONE channel-broker resolution: override ?? tenant
 * selection ?? the ONE platform default (#3937/#5147). The legacy
 * per-channel fallback config (`config/channelBrokers.ts` +
 * `config/channel-brokers.json`, shipped "platform" since #5147) is
 * retired to archive/ — a second default home is the defect #5147
 * removed, so no escape hatch reintroduces it. An unknown supplied
 * id passes through so the registry refuses it loudly, while the
 * presentation uses the name-free fallback.
 */
import { brokerPresentation, type BrokerPresentation } from "./brokerPresentation";
import type { BrokerId } from "./brokerCatalog";

export type ChannelBrokerSource = "override" | "selection" | "no-selection";

export interface ChannelBroker {
  readonly executing: BrokerId;
  readonly presentation: BrokerPresentation;
  readonly source: ChannelBrokerSource;
}

/**
 * The tenant's stored selection (or its env override), or null when the
 * tenant selected nothing. The import is dynamic on purpose:
 * `services/tenantProviders` imports the trading barrel for
 * `DATA_PROVIDER_IDS`, so a static edge from this barrel-exported module
 * would make the barrel depend on a module that depends on the barrel — the
 * cycle crashes module initialisation with a TDZ error.
 */
async function selectedBroker(env: unknown): Promise<BrokerId | null> {
  const { resolveTenantBrokerSelection } = await import("../services/tenantProviders");
  return resolveTenantBrokerSelection(env).catch(() => null);
}

/**
 * The ONE platform default (#3937): `resolveTenantBroker` applies
 * `DEFAULT_TENANT_PROVIDERS.brokerId` and validates it, so a deployment
 * changes the default in that one place — never here. Reused rather than
 * re-derived for exactly that reason.
 */
async function platformDefaultBroker(env: unknown): Promise<BrokerId> {
  const { resolveTenantBroker } = await import("../services/tenantProviders");
  return resolveTenantBroker(env);
}

function build(broker: unknown, source: ChannelBrokerSource): ChannelBroker {
  return {
    // An unknown supplied id is passed through: `brokerPresentation` reports
    // it as unknown, and the registry refuses it before any order is placed.
    executing: broker as BrokerId,
    presentation: brokerPresentation(broker),
    source,
  };
}

/**
 * Resolve a channel surface's broker once per turn/event.
 *
 * `override` is the per-turn value a caller may pass (the voice hub's
 * `copilotBrokerId`); the tenant selection is read only when it is absent,
 * exactly as #4999 ordered the two.
 */
export async function resolveChannelBroker(
  env: unknown,
  override?: unknown,
): Promise<ChannelBroker> {
  if (override !== undefined && override !== null) return build(override, "override");

  const selected = await selectedBroker(env);
  if (selected) return build(selected, "selection");

  return build(await platformDefaultBroker(env), "no-selection");
}
