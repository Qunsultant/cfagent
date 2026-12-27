// superseded-by: src/config/brokerRegistry.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * #7952 — runtime-configurable broker/asset/account registry
 * (#5097) PROJECTION: the default registry is derived from the one
 * broker definition list (`src/supra/supratap/seeds/providers.ts`,
 * execution + registry-only brokers); this module defines no broker.
 * Operators may still patch the registry at runtime (UX/API).
 */
import { ACCOUNT_TYPES } from "./accountBindings";
import {
  BROKER_DEFINITIONS,
  type BrokerCredentialKind,
  type BrokerOperation,
} from "../supra/supratap/seeds/providers";
import type { TradingMode } from "./modeSwitch";

export type TradingType = TradingMode;

export interface BrokerRegistryEntry {
  readonly id: string;
  readonly label: string;
  readonly icon: string;
  readonly enabled: boolean;
  readonly credentialKind: BrokerCredentialKind;
  readonly modes: readonly TradingType[];
  readonly assetTypes: readonly string[];
  readonly accountTypesByAsset: Readonly<Record<string, readonly string[]>>;
  readonly capabilities: Readonly<Partial<Record<BrokerOperation, boolean>>>;
  readonly builtIn?: boolean;
}

export interface BrokerAssetAccountRegistry {
  readonly brokers: readonly BrokerRegistryEntry[];
  readonly assetTypes: readonly string[];
  readonly accountTypes: readonly string[];
  readonly updatedAt: string;
  readonly updatedBy: string;
}

export interface BrokerAssetAccountRegistryPatch {
  readonly upsertBroker?: {
    readonly id: string;
    readonly label?: string;
    readonly icon?: string;
    readonly enabled?: boolean;
    readonly credentialKind?: BrokerCredentialKind;
    readonly modes?: readonly TradingType[];
    readonly assetTypes?: readonly string[];
    readonly accountTypesByAsset?: Readonly<Record<string, readonly string[]>>;
    readonly capabilities?: Readonly<Partial<Record<BrokerOperation, boolean>>>;
  };
  readonly removeBrokerId?: string;
  readonly addAssetType?: string;
  readonly removeAssetType?: string;
  readonly addAccountType?: string;
  readonly removeAccountType?: string;
}

export const DEFAULT_ASSET_TYPES = [
  "stock",
  "options",
  "forex",
  "futures",
  "crypto",
  "retirement",
] as const;

const DEFAULT_ACCOUNT_TYPES_BY_ASSET: Readonly<Record<string, readonly string[]>> = {
  stock: ["stock", "margin", "cash", "ira"],
  options: ["options", "margin", "cash", "ira"],
  forex: ["forex", "margin"],
  futures: ["futures", "margin"],
  crypto: ["crypto", "cash"],
  retirement: ["ira", "cash"],
};

function defaultAccountTypesMapForAssets(
  assets: readonly string[],
): Readonly<Record<string, readonly string[]>> {
  const out: Record<string, readonly string[]> = {};
  for (const a of assets) {
    out[a] = DEFAULT_ACCOUNT_TYPES_BY_ASSET[a] ?? [a, "margin", "cash"];
  }
  return out;
}

/**
 * Seeds the default registry from the one broker definition list:
 * execution brokers from their `execution` block, registered-only
 * brokers (no execution adapter) from their `registryOnly` block.
 */
export function buildDefaultBrokerRegistry(): BrokerAssetAccountRegistry {
  const brokers: BrokerRegistryEntry[] = BROKER_DEFINITIONS.flatMap((def) => {
    if (def.execution) {
      const e = def.execution;
      const assetTypes = e.assetClasses.map((c) => (c === "equity" ? "stock" : c));
      return [{
        id: def.id,
        label: def.displayName,
        icon: e.presentation.icon || "🏦",
        enabled: true,
        credentialKind: e.credentialKind,
        modes: e.paperMode ? ["paper", "live"] as TradingType[] : ["live"] as TradingType[],
        assetTypes,
        accountTypesByAsset: defaultAccountTypesMapForAssets(assetTypes),
        capabilities: { ...e.supports },
        builtIn: true,
      }];
    }
    if (def.registryOnly) {
      const r = def.registryOnly;
      return [{
        id: def.id,
        label: r.label,
        icon: r.icon,
        enabled: true,
        credentialKind: r.credentialKind,
        modes: r.modes,
        assetTypes: r.assetTypes,
        accountTypesByAsset: defaultAccountTypesMapForAssets(r.assetTypes),
        capabilities: { ...r.capabilities },
        builtIn: true,
      }];
    }
    return [];
  });
  return {
    brokers,
    assetTypes: [...DEFAULT_ASSET_TYPES],
    accountTypes: [...ACCOUNT_TYPES],
    updatedAt: "2026-11-20T00:00:00.000Z",
    updatedBy: "system",
  };
}

function normToken(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "") : "";
}

