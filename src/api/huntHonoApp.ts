/**
 * @deprecated Superseded by `src/api/v2/routes/opportunityHuntRoutes.ts` and
 * `src/api/v2/openApiFactory.ts` (issue #7350, Round 2A of #7347).
 * Retained temporarily as a thin zero-`chanfana` compatibility mount until Round 3 (#7352).
 */
import type { Context, Next } from "hono";
import { z } from "zod";
import type { Env } from "../types";
import { resolveApiCaller } from "@supra/sec/doors/resolveApiCaller";
import { createUnifiedOpenApiHono, mountUnifiedScalarDocs } from "./v2/openApiFactory";
import {
  huntJsonError,
  registerOpportunityHuntRoutes,
  type HuntHonoEnv,
} from "./v2/routes/opportunityHuntRoutes";

const HUNT_SCALAR_DOCS_PATH = "/api/opportunity-hunt/docs";
const HUNT_SCALAR_TITLE = "Opportunity Hunt API";

let cachedDocument: HuntOpenApiDocument | null = null;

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

async function huntDocsGate(
  c: Context<HuntHonoEnv>,
  next: Next,
): Promise<Response | void> {
  const caller = await resolveApiCaller(c.req.raw, c.env);
  if (!caller) {
    return huntJsonError(
      "unauthenticated",
      "A user login is required to view the Opportunity Hunt API docs.",
      401,
    );
  }
  if (c.req.method !== "GET") {
    return huntJsonError(
      "method_not_allowed",
      "The Opportunity Hunt API docs accept GET only.",
      405,
    );
  }
  await next();
}

huntApp.use(HUNT_SCALAR_DOCS_PATH, huntDocsGate);
mountUnifiedScalarDocs(huntApp, {
  path: HUNT_SCALAR_DOCS_PATH,
  specContent: huntScalarDocument(),
  title: HUNT_SCALAR_TITLE,
});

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

export interface HuntOpenApiDocument {
  paths: Record<string, Record<string, unknown>>;
  components?: { schemas?: Record<string, unknown> };
}

/**
 * `@hono/zod-openapi`-generated OpenAPI 3.0.3 document for the hunt routes.
 */
export function huntOpenApiDocument(): HuntOpenApiDocument {
  if (!cachedDocument) {
    const doc = huntApp.getOpenAPIDocument({
      openapi: "3.0.3",
      info: { title: HUNT_SCALAR_TITLE, version: "1.0.0" },
    }) as unknown as {
      paths?: Record<string, Record<string, unknown>>;
      components?: { schemas?: Record<string, unknown> };
    };
    cachedDocument = {
      paths: doc.paths ?? {},
      ...(doc.components?.schemas
        ? { components: { schemas: doc.components.schemas } }
        : {}),
    };
  }
  return cachedDocument;
}

/**
 * Scalar document scoped to Opportunity Hunt routes.
 */
export function huntScalarDocument(): Record<string, unknown> {
  const doc = huntOpenApiDocument();
  return {
    openapi: "3.0.3",
    info: { title: HUNT_SCALAR_TITLE, version: "1.0.0" },
    paths: doc.paths,
    ...(doc.components ? { components: doc.components } : {}),
  };
}
