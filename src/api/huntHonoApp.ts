/**
 * @deprecated Superseded by `src/api/v2/routes/opportunityHuntRoutes.ts` and
 * `src/api/v2/openApiFactory.ts` (issue #7350, Round 2A of #7347).
 * Retained temporarily as a thin zero-`chanfana` compatibility mount until Round 3 (#7352).
 */
import type { Context, Next } from "hono";
import { z } from "zod";
import type { Env } from "../types";
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import { createUnifiedOpenApiHono } from "./v2/openApiFactory";
import {
  huntJsonError,
  registerOpportunityHuntRoutes,
  type HuntHonoEnv,
} from "./v2/routes/opportunityHuntRoutes";


export type HuntAppContext = Context<{ Bindings: Env }>;

function validationCodeFor(path: string): string {
  return path.endsWith("/opportunity-hunt/report")
    ? "invalid_hunt_result"
    : "invalid_request";
}

function mapHuntError(err: unknown, path: string): Response {
  if (err instanceof z.ZodError) {
    return huntJsonError(
      validationCodeFor(path),
      err.issues[0]?.message ?? "Invalid request.",
      400,
    );
  }
  if (err instanceof SyntaxError) {
    return huntJsonError(validationCodeFor(path), err.message, 400);
  }
  if (
    err &&
    typeof err === "object" &&
    "status" in err &&
    typeof (err as { status: unknown }).status === "number" &&
    "message" in err &&
    typeof (err as { message: unknown }).message === "string"
  ) {
    const status = (err as { status: number }).status;
    return huntJsonError(
      status === 401 ? "unauthenticated" : "opportunity_hunt_failed",
      (err as { message: string }).message,
      status,
    );
  }
  const message = err instanceof Error ? err.message : String(err);
  return huntJsonError("opportunity_hunt_failed", message, 500);
}

const huntApp = createUnifiedOpenApiHono<HuntHonoEnv>({
  validationCodeFor,
  onError: (err, path) => mapHuntError(err, path),
  notFoundPrefix: "No Opportunity Hunt route",
});

registerOpportunityHuntRoutes(huntApp);

// #7706: family docs page retired outright (no redirect) — the one
// designated docs surface is /api/v2/docs.

/**
 * @deprecated Superseded by `src/api/v2/routes/opportunityHuntRoutes.ts`; compatibility mount until Round 3 (#7352).
 */
export async function handleHuntApiRoutes(
  request: Request,
  env: Env,
  path: string,
): Promise<Response | null> {
  if (!path.startsWith("/api/opportunity-hunt/")) return null;
  return huntApp.fetch(request, env);
}
