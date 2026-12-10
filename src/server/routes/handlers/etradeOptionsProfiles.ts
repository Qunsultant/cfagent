/**
 * Issue #995: E*TRADE options route sub-domain module, split out of
 * src/agents/routes/etradeOptions.ts to restore the #359 <50 KB route
 * module target. Pure move — no behavior change.
 *
 * The dispatcher in etradeOptions.ts owns every route condition (the
 * #359 extraction pins and the thin-router inventory anchor the
 * conditions, the schema-parse calls, and the ETradeService
 * construction sites to that file); this module owns the strategy profiles and strategy candidate reviews
 * handler bodies it delegates to. Each function is invoked only after
 * its route condition has matched, and returns the Response the
 * original inline block returned.
 */

import { unauthenticatedResponse } from "./routeIdentity";
import {
  validateStrategyProfile,
  type StrategyProfileSpec,
} from "../../../trading";
import {
  buildStrategyProfileStore,
  createOptionsDiscoveryPorts,
} from "../../../data/createOptionsDiscoveryPorts";
import { createD1StrategyProfileDb, cutoverStrategyProfilesForUser } from "@supra/res";
import { resolveTenantBroker } from "../../../services/tenantProviders";
import type { SqlStorage } from "../../../orm";
import type { Env } from "../../../types";
import type { EtradeOptionsRouteDeps } from "./etradeOptions";

/**
 * Issue #7402 (S3): the lazy cutover seam for the legacy profile
 * routes. On the first list/get after deploy, live DO profiles
 * copy into D1 (stamped with the owner's current selected broker)
 * before the read serves — so no saved profile is lost in the
 * D1 move. Runs only where BOTH handles exist (the DO host: a D1
 * binding to copy into, a DO sql handle to copy from); the marker
 * table makes it a no-op after the first run, and dormant users'
 * profiles stay in DO until their first legacy read. The cutover
 * is an owner-directed exception to ADR 0044 (see
 * src/supra/suprares/core/strategyProfileCutover.ts) — never silent, never a standing
 * pattern.
 */
async function runProfileCutover(env: Env, sql: SqlStorage, userLogin: string): Promise<void> {
  if (!env.AGENT_DB || !sql) return;
  const broker = await resolveTenantBroker(env);
  await cutoverStrategyProfilesForUser({
    db: createD1StrategyProfileDb(env.AGENT_DB as D1Database),
    doStore: createOptionsDiscoveryPorts({ sql }).strategyProfiles,
    userLogin,
    broker,
  });
}

export async function handleOptionsProfilesList(request: Request, sessionId: string, sql: SqlStorage, env: Env): Promise<Response> {
  try {
    const userLogin = request.headers.get("x-user-login");
    if (!userLogin) return unauthenticatedResponse();
    const store = buildStrategyProfileStore(env, { sql });
    await runProfileCutover(env, sql, userLogin);
    const profiles = await store.list(userLogin);
    return Response.json({ count: profiles.length, profiles });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Failed to list strategy profiles" }, { status: 500 });
  }
}

export async function handleOptionsProfilesCreate(request: Request, sessionId: string, sql: SqlStorage, env: Env): Promise<Response> {
  try {
    const userLogin = request.headers.get("x-user-login");
    if (!userLogin) return unauthenticatedResponse();
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const { name, ...spec } = body;
    const profileName = typeof name === "string" ? name : "";
    const validationError = validateStrategyProfile(profileName, spec as StrategyProfileSpec);
    if (validationError) {
      return Response.json({ error: validationError }, { status: 400 });
    }
    const store = buildStrategyProfileStore(env, { sql });
    try {
      // Issue #7402 (S3): stamp the tenant's selected broker so the
      // row serves only that broker's tenant on the neutral route.
      const broker = await resolveTenantBroker(env);
      const profile = await store.create(userLogin, profileName, spec as StrategyProfileSpec, { broker });
      return Response.json(profile, { status: 201 });
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : "Failed to create strategy profile" }, { status: 400 });
    }
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Failed to create strategy profile" }, { status: 500 });
  }
}

