/**
 * Issue #6872 (Epic #6853, Slice 4D — SearchHub Worker APIs):
 * Stateless Worker router for `/api/search/agent`, `/api/search/knowledge`,
 * and `/api/search/ai-agent` that previously fell through `core.ts` into
 * `ORCHESTRATOR_AGENT` DO.
 */
import type { Env } from "../../types";
import {
  authenticateWorkerApiRequest,
  createWorkerAuditFn,
} from "./workerApiDispatch";
import { handleSearchHubRoutes } from "./handlers/searchHub";

const SEARCH_WORKER_PATHS = [
  "/api/search/agent",
  "/api/search/knowledge",
  "/api/search/ai-agent",
] as const;

export function isSearchCopilotWorkerApiPath(path: string): boolean {
  return (SEARCH_WORKER_PATHS as readonly string[]).includes(path);
}

export async function handleSearchCopilotWorkerRoutes(
  request: Request,
  env: Env,
  url: URL,
  path: string,
  executionWaiter?: (promise: Promise<unknown>) => void,
): Promise<Response | null> {
  if (!isSearchCopilotWorkerApiPath(path)) return null;

  const auth = await authenticateWorkerApiRequest(request, env, url, path);
  if (!auth.ok) return auth.response;

  const { userLogin, subPath, normalizedRequest } = auth;
  const audit = createWorkerAuditFn(env, userLogin, executionWaiter);
  const subUrl = new URL(normalizedRequest.url);

  return handleSearchHubRoutes(undefined, undefined, {
    env,
    userLogin,
    audit,
  }, normalizedRequest, subUrl, subPath, userLogin);
}