export function applyBrokerRegistryPatch(
  current: BrokerAssetAccountRegistry,
  patch: BrokerAssetAccountRegistryPatch,
  updatedBy = "user",
): { readonly ok: true; readonly registry: BrokerAssetAccountRegistry } | { readonly ok: false; readonly error: string } {
  let brokers = [...current.brokers];
  let assetTypes = [...current.assetTypes];
  let accountTypes = [...current.accountTypes];

  if (patch.addAssetType !== undefined) {
    const token = normToken(patch.addAssetType);
    if (!token) return { ok: false, error: "Asset type identifier cannot be empty." };
    if (!assetTypes.includes(token)) assetTypes.push(token);
    if (!accountTypes.includes(token)) accountTypes.push(token);
  }

  if (patch.removeAssetType !== undefined) {
    const token = normToken(patch.removeAssetType);
    assetTypes = assetTypes.filter((t) => t !== token);
  }

  if (patch.addAccountType !== undefined) {
    const token = normToken(patch.addAccountType);
    if (!token) return { ok: false, error: "Account type identifier cannot be empty." };
    if (!accountTypes.includes(token)) accountTypes.push(token);
  }

  if (patch.removeAccountType !== undefined) {
    const token = normToken(patch.removeAccountType);
    accountTypes = accountTypes.filter((t) => t !== token);
  }

  if (patch.removeBrokerId !== undefined) {
    const id = normToken(patch.removeBrokerId);
    brokers = brokers.filter((b) => b.id !== id);
  }

  if (patch.upsertBroker !== undefined) {
    const raw = patch.upsertBroker;
    const id = normToken(raw.id);
    if (!id) return { ok: false, error: "Broker id is required." };
    const existing = brokers.find((b) => b.id === id);
    const label = (typeof raw.label === "string" && raw.label.trim()) || existing?.label || id.toUpperCase();
    const icon = (typeof raw.icon === "string" && raw.icon.trim()) || existing?.icon || "🏦";
    const enabled = typeof raw.enabled === "boolean" ? raw.enabled : (existing?.enabled ?? true);
    const credentialKind: BrokerCredentialKind =
      raw.credentialKind ?? existing?.credentialKind ?? "api_key_pair";
    const modes: readonly TradingType[] =
      Array.isArray(raw.modes) && raw.modes.length > 0
        ? (raw.modes.filter((m): m is TradingType => m === "paper" || m === "live") as TradingType[])
        : (existing?.modes ?? ["paper", "live"]);
    if (modes.length === 0) {
      return { ok: false, error: "Broker must support at least one trading mode (paper or live)." };
    }
    const entryAssets: readonly string[] =
      Array.isArray(raw.assetTypes) && raw.assetTypes.length > 0
        ? raw.assetTypes.map(normToken).filter(Boolean)
        : (existing?.assetTypes ?? ["stock", "options"]);
    for (const a of entryAssets) {
      if (!assetTypes.includes(a)) assetTypes.push(a);
    }
    const accountTypesByAsset: Record<string, readonly string[]> = {
      ...(existing?.accountTypesByAsset ?? defaultAccountTypesMapForAssets(entryAssets)),
      ...(raw.accountTypesByAsset ?? {}),
    };
    for (const list of Object.values(accountTypesByAsset)) {
      for (const acctType of list) {
        const clean = normToken(acctType);
        if (clean && !accountTypes.includes(clean)) accountTypes.push(clean);
      }
    }
    const nextEntry: BrokerRegistryEntry = {
      id,
      label,
      icon,
      enabled,
      credentialKind,
      modes,
      assetTypes: entryAssets,
      accountTypesByAsset,
      capabilities: {
        ...(existing?.capabilities ?? {}),
        ...(raw.capabilities ?? {}),
      },
      builtIn: existing?.builtIn ?? false,
    };
    const idx = brokers.findIndex((b) => b.id === id);
    if (idx >= 0) {
      brokers[idx] = nextEntry;
    } else {
      brokers.push(nextEntry);
    }
  }

  return {
    ok: true,
    registry: {
      brokers,
      assetTypes,
      accountTypes,
      updatedAt: new Date().toISOString(),
      updatedBy: updatedBy.trim() || "user",
    },
  };
}
