// @deprecated superseded-by: drizzle.config.ts (drizzle-kit migrate; vendor-agnostic)
/**
 * scripts/ci/d1-migrator-worker.mjs
 *
 * Dedicated, ephemeral pre-deployment Cloudflare Worker (#7331) used strictly by
 * CI (`scripts/ci/predeploy-d1-migrate.mjs --remote`) to apply D1 DDL and
 * migrations over the Worker `AGENT_DB` binding prior to deploying the
 * application Worker. Lives outside `src/` so application/business runtime code
 * never contains or executes D1 DDL.
 *
 * Authentication: requires an ephemeral per-run 256-bit `MIGRATE_TOKEN` Worker
 * secret matched via constant-time SHA-256 comparison; fails closed if unset.
 */

const textEncoder = new TextEncoder();

async function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const [digestA, digestB] = await Promise.all([
    crypto.subtle.digest("SHA-256", textEncoder.encode(a)),
    crypto.subtle.digest("SHA-256", textEncoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(digestA);
  const bytesB = new Uint8Array(digestB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function jsonResponse(payload, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

async function authorize(request, env) {
  const expected = env?.MIGRATE_TOKEN;
  if (typeof expected !== "string" || expected.length < 32) {
    return jsonResponse({ ok: false, error: "MIGRATE_TOKEN is not configured" }, 503);
  }
  const authHeader = request.headers.get("authorization") ?? "";
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const provided = match ? match[1].trim() : "";
  if (!provided || !(await constantTimeEqual(provided, expected))) {
    return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
  }
  return null;
}

async function inspectDatabase(db) {
  const tablesRes = await db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%'",
    )
    .all();
  const existingTables = (tablesRes.results ?? []).map((r) => String(r.name));
  const tableSet = new Set(existingTables);

  const colRes = await db
    .prepare(
      "SELECT m.name AS tbl, p.name AS col FROM sqlite_master AS m JOIN pragma_table_info(m.name) AS p WHERE m.type='table' AND m.name NOT LIKE 'sqlite_%' AND m.name NOT LIKE '_cf_%'",
    )
    .all();
  const existingColumnsByTable = {};
  for (const row of colRes.results ?? []) {
    const tbl = String(row.tbl);
    const col = String(row.col);
    if (!existingColumnsByTable[tbl]) existingColumnsByTable[tbl] = [];
    existingColumnsByTable[tbl].push(col);
  }

  let preCutoverVersion = 0;
  if (tableSet.has("_migrations")) {
    const verRes = await db.prepare("SELECT MAX(version) AS max_ver FROM _migrations").all();
    const rawVer = verRes.results?.[0]?.max_ver;
    if (typeof rawVer === "number") preCutoverVersion = rawVer;
  }

  let appliedD1Migrations = [];
  if (tableSet.has("d1_migrations")) {
    const migRes = await db.prepare("SELECT name FROM d1_migrations ORDER BY id").all();
    appliedD1Migrations = (migRes.results ?? []).map((r) => String(r.name));
  }

  return {
    existingTables,
    existingColumnsByTable,
    preCutoverVersion,
    appliedD1Migrations,
  };
}

export async function handleMigratorRequest(request, env, options = {}) {
  if (request.method !== "POST") {
    return jsonResponse({ ok: false, error: "Method not allowed" }, 405);
  }
  const authErr = await authorize(request, env);
  if (authErr) return authErr;

  const bindingName = options.bindingName || "AGENT_DB";
  const db = env?.[bindingName];
  if (!db || typeof db.prepare !== "function" || typeof db.batch !== "function") {
    return jsonResponse({ ok: false, error: `Missing D1 binding ${bindingName}` }, 500);
  }

  const url = new URL(request.url);
  try {
    if (url.pathname === "/inspect") {
      const state = await inspectDatabase(db);
      return jsonResponse({ ok: true, ...state });
    }

    if (url.pathname === "/exec-batch") {
      const body = await request.json();
      const statements = Array.isArray(body?.statements) ? body.statements : null;
      if (!statements || !statements.every((s) => typeof s === "string" && s.trim().length > 0)) {
        return jsonResponse({ ok: false, error: "Invalid statements array" }, 400);
      }
      if (statements.length === 0) {
        return jsonResponse({ ok: true, executed: 0 });
      }
      const prepared = statements.map((stmt) => db.prepare(stmt.trim().replace(/;+$/, "")));
      await db.batch(prepared);
      return jsonResponse({ ok: true, executed: statements.length });
    }

    return jsonResponse({ ok: false, error: "Not found" }, 404);
  } catch (err) {
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      500,
    );
  }
}

export default {
  async fetch(request, env) {
    return handleMigratorRequest(request, env);
  },
};