export async function handleOptionsProfileGet(request: Request, sessionId: string, sql: SqlStorage, profileIdMatch: RegExpMatchArray, env: Env): Promise<Response> {
  try {
    const userLogin = request.headers.get("x-user-login");
    if (!userLogin) return unauthenticatedResponse();
    const store = buildStrategyProfileStore(env, { sql });
    await runProfileCutover(env, sql, userLogin);
    const profile = await store.get(userLogin, decodeURIComponent(profileIdMatch[1]));
    if (!profile) {
      return Response.json({ error: "profile not found" }, { status: 404 });
    }
    return Response.json(profile);
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Failed to fetch strategy profile" }, { status: 500 });
  }
}

export async function handleOptionsProfileUpdate(request: Request, sessionId: string, sql: SqlStorage, profileIdMatch: RegExpMatchArray, env: Env): Promise<Response> {
  try {
    const userLogin = request.headers.get("x-user-login");
    if (!userLogin) return unauthenticatedResponse();
    const store = buildStrategyProfileStore(env, { sql });
    const existing = await store.get(userLogin, decodeURIComponent(profileIdMatch[1]));
    if (!existing) {
      return Response.json({ error: "profile not found" }, { status: 404 });
    }
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const { name, ...spec } = body;
    // The body name wins when present; otherwise the profile keeps
    // its current name (validation runs against the effective one).
    const profileName = typeof name === "string" ? name : existing.name;
    const validationError = validateStrategyProfile(profileName, spec as StrategyProfileSpec);
    if (validationError) {
      return Response.json({ error: validationError }, { status: 400 });
    }
    try {
      const updated = await store.update(userLogin, existing.id, spec as StrategyProfileSpec, typeof name === "string" ? name : undefined);
      return Response.json(updated);
    } catch (err) {
      return Response.json({ error: err instanceof Error ? err.message : "Failed to update strategy profile" }, { status: 400 });
    }
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Failed to update strategy profile" }, { status: 500 });
  }
}

export async function handleOptionsProfileDelete(request: Request, sessionId: string, sql: SqlStorage, profileIdMatch: RegExpMatchArray, env: Env): Promise<Response> {
  try {
    const userLogin = request.headers.get("x-user-login");
    if (!userLogin) return unauthenticatedResponse();
    const store = buildStrategyProfileStore(env, { sql });
    const deleted = await store.delete(userLogin, decodeURIComponent(profileIdMatch[1]));
    if (!deleted) {
      return Response.json({ error: "profile not found" }, { status: 404 });
    }
    return Response.json({ deleted: true });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Failed to delete strategy profile" }, { status: 500 });
  }
}

export async function handleOptionsStrategyReviewsList(url: URL, ctx: EtradeOptionsRouteDeps): Promise<Response> {
  try {
    const { listStrategyReviews } = await import("../../../services/strategyReviews");
    const decision = url.searchParams.get("decision") || undefined;
    return Response.json({ reviews: listStrategyReviews((ctx.getOrm?.() as any), decision) });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Failed to list reviews" }, { status: 500 });
  }
}

export async function handleOptionsStrategyReviewsDecide(request: Request, ctx: EtradeOptionsRouteDeps): Promise<Response> {
  try {
    const { decideStrategyReview } = await import("../../../services/strategyReviews");
    const body = (await request.json().catch(() => ({}))) as any;
    const { id, decision } = body;
    if (!id || (decision !== "approved" && decision !== "rejected")) {
      return Response.json({ error: "id and decision (approved|rejected) required" }, { status: 400 });
    }
    const ok = decideStrategyReview((ctx.getOrm?.() as any), id, decision);
    return Response.json({ success: ok });
  } catch (err) {
    return Response.json({ error: err instanceof Error ? err.message : "Failed to record decision" }, { status: 500 });
  }
}
