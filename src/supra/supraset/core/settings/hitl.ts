/**
 * #7577 (Thin Orchestrator slice 3, #7456) — report-dispatch HITL flag.
 * One responsibility: the HITL get/set over D1.
 *
 * Default ON (owner decision 2026-10-23, #1144): an unset setting
 * means enabled; only an explicit "0" opts out. A failed read also
 * reads as enabled — human confirmation is the fail-closed side.
 * Moved off the Orchestrator's reportDispatch doors (DO mas_settings).
 */
import { REPORT_DISPATCH_HITL_KEY } from "../../config/reportSchemas";
import {
  readManagedSetting,
  type AsyncSettingsPort,
} from "./settingsPort";

export async function getReportDispatchHitlD1(
  port: AsyncSettingsPort,
): Promise<boolean> {
  const raw = await readManagedSetting(port, REPORT_DISPATCH_HITL_KEY);
  return raw !== "0";
}

export async function setReportDispatchHitlD1(
  port: AsyncSettingsPort,
  enabled: boolean,
): Promise<void> {
  await port.set(REPORT_DISPATCH_HITL_KEY, enabled ? "1" : "0");
}
