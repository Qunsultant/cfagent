/**
 * #7631 — tekhub platform worker. TekHub (CTO-owned shared runtime)
 * composes only its capabilities' doors: SupraFlo, SupraTik,
 * SupraQue, SupraVia, SupraPub (stewards SupraReg/SupraSet/SupraWho).
 * Internal worker: no subdomain, no public route; the suprahub
 * composition is the one public entry and reaches this worker over
 * the defined HTTP contract (config/platform-workers.json).
 *
 * #7884: the SupraPub catalogue route is generated from the
 * operations registry by the one registrar — no hand-written
 * duplicate route. Tekhub registers the catalogue operation
 * only, under its internal composition caller; every other
 * SupraPub operation is served by the suprahub composition
 * with real caller auth, never widened here.
 */
import { OpenAPIHono } from "@hono/zod-openapi";
import { SUPRAPUB_DOOR_OPERATIONS } from "@supra/pub/doors";
import { operationEntries } from "@supra/reg/operations";
import type { V2HonoEnv } from "@supra/sec/doors/callerMiddleware";
import { registerSupraPubRegistryRoutes } from "../../api/v2/routes/suprapubRoutes";

export const TEKHUB_CAPABILITIES = [
  "SupraFlo",
  "SupraTik",
  "SupraQue",
  "SupraVia",
  "SupraPub",
] as const;

export function createTekhubApp(): OpenAPIHono<V2HonoEnv> {
  const app = new OpenAPIHono<V2HonoEnv>();
  app.get("/health", (c) =>
    c.json({ ok: true, platform: "tekhub", capabilities: [...TEKHUB_CAPABILITIES] }),
  );
  const catalogueOps = SUPRAPUB_DOOR_OPERATIONS.filter(
    (op) => op.name === "mcp_pub_door_catalogue",
  );
  app.get("/api/v2/tekhub/door", (c) =>
    c.json({
      platform: "tekhub",
      capabilities: [...TEKHUB_CAPABILITIES],
      // SupraReg is the one registry: the door list derives from
      // OPERATION_CATALOGUE (#8446 real consumer), not a local list.
      doors: operationEntries("pub").map((op) => ({
        capability: "SupraPub",
        operation: op.mcpName,
        method: op.method.toUpperCase(),
        path: op.path,
      })),
    }),
  );
  registerSupraPubRegistryRoutes(app, {
    operations: catalogueOps,
    resolveCaller: () => ({
      userLogin: "tekhub-internal",
      principalKind: "service",
    }),
  });
  return app;
}

export default createTekhubApp();
