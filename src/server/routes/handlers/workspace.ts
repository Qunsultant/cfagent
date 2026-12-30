/**
 * Issue #3896 — Authenticated Workspace File Routes (`/api/workspace/files` & `/api/workspace/file`).
 *
 * Thin route adapter delegating directly to the PortThink workspace port
 * (`createCfActorWorkspace` + `handlePortWorkspaceRequest` in
 * `src/actors/thinkAdapter.ts` and `src/actors/thinkPortMapping.ts`), so
 * workspace storage and HTTP semantics live once in the PortThink adapter
 * layer and are shared by every agent that extends `PortThink`.
 */

import {
  createCfActorWorkspace,
  type WorkspaceHostEntryLike,
  type WorkspaceHostLike,
} from "../../../actors/cfAgentsAdapter";
import { handlePortWorkspaceRequest } from "../../../actors/thinkAdapter";
import {
  resolveThinkWorkspacePath,
  thinkWorkspaceEndpointFromPath,
} from "../../../actors/thinkPortMapping";
import type { ActorWorkspaceFileEntry } from "../../../actors/actorPorts";
import type { ScreenerExecutionContext } from "../../../supra/suprares/core/screenerBaselineBinding";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "@supra/sec/doors/executionContext";
import { resolveAgentDbBinding } from "../../../data/d1RetentionAdapters";

export type WorkspaceHostEntry = WorkspaceHostEntryLike;
export type WorkspaceRouteHost = WorkspaceHostLike;
export type WorkspaceFileMetadata = ActorWorkspaceFileEntry;

export interface WorkspaceRouteDeps {
  /** Legacy DO handle, retained for caller compatibility; unused (#7530). */
  sql?: unknown;
  env?: { AGENT_DB?: D1Database };
  getScreenerExecutionContext: () => Promise<ScreenerExecutionContext | undefined>;
  hostWorkspace?: WorkspaceRouteHost;
  audit?: (type: string, agent: "orchestrator", payload: Record<string, unknown>) => void;
}

export const resolveCanonicalWorkspacePath = resolveThinkWorkspacePath;

export async function handleWorkspaceRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: WorkspaceRouteDeps,
  request: Request,
  _url: URL,
  path: string,
  _sessionId: string,
): Promise<Response | null> {
  void execution;
  void universal;
  const endpoint = thinkWorkspaceEndpointFromPath(path);
  if (!endpoint) {
    return null;
  }

  const executionContext = await deps.getScreenerExecutionContext().catch(() => undefined);
  const userLogin = executionContext?.userLogin;
  if (!userLogin) {
    return Response.json({ error: "Authentication required" }, { status: 401 });
  }

  const workspacePort = createCfActorWorkspace(
    resolveAgentDbBinding(deps.env) ?? undefined,
    deps.hostWorkspace,
  );
  return handlePortWorkspaceRequest(request, endpoint, workspacePort, {
    scopeId: userLogin,
    audit: deps.audit ? (type, payload) => deps.audit!(type, "orchestrator", payload) : undefined,
  });
}
