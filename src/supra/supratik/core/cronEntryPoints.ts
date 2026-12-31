/** Cron entry-point routing — leaf. */
import { WORKER_TICK_CRON } from "../../../services/ledgerLinkage";
import { WORKER_CRON_TRIGGERS_INVENTORY } from "../../../services/scheduleSystems";

const WORKER_CRONS: readonly string[] = [...WORKER_CRON_TRIGGERS_INVENTORY];
import { HEARTBEAT_WATCHDOG_CRON } from "@supra/tik/config";

export type CronEntryPointName = "tick" | "renewTokens" | "retention" | "watchdog";

export interface CronEntryPoint {
  cron: string;
  entryPoint: CronEntryPointName;
}

function entryPointForCron(cron: string): CronEntryPointName | null {
  if (cron === WORKER_TICK_CRON) return "tick";
  if (cron === "0 3 * * *") return "renewTokens";
  if (cron === "0 4 * * *") return "retention";
  if (cron === HEARTBEAT_WATCHDOG_CRON) return "watchdog";
  return null;
}

export const CRON_ENTRY_POINTS: readonly CronEntryPoint[] = WORKER_CRONS.flatMap((cron) => {
  const entryPoint = entryPointForCron(cron);
  return entryPoint === null ? [] : [{ cron, entryPoint }];
});

export function resolveCronEntryPoint(cron: unknown): CronEntryPointName | null {
  if (typeof cron !== "string") return null;
  return entryPointForCron(cron);
}
