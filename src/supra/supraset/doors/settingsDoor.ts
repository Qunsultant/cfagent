/**
 * SupraSet (#7627) — settings door service.
 *
 * The one read/write implementation behind every door surface
 * (V2 REST route and MCP tool, supravia-SW-2): read returns the
 * family's stored values + recorded defaults + key list; write
 * validates the whole batch by name before persisting anything,
 * so a refused batch writes nothing. Scope is the authenticated
 * caller's settings scope — the same scope the Pipeline/Quota
 * panels govern.
 */
import {
  resolveSettingFamily,
  validateSettingWrite,
  type SupraSetSettingsRead,
} from "../core/settingsContract";
import type { SupraSetSettingsStore } from "../ports/settingsStore";

export class SupraSetDoorRefusal extends Error {
  readonly code = "supraset_setting_refused";
  constructor(message: string) {
    super(message);
    this.name = "SupraSetDoorRefusal";
  }
}

export async function readSupraSetSettings(
  store: SupraSetSettingsStore,
  scopeId: string,
  familyId: string,
): Promise<SupraSetSettingsRead> {
  const family = resolveSettingFamily(familyId);
  const all = await store.listSettings(family.scope === "global" ? "global" : scopeId);
  const settings: Record<string, string> = {};
  for (const key of family.keys) {
    if (all[key] !== undefined) settings[key] = all[key];
  }
  return {
    family: family.id,
    owner: family.owner,
    keys: [...family.keys],
    settings,
    defaults: { ...family.defaults },
  };
}

export async function writeSupraSetSettings(
  store: SupraSetSettingsStore,
  scopeId: string,
  familyId: string,
  settings: Record<string, unknown>,
): Promise<SupraSetSettingsRead> {
  const family = resolveSettingFamily(familyId);
  const effectiveScope = family.scope === "global" ? "global" : scopeId;
  const refusal = validateSettingWrite(family, settings);
  if (refusal) throw new SupraSetDoorRefusal(refusal);
  for (const [key, value] of Object.entries(settings)) {
    await store.setSetting(effectiveScope, key, String(value).trim(), {
      updatedBy: scopeId,
    });
  }
  return readSupraSetSettings(store, scopeId, familyId);
}
