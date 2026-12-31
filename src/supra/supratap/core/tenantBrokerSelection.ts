/** Tenant broker selection read — leaf (fail-closed, no default). */
import { createCommercialAdapter } from "../../../data/createCommercialPorts";
import type { CommercialStore } from "../../../data/commercialPorts";
import { resolveIaaaTenant } from "@supra/sec";
import { BROKER_DEFINITIONS } from "../seeds/providers";

export type BrokerId = "alpaca" | "etrade" | "public" | "tastytrade";
const BROKER_IDS: readonly string[] = BROKER_DEFINITIONS.filter((d) => d.executionAdapter).map(
  (d) => d.id,
);
function isBrokerId(value: unknown): value is BrokerId {
  return typeof value === "string" && BROKER_IDS.includes(value);
}
import type { Env } from "../../../types";

export type TenantBrokerSelectionRead =
  | { status: "ok"; brokerId: BrokerId }
  | { status: "unconfigured"; error: string }
  | { status: "store_unavailable"; error: string };

export async function readTenantBrokerSelection(
  env: Partial<Env>,
  commercial?: Pick<CommercialStore, "getTenantBrokerSelection"> | null,
): Promise<TenantBrokerSelectionRead> {
  const store = commercial !== undefined ? commercial : createCommercialAdapter(env);
  if (!store) {
    return {
      status: "store_unavailable",
      error: "broker selection could not be read: tenant store is not bound",
    };
  }
  let storedBrokerId: string | null;
  try {
    storedBrokerId = await store.getTenantBrokerSelection(resolveIaaaTenant(env));
  } catch {
    return {
      status: "store_unavailable",
      error: "broker selection could not be read: tenant store failed",
    };
  }
  if (storedBrokerId === null || !isBrokerId(storedBrokerId)) {
    return {
      status: "unconfigured",
      error:
        storedBrokerId === null
          ? "no broker selection: the tenant has not configured a broker"
          : `no broker selection: stored broker "${storedBrokerId}" is not a registered broker`,
    };
  }
  return { status: "ok", brokerId: storedBrokerId };
}
