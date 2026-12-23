/**
 * Issue #7743 — OODA + Opportunity Hunt consume the ONE shared
 * SupraSet resolver (composePlatformContext) and the SupraReg
 * catalogue pickers, after feed + screener. This adapter only
 * names the service, the refusal code, and validates the
 * universe/sector selections against the catalogue; it
 * constructs nothing. Code lives in the SupraRes home
 * (src/supra/suprares/); routes/services delegate only.
 */
import type { UniversalEnvContext } from "../../../config/environment";
import { BusinessError } from "../../../outcomes/outcomeAspects";
import type { ExecutionContext } from "@supra/sec/doors";
import {
  pickerEntries, pickerEntry, serviceDefaults,
  type PickerEntry, type PickerKind,
} from "../../suprareg/catalogue/index";
import { composePlatformContext } from "../../supraset/core/composePlatformContext";
import type { PlatformContext } from "../../supraset/core/platformContext";

export const OODA_PROVIDER_MISMATCH = "FAILURE_OODA_PROVIDER_MISMATCH";
export const OPPHUNT_PROVIDER_MISMATCH = "FAILURE_OPPHUNT_PROVIDER_MISMATCH";

export interface ResearchPlatformInput {
  execution?: ExecutionContext;
  universal?: UniversalEnvContext;
  userLogin?: string;
  tenantId?: string;
  accountId?: string;
  environmentName?: string;
  providerId?: string;
  platformContext?: PlatformContext;
  /** Catalogue universe id; defaults from SupraReg serviceDefaults. */
  universeId?: string;
  /** Catalogue sector ids (#6448 pickers); default none = all sectors. */
  sectorIds?: readonly string[];
}

export interface ResearchPlatformSelection {
  platformContext: PlatformContext;
  universeId: string;
  sectorIds: string[];
}

/** Universe/sector picker entries from the one SupraReg catalogue. */
export function researchPickerEntries(
  kind: Extract<PickerKind, "universe" | "sector">,
): PickerEntry[] {
  return pickerEntries(kind);
}

function researchPlatformContextFor(
  serviceId: "oodares" | "opphunt",
  mismatchCode: string,
  input: ResearchPlatformInput = {},
): ResearchPlatformSelection {
  const defaults = serviceDefaults(serviceId);
  const universeId = input.universeId ?? defaults?.universeId ?? "";
  if (!pickerEntry("universe", universeId)) {
    throw new BusinessError(mismatchCode, {
      serviceId, universeId, reason: "universe not in SupraReg catalogue",
    });
  }
  const sectorIds = [...(input.sectorIds ?? [])];
  for (const sectorId of sectorIds) {
    if (!pickerEntry("sector", sectorId)) {
      throw new BusinessError(mismatchCode, {
        serviceId, sectorId, reason: "sector not in SupraReg catalogue",
      });
    }
  }
  const platformContext = composePlatformContext({
    serviceId,
    execution: input.execution,
    universal: input.universal,
    userLogin: input.userLogin,
    tenantId: input.tenantId,
    accountId: input.accountId,
    environmentName: input.environmentName,
    providerId: input.providerId,
    platformContext: input.platformContext,
    mismatchCode,
  });
  return { platformContext, universeId, sectorIds };
}

export function oodaPlatformContextFor(
  input: ResearchPlatformInput = {},
): ResearchPlatformSelection {
  return researchPlatformContextFor("oodares", OODA_PROVIDER_MISMATCH, input);
}

export function huntPlatformContextFor(
  input: ResearchPlatformInput = {},
): ResearchPlatformSelection {
  return researchPlatformContextFor("opphunt", OPPHUNT_PROVIDER_MISMATCH, input);
}
