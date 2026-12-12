/**
 * #7631 — tekhub platform worker. TekHub (CTO-owned shared runtime)
 * composes only its capabilities' doors: SupraFlo, SupraTik,
 * SupraQue, SupraVia, SupraPub (stewards SupraReg/SupraSet/SupraWho).
 * Internal worker: no subdomain, no public route; the suprahub
 * composition is the one public entry and reaches this worker over
 * the defined HTTP contract (config/platform-workers.json).
 */
import { Hono } from "hono";
import { supraPubDoorCatalogue } from "@supra/pub/doors";

export const TEKHUB_CAPABILITIES = [
  "SupraFlo",
  "SupraTik",
  "SupraQue",
  "SupraVia",
  "SupraPub",
] as const;

export function createTekhubApp(): Hono {
  const app = new Hono();
  app.get("/health", (c) =>
    c.json({ ok: true, platform: "tekhub", capabilities: [...TEKHUB_CAPABILITIES] }),
  );
  app.get("/api/v2/tekhub/door", (c) =>
    c.json({
      platform: "tekhub",
      capabilities: [...TEKHUB_CAPABILITIES],
      doors: [{ capability: "SupraPub", method: "GET", path: "/api/v2/pub/door" }],
    }),
  );
  app.get("/api/v2/pub/door", (c) => c.json(supraPubDoorCatalogue(), 200));
  return app;
}

export default createTekhubApp();
