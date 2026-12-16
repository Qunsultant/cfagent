/**
 * Issue #7743 — screener doors consume the ONE shared SupraSet
 * resolver (composePlatformContext), which absorbs
 * ExecutionContext + UniversalEnvContext + SupraReg catalogue.
 * This adapter only names the service + refusal code; it
 * constructs nothing.
 */
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "../../suprasec/doors/executionContext";
import {
  composePlatformContext,
} from "../../supraset/core/composePlatformContext";
import type { PlatformContext } from "../../supraset/core/platformContext";

export const SCREENER_PROVIDER_MISMATCH = "SCREENER_PROVIDER_MISMATCH";

export interface ScreenerDoorsInput {
  serviceId?: string;
  execution?: ExecutionContext;
  universal?: UniversalEnvContext;
  userLogin?: string;
  tenantId?: string;
  accountId?: string;
  environmentName?: string;
  runId?: string;
  trigger?: string;
  providerId?: string;
  platformContext?: PlatformContext;
}

export function screenerPlatformContextFor(
  input: ScreenerDoorsInput = {},
): PlatformContext {
  return composePlatformContext({
    ...input,
    mismatchCode: SCREENER_PROVIDER_MISMATCH,
  });
}
