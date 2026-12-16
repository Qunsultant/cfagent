/**
 * #7631 — inter-worker contract client for the suprahub composition.
 * Workers are internal (no subdomain); the composition resolves a
 * platform worker from the externalized registry
 * (config/platform-workers.json, env override per worker) and calls
 * its door over HTTP. Resolution moves to SupraReg when #7628 lands.
 */
import registry from "../../../config/platform-workers.json";
import { BusinessError } from "../../outcomes/outcomeAspects";

export interface PlatformWorkerDoor {
  capability: string;
  method: string;
  path: string;
}

export interface PlatformWorker {
  platform: string;
  capabilities: string[];
  stewards: string[];
  baseUrlEnv: string;
  defaultBaseUrl: string;
  healthPath: string;
  doors: PlatformWorkerDoor[];
}

const WORKERS = registry.workers as PlatformWorker[];

export function listPlatformWorkers(): PlatformWorker[] {
  return WORKERS;
}

export function resolvePlatformWorker(
  platform: string,
  env: Record<string, string | undefined> = {},
): { worker: PlatformWorker; baseUrl: string } {
  const worker = WORKERS.find((w) => w.platform === platform);
  if (!worker) {
    throw new BusinessError(`platform_worker_not_registered: ${platform}`, { platform });
  }
  const override = env[worker.baseUrlEnv]?.trim();
  return { worker, baseUrl: (override || worker.defaultBaseUrl).replace(/\/$/, "") };
}

export async function callPlatformDoor(
  platform: string,
  capability: string,
  env: Record<string, string | undefined> = {},
  fetchFn: typeof fetch = fetch,
): Promise<{ status: number; body: unknown }> {
  const { worker, baseUrl } = resolvePlatformWorker(platform, env);
  const door = worker.doors.find((d) => d.capability === capability);
  if (!door) {
    throw new BusinessError(`platform_door_not_registered: ${platform}/${capability}`, {
      platform,
      capability,
    });
  }
  const res = await fetchFn(`${baseUrl}${door.path}`, { method: door.method });
  const body: unknown = await res.json().catch(() => null);
  return { status: res.status, body };
}
