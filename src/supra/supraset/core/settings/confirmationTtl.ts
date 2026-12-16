/**
 * #7577 (Thin Orchestrator slice 3, #7456) — report-confirmation TTL.
 * One responsibility: the TTL get/set over D1 as a managed setting.
 *
 * Default 24h (86_400_000 ms) — the moved REPORT_CONFIRMATION_TTL_MS
 * constant's value. An absent, unparsable, or non-positive stored
 * value reads as the default (fail-closed to the shipped expiry);
 * a write of a non-positive value is refused, never stored. In-flight
 * confirmations created before the move expire under the same value,
 * so the move is a no-op for their expiry math.
 */
import {
  REPORT_CONFIRMATION_TTL_KEY,
  REPORT_CONFIRMATION_TTL_MS_DEFAULT,
} from "../../config/reportSchemas";
import { BusinessError } from "../../../../outcomes/outcomeAspects";
import {
  readManagedSetting,
  type AsyncSettingsPort,
} from "./settingsPort";

export async function getReportConfirmationTtlMsD1(
  port: AsyncSettingsPort,
): Promise<number> {
  const raw = await readManagedSetting(port, REPORT_CONFIRMATION_TTL_KEY);
  if (raw === null) return REPORT_CONFIRMATION_TTL_MS_DEFAULT;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0
    ? parsed
    : REPORT_CONFIRMATION_TTL_MS_DEFAULT;
}

export async function setReportConfirmationTtlMsD1(
  port: AsyncSettingsPort,
  ttlMs: number,
): Promise<void> {
  if (!Number.isInteger(ttlMs) || ttlMs <= 0) {
    throw new BusinessError("FAILURE_SETTINGS_TTL_INVALID", { ttlMs });
  }
  await port.set(REPORT_CONFIRMATION_TTL_KEY, String(ttlMs));
}
