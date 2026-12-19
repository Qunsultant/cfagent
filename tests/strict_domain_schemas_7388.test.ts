/**
 * Pin + baseline test for #7388 (strict per-field Zod schemas on bridged
 * domain routes) — slice 1 pattern slice.
 *
 * Two measurements, both repeatable from the committed tree (no server
 * import, so this test runs even where the local install is stale):
 *
 *  (a) GenericDomain* route-schema usages — source lines matching
 *      `requestBody: GenericDomain…` / `responseSchema: GenericDomain…`
 *      across the 11 bridged route files in `src/api/v2/routes/`.
 *      Baseline (2026-12-08, main 3fed9c08): 192 total, 7 in slice-1
 *      files (sagaRoutes 1, authPublicRoutes 3, messagingSocialRoutes 3).
 *
 *  (b) Free-form operation slots in the generated spec — operations in
 *      `generated/openapi/platformV2.ts` (openapi-typescript output)
 *      whose requestBody or 200-response type is exactly the
 *      index-signature-only object `{ [key: string]: unknown; }`,
 *      `Record<string, unknown>`, or `unknown`. Method: parse the
 *      generated file per operation (path + method), capture the
 *      `requestBody` and `200` content types, classify each slot.
 *      Baseline (2026-12-08, main 3fed9c08): 343 total free-form slots
 *      (90 requestBody + 102 response200 from the GenericDomain usages,
 *      plus 151 from other free-form schemas elsewhere in the spec).
 *      Slice-1 operations hold 46 of them (42 responses + 4 request
 *      bodies); 16 stay free-form by nature (redirects / HTML /
 *      opaque orchestrator passthrough — see PASSTHROUGH_OPERATIONS),
 *      so slice 1 removes 30 slots: total 343 → 313.
 *
 * Slice 2 (feeds, marketDataRoutes) removes 28 more slots: the 29
 * GenericDomain usages in marketDataRoutes (8 requestBody + 21
 * response200) minus the 4 that stay free-form by nature (GET
 * /api/research is a dead route — no handler branch serves it
 * anywhere in src/server — and the three research report downloads
 * are binary, not JSON), plus the 3 free-form responses the five
 * unregistered ROUTE_SCHEMAS names caused (replay response,
 * presets-list response, presets-create response — their
 * requestBodies were `never`, absent, not free-form). Total
 * 313 → 285. The five unregistered names are fixed by pointing at
 * the registered equivalents (ScreenerPresetsListResponse →
 * PresetsListResponse, ScreenerPresetCreateRequest →
 * PresetCreateRequest, ScreenerPresetItemResponse →
 * PresetCreateResponse, ReportReplayRequest → ReplayRequest,
 * ReportReplayResponse → ReplayResponse) — reuse, not duplicate
 * schemas.
 *
 * Slice 3 (privacyUserRoutes + commercialRoutes) removes 36 more
 * slots: the 10 GenericDomain usages (privacyUser 4 + commercial 6)
 * minus the 3 that stay free-form by nature (the billing webhook's
 * raw Stripe body and the refund-policy write's raw policy object —
 * both free-form by design in the shared CBO registry — and the
 * assurance `run` response, a dead route with no handler branch),
 * plus the 29 remaining slice-3 free-form slots the strict schemas
 * cover (privacy 16, commercial extraRoutes 20, catalog
 * versionApprove / versionDeactivate requestBodies). Total
 * 285 → 249. Two verified corrections ride with the slice: POST
 * /api/privacy/export → GET (the handler serves GET only) and the
 * versionApprove / versionDeactivate requestBodies are dropped
 * (their handlers read no body); operation count is unchanged at
 * 413 (GET 193→194, POST 211→210).
 * Slice 4 (agentsChat, agentsChatRoutes) removes 21 more slots: the
 * 9 GenericDomain usages in agentsChatRoutes (8 requestBody + 1
 * response200 line covering all 16 routes — 8 requestBody + 16
 * response200 slots in the spec) minus the 3 that stay free-form by
 * nature (POST /a2a/rpc and GET /api/mcp/servers + /api/mcp/tools
 * are dead declarations — no handler branch serves any of them
 * anywhere in src/ — kept declared with PassthroughResponseSchema
 * and no requestBody, the slice-2 dead-route precedent). Total
 * 249 → 228 (285 → 228 across slices 3–4). No ROUTE_SCHEMAS names
 * are referenced in this area
 * (none exists for chat / NLQ / search / enrichment / registry /
 * A2A), so there are no unregistered names to fix here. The one
 * {param} route (/api/enrichment/runs/{id}) declares requestParams.
 *
 * Slice 5 (opsRoutes + tradingRoutes) removes 78 more slots: the
 * 28 GenericDomain usages (ops 14 + trading 14) cover 93 free-form
 * slots (ops 14 requestBody + 25 response200; trading 13
 * requestBody + 41 response200 — the three bare `/trading/options/*`
 * aliases carry 4 of them) minus the 15 that stay free-form by
 * nature (the binary archive-object download, the two HTML
 * approval pages + the 302 trade-approve confirm, the four opaque
 * agent-state clear/reset acks, and the seven dead declarations
 * with no handler branch anywhere in src/). Total 188 → 110 on the
 * rebased tree (slice 6 landed first at 188; 228 → 150 was the
 * pre-slice-6 base).
 * Three verified corrections ride with the slice: GET
 * /api/broker/connect/{broker} is added (the handler serves the
 * status read on GET but the route declared POST only), POST
 * /api/ids/resolve → GET (the handler serves GET only, returning
 * the id resolution directly), and POST /api/telemetry/reconcile
 * drops its requestBody (its handler reads no body); operation
 * count 413 → 414 (one GET added, one POST→GET move).
 * Slice 6 (schedulesRunsRoutes) removes 40 more slots: the 40
 * GenericDomain usages in schedulesRunsRoutes (31 response200 + 9
 * requestBody) — no slot stays free-form by nature, so total
 * 228 → 188. Nine verified corrections ride with the slice
 * (handler-served + UI-called, spec did not declare them): GET
 * /api/schedule/builtin-goals, GET /api/schedule/goals/approvals,
 * POST /api/schedule/goals/approvals/{id}/approve|reject, POST
 * /api/schedule/goals/{id}/enabled, POST
 * /api/schedule/goals/{id}/trigger, DELETE /api/schedule/goals/{id},
 * GET /api/schedules/callbacks, POST
 * /api/schedules/approvals/{id}/reject; operation count 415 → 424
 * (GET 196→199, POST 210→215, DELETE 2→3 — the nine added operations
 * are the verified corrections). Auth-first, as
 * in slices 1/5: every slice-6 POST/PUT body is `.partial()` at the
 * route site (the session gate 401s before any body read; nested
 * objects are presence-free too — the slice-5 transaction-snap
 * lesson). Routes whose handler reads no body declare none
 * (slice-3 versionApprove precedent): the four approve/reject
 * decisions, the three {id} pause/resume/trigger singles, the goal
 * trigger, both reconciles, and the retention purge.
 *
 * Slice 7 (iaaa, iaaaRoutes — the LAST slice) removes 67 more
 * slots: the 69 GenericDomain usages in iaaaRoutes (25 requestBody
 * + 44 response200 slots in the spec) minus the 2 that stay
 * free-form by nature (GET + POST /api/v2/sec/admin/service-user are dead
 * declarations — no handler branch serves the bare path anywhere
 * in src/ — kept declared with PassthroughResponseSchema and no
 * requestBody, the slice-2 dead-route precedent). Total 188 → 121.
 * The one ROUTE_SCHEMAS name referenced here (IaaaOverviewResponse)
 * is registered, so there are no unregistered names to fix; the
 * overview schema gains the handler's adminCounts block instead.
 * GovernanceSeedHaltResponseSchema is reshaped ({halted, reason}
 * matched nothing the handler emits — the handler answers
 * {seeded, state: "halted" | "clear"}). POST /api/v2/sec/iaaa/delegations
 * as declared is wrong (the handler treats the bare path as
 * list-only and 405s POST) — it becomes POST
 * /api/v2/sec/iaaa/delegations/create, with POST
 * /api/v2/sec/iaaa/delegations/revoke added as its pair. Nine
 * handler-served + UI-called service-user sub-paths are added
 * (status, provision, tokens, tokens/rotate, tokens/revoke,
 * etrade/start, etrade/verifier, etrade/revoke). No {param} routes
 * exist in this area, so there is no path-params test; the four
 *
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
const ROUTES_DIR = join(ROOT, "src", "api", "v2", "routes");
// #7780: the security route modules live in the SupraSec doors home.
const DOORS_DIR = join(ROOT, "src", "supra", "suprasec", "doors");
const DOOR_ROUTE_FILES = new Set(["iaaaRoutes.ts", "authPublicRoutes.ts"]);
function routeFilePath(file: string): string {
  return join(DOOR_ROUTE_FILES.has(file) ? DOORS_DIR : ROUTES_DIR, file);
}
const SPEC_FILE = join(ROOT, "generated", "openapi", "platformV2.ts");

const SLICE_1_FILES = [
  "sagaRoutes.ts",
  "authPublicRoutes.ts",
  "messagingSocialRoutes.ts",
];

/** Slice 2 (feeds): the marketData routes file. */
const SLICE_2_FILES = ["marketDataRoutes.ts"];

/** Slice 3 (privacy + commercial): the privacyUser + commercial routes files. */
const SLICE_3_FILES = ["privacyUserRoutes.ts", "commercialRoutes.ts"];
/** Slice 4 (agentsChat): the agentsChat routes file. */
const SLICE_4_FILES = ["agentsChatRoutes.ts"];
/** Slice 5 (ops + trading): the ops + trading routes files. */
const SLICE_5_FILES = ["opsRoutes.ts", "tradingRoutes.ts"];

/** Slice 6 (schedules + runs): the schedulesRuns routes file. */
const SLICE_6_FILES = ["schedulesRunsRoutes.ts"];
/** Slice 7 (iaaa): the iaaa routes file. */
const SLICE_7_FILES = ["iaaaRoutes.ts"];
/** Data providers (#7523 data providers): the dataProviders routes file. */
const FEED_7523_FILES = ["dataProvidersRoutes.ts"];
const ALL_BRIDGED_FILES = [
  "agentsChatRoutes.ts",
  "authPublicRoutes.ts",
  "commercialRoutes.ts",
  "dataProvidersRoutes.ts",
  "iaaaRoutes.ts",
  "marketDataRoutes.ts",
  "messagingSocialRoutes.ts",
  "opsRoutes.ts",
  "privacyUserRoutes.ts",
  "sagaRoutes.ts",
  "schedulesRunsRoutes.ts",
  "tradingRoutes.ts",
];

/** Operations whose 200 response is free-form by nature (no JSON body to document). */
const PASSTHROUGH_OPERATIONS = new Set([
  "GET /api/saga/journey-decision",
  "GET /api/saga/start",
  "GET /login",
  "GET /auth/logout",
  "POST /auth/logout",
  "GET /auth/login/{provider}",
  "GET /auth/callback/{provider}",
  "GET /api/v2/sec/public/callback",
  "GET /auth/public/start",
  "GET /auth/public/callback",
  "GET /auth/etrade/callback",
  "GET /api/social/approval",
  "POST /slack/commands",
  "POST /slack/slash",
  "GET /slack/install",
  "GET /slack/oauth_callback",
  // Slice 2 (feeds): GET /api/research is a dead route — no handler
  // branch serves it anywhere in src/server — and the three research
  // report downloads answer binary (application/pdf, XLSX, text/csv),
  // not JSON, so no JSON response schema can describe them.
  "GET /api/research",
  "GET /api/research/report.pdf",
  "GET /api/research/report.xlsx",
  "GET /api/research/report.csv",
  // #7706: screener report downloads answer binary like research;
  // GET /api/market-data/snapshot is a dead route (handler exists,
  // no Worker router reaches it) kept declared passthrough.
  "GET /api/screener/report.pdf",
  "GET /api/screener/report.xlsx",
  "GET /api/screener/report.csv",
  "GET /api/market-data/snapshot",
  // Slice 3 (privacy + commercial): the billing webhook's request
  // body is raw and signature-verified (z.unknown() by design in the
  // shared CBO registry); the refund-policy write takes the raw
  // policy object (z.record(z.string(), unknown) by design in the
  // same registry); POST /api/assurance/payment-workflow/run is a
  // dead route — no handler branch serves it anywhere in src/server
  // — and is kept declared with the passthrough by the slice-2
  // dead-route precedent.
  "POST /api/payments/agentic/commercial/billing/webhook",
  "POST /api/payments/agentic/commercial/refund-policy",
  "POST /api/assurance/payment-workflow/run",
  // Slice 4 (agentsChat): POST /a2a/rpc has no agent named "rpc" in
  // the A2A dispatch map (the edge answers 404 "Unknown agent:
  // rpc"), and GET /api/mcp/servers + GET /api/mcp/tools have no
  // handler branch anywhere in src/. All three stay declared with
  // the passthrough response and no requestBody; deletion is a later
  // slice's decision, not this slice's.
  "POST /a2a/rpc",
  "GET /api/mcp/servers",
  "GET /api/mcp/tools",
  // Slice 5 (ops + trading): the archive-object download answers
  // bytes (application/x-ndjson), not JSON; the trade-approve
  // confirm answers a 302 redirect and its GET + the email-approve
  // GET answer HTML pages; the four clear/reset routes answer the
  // agent's opaque session-state ack (no JSON body to document);
  // the seven dead declarations have no handler branch anywhere in
  // src/ and stay declared with the passthrough by the slice-2
  // dead-route precedent (deletion is a later slice's decision).
  "GET /api/otel/v1/archive/object",
  "GET /trade/approve",
  "POST /trade/approve",
  "GET /api/trading/email/approve",
  "POST /clear",
  "POST /reset",
  "POST /api/clear",
  "POST /api/reset",
  "GET /api/broker/gate",
  "GET /api/trading/options/provider-gate",
  "GET /api/watchlists",
  "POST /api/watchlists",
  "GET /api/environment",
  "POST /api/environment",
  "GET /api/integrations",
  // Slice 7 (iaaa): GET + POST /api/v2/sec/admin/service-user are dead
  // declarations — no handler branch serves the bare path anywhere
  // in src/ (handleServiceUserRoutes returns null for it; the
  // sub-paths carry the real surface). Kept declared with the
  // passthrough response and no requestBody, the slice-2
  // dead-route precedent; deletion is Phase C.
  "GET /api/v2/sec/admin/service-user",
  "POST /api/v2/sec/admin/service-user",
]);

/** Total GenericDomain* route-schema usages after slice 1 (192 baseline − 7). */
const TOTAL_USAGES_AFTER_SLICE_1 = 185;

/** Total GenericDomain* route-schema usages after slice 2 (185 − 29). */
const TOTAL_USAGES_AFTER_SLICE_2 = 156;

/** Total GenericDomain* route-schema usages after slice 3 (156 − 10). */
const TOTAL_USAGES_AFTER_SLICE_3 = 146;
/** Total GenericDomain* route-schema usages after slice 4 (146 − 9). */
const TOTAL_USAGES_AFTER_SLICE_4 = 137;
/** Total GenericDomain* route-schema usages after slice 5 on the rebased tree
 * (97 − 28): slice 6 landed first and took the total to 97, so the
 * rebased slice-5 target is 69, measured on the rebased head. */
const TOTAL_USAGES_AFTER_SLICE_5 = 69;

/** Total GenericDomain* route-schema usages after slice 6 (137 − 40). */
const TOTAL_USAGES_AFTER_SLICE_6 = 97;
/** Total GenericDomain* route-schema usages after slice 7 on the rebased tree
 * (69 − 69): slice 5 landed first and took the total to 69, so the
 * rebased slice-7 target is 0 — Phase A complete, measured on the
 * rebased head. */
const TOTAL_USAGES_AFTER_SLICE_7 = 0;
/** Total free-form spec slots after slice 1 (343 baseline − 30). */
const TOTAL_FREE_FORM_AFTER_SLICE_1 = 313;

/** Total free-form spec slots after slice 2 (313 − 28). */
const TOTAL_FREE_FORM_AFTER_SLICE_2 = 285;

/** Total free-form spec slots after slice 3 (285 − 36). */
const TOTAL_FREE_FORM_AFTER_SLICE_3 = 249;
/** Total free-form spec slots after slice 4 (249 − 21). */
const TOTAL_FREE_FORM_AFTER_SLICE_4 = 228;
/** Total free-form spec slots after slice 5 on the rebased tree
 * (188 − 78): slice 6 landed first and took the total to 188, so the
 * rebased slice-5 target is 110, measured on the rebased head. */
const TOTAL_FREE_FORM_AFTER_SLICE_5 = 110;

/** Total free-form spec slots after slice 6 (228 − 40). */
const TOTAL_FREE_FORM_AFTER_SLICE_6 = 188;
/** Total free-form spec slots after slice 7 on the rebased tree
 * (110 − 67): slice 5 landed first and took the total to 110, so the
 * rebased slice-7 target is 43, measured on the rebased head. */
// #7706: +4 documented passthroughs (3 binary screener reports,
// 1 dead snapshot), -1 dead GET journey-decision spelling retired:
// 43 -> 46.
const TOTAL_FREE_FORM_AFTER_SLICE_7 = 46;
/** #7523 data-providers ceilings as landed (137 / 228 on its base);
 * slices 5 + 7 supersede them (0 / 43) — kept as the #7523 block's
 * historical ceilings. Restored 2026-12-12: the #7523 landing had
 * dropped the slice-5 pin block; this rebase restores slices 5 + 7
 * alongside #7523. */
const TOTAL_USAGES_AFTER_7523 = 137;
const TOTAL_FREE_FORM_AFTER_7523 = 228;
function countGenericUsages(file: string): number {
  const text = readFileSync(routeFilePath(file), "utf-8");
  return text
    .split("\n")
    .filter((line) => /requestBody:\s*GenericDomain|responseSchema:\s*GenericDomain/.test(line))
    .length;
}

function countGenericReferences(file: string): number {
  const text = readFileSync(routeFilePath(file), "utf-8");
  return (text.match(/GenericDomain(Request|Record)Schema/g) ?? []).length;
}

function isFreeFormType(typeText: string): boolean {
  const t = typeText.replace(/\s+/g, "");
  return (
    t === "{[key:string]:unknown;}" ||
    t === "Record<string,unknown>" ||
    t === "unknown"
  );
}

type SlotKind = "requestBody" | "response200";

interface FreeFormSlot {
  operation: string;
  kind: SlotKind;
}

/**
 * Parse the openapi-typescript output per operation and classify each
 * requestBody / 200-response slot as free-form or not.
 *
 * Method: line walk with brace-depth tracking. A path block opens at
 * `    "<path>": {`; a method block at `        <method>: {` inside it.
 * Inside a method, `requestBody?: {` and `200: {` open sections; the
 * `"application/json":` line inside each section carries the type —
 * either an inline `{ ... }` object (brace-matched) or a single-line
 * type ending in `;`. JSDoc comment lines are skipped for depth.
 */
function measureFreeFormSlots(specText: string): FreeFormSlot[] {
  const lines = specText.split("\n");
  const slots: FreeFormSlot[] = [];
  let currentPath = "";
  let currentMethod = "";
  let inComment = false;
  let methodDepth = -1;
  let depth = 0;

  const braceDelta = (line: string): number => {
    let d = 0;
    for (const ch of line) {
      if (ch === "{") d += 1;
      if (ch === "}") d -= 1;
    }
    return d;
  };

  // Capture the type text following `"application/json":` starting at
  // line index i; returns [typeText, nextIndex].
  const captureType = (start: number): [string, number] => {
    const first = lines[start] ?? "";
    const afterColon = first.slice(first.indexOf('"application/json":') + '"application/json":'.length);
    if (afterColon.trim().startsWith("{")) {
      let collected = afterColon;
      let d = braceDelta(afterColon);
      let j = start + 1;
      while (d > 0 && j < lines.length) {
        collected += `\n${lines[j]}`;
        d += braceDelta(lines[j]);
        j += 1;
      }
      return [collected.replace(/;\s*$/, "").trim(), j];
    }
    return [afterColon.replace(/;\s*$/, "").trim(), start + 1];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? "";
    const line = raw.trim();
    if (line.startsWith("/**")) inComment = true;
    if (inComment) {
      if (line.includes("*/")) inComment = false;
      continue;
    }
    const pathMatch = /^"(\/[^"]*)": \{$/.exec(line);
    if (pathMatch && depth === 1) {
      currentPath = pathMatch[1] as string;
      currentMethod = "";
    }
    const methodMatch = /^(get|post|put|patch|delete|options|head|trace): \{$/.exec(line);
    if (methodMatch && currentPath && depth === 2) {
      currentMethod = methodMatch[1] as string;
      methodDepth = depth;
    }
    if (currentMethod && line.startsWith("requestBody?: {")) {
      // Brace-depth walk: the requestBody block may contain nested
      // objects; stop only when its own closing brace is reached.
      let d = 1;
      for (let j = i + 1; j < lines.length && d > 0; j += 1) {
        const lj = lines[j] ?? "";
        if (lj.includes('"application/json":')) {
          const [typeText] = captureType(j);
          if (isFreeFormType(typeText)) {
            slots.push({ operation: `${currentMethod.toUpperCase()} ${currentPath}`, kind: "requestBody" });
          }
          break;
        }
        d += braceDelta(lj);
      }
    }
    if (currentMethod && /^200: \{$/.test(line)) {
      // Same depth walk: the 200 block opens with a `headers: {...};`
      // block whose closing `};` must NOT end the scan — the content
      // type sits after it.
      let d = 1;
      for (let j = i + 1; j < lines.length && d > 0; j += 1) {
        const lj = lines[j] ?? "";
        if (lj.includes('"application/json":')) {
          const [typeText] = captureType(j);
          if (isFreeFormType(typeText)) {
            slots.push({ operation: `${currentMethod.toUpperCase()} ${currentPath}`, kind: "response200" });
          }
          break;
        }
        d += braceDelta(lj);
      }
    }
    depth += braceDelta(raw);
    if (methodDepth >= 0 && depth <= methodDepth) {
      currentMethod = "";
      methodDepth = -1;
    }
  }
  return slots;
}

describe("strict domain schemas 7388 — slice 1 pattern + baseline", () => {
  it("slice-1 files contain zero GenericDomain* references", () => {
    const offenders: string[] = [];
    for (const file of SLICE_1_FILES) {
      const n = countGenericReferences(file);
      if (n > 0) offenders.push(`${file}: ${n}`);
    }
    console.log(`[7388 baseline] GenericDomain references in slice-1 files: ${offenders.length === 0 ? 0 : offenders.join(", ")}`);
    expect(offenders).toEqual([]);
  });

  it("total GenericDomain* usages do not exceed the slice-1 baseline", () => {
    const perFile = ALL_BRIDGED_FILES.map((f) => [f, countGenericUsages(f)] as const);
    const total = perFile.reduce((sum, [, n]) => sum + n, 0);
    console.log(`[7388 baseline] GenericDomain usages total: ${total} (baseline 192, slice-1 target ${TOTAL_USAGES_AFTER_SLICE_1})`);
    for (const [f, n] of perFile) console.log(`[7388 baseline]   ${f}: ${n}`);
    expect(total).toBeLessThanOrEqual(TOTAL_USAGES_AFTER_SLICE_1);
  });

  it("free-form spec slots: slice-1 operations are strict except documented passthroughs", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const slots = measureFreeFormSlots(specText);
    const slice1Ops = slots.filter((s) => {
      const p = s.operation.split(" ").slice(1).join(" ");
      return (
        p.startsWith("/api/saga/") ||
        p === "/login" ||
        p.startsWith("/auth/") ||
        p.startsWith("/api/v2/sec/public/") ||
        p.startsWith("/api/etrade/") ||
        p.startsWith("/api/social/") ||
        p.startsWith("/slack") ||
        p.startsWith("/nlq/") ||
        p.startsWith("/api/nlq/") ||
        p.startsWith("/api/trading/nlq/") ||
        // The oauth metadata document is authPublicRoutes (slice 1);
        // /.well-known/agent.json is agentsChatRoutes (slice 4).
        p === "/.well-known/oauth-client-id-metadata-document"
      );
    });
    const unexpected = slice1Ops.filter((s) => !PASSTHROUGH_OPERATIONS.has(s.operation));
    console.log(`[7388 baseline] free-form slots total: ${slots.length} (baseline 343, slice-1 target ${TOTAL_FREE_FORM_AFTER_SLICE_1})`);
    console.log(`[7388 baseline] free-form slots in slice-1 operations: ${slice1Ops.length} (${slice1Ops.map((s) => `${s.operation} [${s.kind}]`).join("; ")})`);
    console.log(`[7388 baseline] unexpected free-form slice-1 slots: ${unexpected.length}`);
    expect(slots.length).toBeLessThanOrEqual(TOTAL_FREE_FORM_AFTER_SLICE_1);
    expect(unexpected).toEqual([]);
    // Every remaining slice-1 free-form slot must be a documented passthrough.
    for (const s of slice1Ops) {
      expect(PASSTHROUGH_OPERATIONS.has(s.operation)).toBe(true);
    }
  });
});

describe("strict domain schemas 7388 — slice 2 feeds (marketDataRoutes)", () => {
  it("slice-2 file contains zero GenericDomain* references", () => {
    const offenders: string[] = [];
    for (const file of SLICE_2_FILES) {
      const n = countGenericReferences(file);
      if (n > 0) offenders.push(`${file}: ${n}`);
    }
    console.log(`[7388 slice-2] GenericDomain references in slice-2 files: ${offenders.length === 0 ? 0 : offenders.join(", ")}`);
    expect(offenders).toEqual([]);
  });

  it("total GenericDomain* usages do not exceed the slice-2 baseline", () => {
    const perFile = ALL_BRIDGED_FILES.map((f) => [f, countGenericUsages(f)] as const);
    const total = perFile.reduce((sum, [, n]) => sum + n, 0);
    console.log(`[7388 slice-2] GenericDomain usages total: ${total} (slice-1 target ${TOTAL_USAGES_AFTER_SLICE_1}, slice-2 target ${TOTAL_USAGES_AFTER_SLICE_2})`);
    for (const [f, n] of perFile) console.log(`[7388 slice-2]   ${f}: ${n}`);
    expect(total).toBeLessThanOrEqual(TOTAL_USAGES_AFTER_SLICE_2);
  });

  it("free-form spec slots: slice-2 operations are strict except documented passthroughs", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const slots = measureFreeFormSlots(specText);
    const slice2Ops = slots.filter((s) => {
      const p = s.operation.split(" ").slice(1).join(" ");
      return (
        p.startsWith("/api/market-data/") ||
        p.startsWith("/api/market/") ||
        p.startsWith("/api/foss/") ||
        p.startsWith("/api/reports") ||
        p.startsWith("/api/runs") ||
        p.startsWith("/api/screener/") ||
        p.startsWith("/api/research") ||
        p.startsWith("/api/retrieval/")
      );
    });
    const unexpected = slice2Ops.filter((s) => !PASSTHROUGH_OPERATIONS.has(s.operation));
    console.log(`[7388 slice-2] free-form slots total: ${slots.length} (slice-1 target ${TOTAL_FREE_FORM_AFTER_SLICE_1}, slice-2 target ${TOTAL_FREE_FORM_AFTER_SLICE_2})`);
    console.log(`[7388 slice-2] free-form slots in slice-2 operations: ${slice2Ops.length} (${slice2Ops.map((s) => `${s.operation} [${s.kind}]`).join("; ")})`);
    console.log(`[7388 slice-2] unexpected free-form slice-2 slots: ${unexpected.length}`);
    expect(slots.length).toBeLessThanOrEqual(TOTAL_FREE_FORM_AFTER_SLICE_2);
    expect(unexpected).toEqual([]);
    for (const s of slice2Ops) {
      expect(PASSTHROUGH_OPERATIONS.has(s.operation)).toBe(true);
    }
  });

  it("slice-2 routes declare path parameters for every {param} route", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    // The generated spec types a declared path parameter as a
    // non-never `path` object on the OPERATION's parameters (the
    // path-level parameters block stays `path?: never` — that is
    // openapi-typescript's shape when the operations declare their
    // own). Every {param} path in the slice-2 area must carry a real
    // declaration on its operation.
    const paramPaths: Array<[string, string, string[]]> = [
      ["/api/reports/{id}", "get", ["id: string"]],
      // #7838: the legacy presets route retired; the v2 screener
      // door carries the same {id} delete operation.
      ["/api/v2/screener/presets/{id}", "delete", ["id: string"]],
      ["/api/research/runs/{runId}/stages", "get", ["runId: string"]],
      ["/api/research/runs/{runId}/stages/{stageId}", "post", ["runId: string", "stageId: string"]],
    ];
    for (const [p, method, params] of paramPaths) {
      const idx = specText.indexOf(`"${p}": {`);
      expect(idx).toBeGreaterThan(-1);
      // #7838: generated v2 doors reference their operation
      // (`delete: operations["api_screener_presets_delete"]`) instead
      // of inlining it; the path-parameter declaration then lives on
      // the named operation. Resolve that reference — the assertion
      // below is unchanged: a real `path: { ... }` declaration with
      // every {param}, never `path?: never`.
      const pathBlock = specText.slice(idx, idx + 800);
      const opRef = pathBlock.match(
        new RegExp(`${method}: operations\\["([^"]+)"\\]`),
      );
      const methodIdx = opRef
        ? specText.indexOf(`    ${opRef[1]}: {`)
        : specText.indexOf(`        ${method}: {`, idx);
      expect(methodIdx).toBeGreaterThan(-1);
      const chunk = specText.slice(methodIdx, methodIdx + 800);
      expect(chunk).toContain("path: {");
      expect(chunk).not.toContain("path?: never");
      for (const param of params) {
        expect(chunk).toContain(param);
      }
    }
  });
});

describe("strict domain schemas 7388 — slice 3 privacy + commercial (privacyUserRoutes, commercialRoutes)", () => {
  it("slice-3 files contain zero GenericDomain* references", () => {
    const offenders: string[] = [];
    for (const file of SLICE_3_FILES) {
      const n = countGenericReferences(file);
      if (n > 0) offenders.push(`${file}: ${n}`);
    }
    console.log(`[7388 slice-3] GenericDomain references in slice-3 files: ${offenders.length === 0 ? 0 : offenders.join(", ")}`);
    expect(offenders).toEqual([]);
  });

  it("total GenericDomain* usages do not exceed the slice-3 baseline", () => {
    const perFile = ALL_BRIDGED_FILES.map((f) => [f, countGenericUsages(f)] as const);
    const total = perFile.reduce((sum, [, n]) => sum + n, 0);
    console.log(`[7388 slice-3] GenericDomain usages total: ${total} (slice-2 target ${TOTAL_USAGES_AFTER_SLICE_2}, slice-3 target ${TOTAL_USAGES_AFTER_SLICE_3})`);
    for (const [f, n] of perFile) console.log(`[7388 slice-3]   ${f}: ${n}`);
    expect(total).toBeLessThanOrEqual(TOTAL_USAGES_AFTER_SLICE_3);
  });

  it("free-form spec slots: slice-3 operations are strict except documented passthroughs", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const slots = measureFreeFormSlots(specText);
    const slice3Ops = slots.filter((s) => {
      const p = s.operation.split(" ").slice(1).join(" ");
      return (
        p === "/api/v2/me" ||
        p === "/api/features" ||
        p.startsWith("/api/user/") ||
        p.startsWith("/api/privacy/") ||
        p.startsWith("/api/qa/") ||
        p.startsWith("/api/memory") ||
        p.startsWith("/api/payments/agentic/commercial/") ||
        p.startsWith("/api/platform/accounts/") ||
        p.startsWith("/api/platform/onboarding/") ||
        p.startsWith("/api/platform-tenants") ||
        p.startsWith("/api/platform-channels") ||
        p.startsWith("/api/admin/platform-users/") ||
        p.startsWith("/api/categories") ||
        p.startsWith("/api/revenue") ||
        p.startsWith("/api/referrals") ||
        p.startsWith("/api/ads") ||
        p.startsWith("/api/external-ads") ||
        p === "/api/payments/webhook" ||
        p === "/payments/webhook" ||
        p === "/api/products/catalog" ||
        p.startsWith("/api/assurance/payment-workflow/")
      );
    });
    const unexpected = slice3Ops.filter((s) => !PASSTHROUGH_OPERATIONS.has(s.operation));
    console.log(`[7388 slice-3] free-form slots total: ${slots.length} (slice-2 target ${TOTAL_FREE_FORM_AFTER_SLICE_2}, slice-3 target ${TOTAL_FREE_FORM_AFTER_SLICE_3})`);
    console.log(`[7388 slice-3] free-form slots in slice-3 operations: ${slice3Ops.length} (${slice3Ops.map((s) => `${s.operation} [${s.kind}]`).join("; ")})`);
    console.log(`[7388 slice-3] unexpected free-form slice-3 slots: ${unexpected.length}`);
    expect(slots.length).toBeLessThanOrEqual(TOTAL_FREE_FORM_AFTER_SLICE_3);
    expect(unexpected).toEqual([]);
    for (const s of slice3Ops) {
      expect(PASSTHROUGH_OPERATIONS.has(s.operation)).toBe(true);
    }
  });

describe("strict domain schemas 7388 — slice 4 agentsChat (agentsChatRoutes)", () => {
  it("slice-4 file contains zero GenericDomain* references", () => {
    const offenders: string[] = [];
    for (const file of SLICE_4_FILES) {
      const n = countGenericReferences(file);
      if (n > 0) offenders.push(`${file}: ${n}`);
    }
    console.log(`[7388 slice-4] GenericDomain references in slice-4 files: ${offenders.length === 0 ? 0 : offenders.join(", ")}`);
    expect(offenders).toEqual([]);
  });

  it("total GenericDomain* usages do not exceed the slice-4 baseline", () => {
    const perFile = ALL_BRIDGED_FILES.map((f) => [f, countGenericUsages(f)] as const);
    const total = perFile.reduce((sum, [, n]) => sum + n, 0);
    console.log(`[7388 slice-4] GenericDomain usages total: ${total} (slice-2 target ${TOTAL_USAGES_AFTER_SLICE_2}, slice-4 target ${TOTAL_USAGES_AFTER_SLICE_4})`);
    for (const [f, n] of perFile) console.log(`[7388 slice-4]   ${f}: ${n}`);
    expect(total).toBeLessThanOrEqual(TOTAL_USAGES_AFTER_SLICE_4);
  });

  it("free-form spec slots: slice-4 operations are strict except documented passthroughs", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const slots = measureFreeFormSlots(specText);
    const slice4Ops = slots.filter((s) => {
      const p = s.operation.split(" ").slice(1).join(" ");
      return (
        p === "/.well-known/agent.json" ||
        p === "/a2a/rpc" ||
        p === "/api/agents/registry" ||
        p === "/api/chat" ||
        p === "/api/nlq" ||
        p === "/api/mcp/servers" ||
        p === "/api/mcp/tools" ||
        p.startsWith("/api/search/") ||
        p.startsWith("/api/enrichment/")
      );
    });
    const unexpected = slice4Ops.filter((s) => !PASSTHROUGH_OPERATIONS.has(s.operation));
    console.log(`[7388 slice-4] free-form slots total: ${slots.length} (slice-2 target ${TOTAL_FREE_FORM_AFTER_SLICE_2}, slice-4 target ${TOTAL_FREE_FORM_AFTER_SLICE_4})`);
    console.log(`[7388 slice-4] free-form slots in slice-4 operations: ${slice4Ops.length} (${slice4Ops.map((s) => `${s.operation} [${s.kind}]`).join("; ")})`);
    console.log(`[7388 slice-4] unexpected free-form slice-4 slots: ${unexpected.length}`);
    expect(slots.length).toBeLessThanOrEqual(TOTAL_FREE_FORM_AFTER_SLICE_4);
    expect(unexpected).toEqual([]);
    for (const s of slice4Ops) {
      expect(PASSTHROUGH_OPERATIONS.has(s.operation)).toBe(true);
    }
  });

  it("slice-3 routes declare path parameters for every {param} route", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    // Same openapi-typescript shape as the slice-2 test: a declared
    // path parameter types as a non-never `path` object on the
    // operation's parameters. All 15 parameterized slice-3 routes —
    // 9 commercial catalog routes + 6 platform catalog routes —
    // derive requestParams from the catalog's own `params`.
    const paramPaths: Array<[string, string, string[]]> = [
      ["/api/payments/agentic/commercial/subscriptions/{subscriptionId}/move", "post", ["subscriptionId: string"]],
      ["/api/payments/agentic/commercial/accounts/{userId}/segment", "post", ["userId: string"]],
      ["/api/payments/agentic/commercial/products/{productId}/rank", "post", ["productId: string"]],
      ["/api/payments/agentic/commercial/products/{productId}/versions", "get", ["productId: string"]],
      ["/api/payments/agentic/commercial/products/{productId}/versions/{versionId}/approve", "post", ["productId: string", "versionId: string"]],
      ["/api/payments/agentic/commercial/products/{productId}/versions/{versionId}/deactivate", "post", ["productId: string", "versionId: string"]],
      ["/api/payments/agentic/commercial/products/{productId}/bulk-move", "post", ["productId: string"]],
      ["/api/payments/agentic/commercial/products/{productId}/bulk-moves", "get", ["productId: string"]],
      ["/api/payments/agentic/commercial/products/{productId}/bulk-moves/{bulkMoveId}", "get", ["productId: string", "bulkMoveId: string"]],
      ["/api/platform-tenants/{tenantId}", "get", ["tenantId: string"]],
      ["/api/platform-tenants/{tenantId}/settings", "patch", ["tenantId: string"]],
      ["/api/platform-channels/{tenantId}", "get", ["tenantId: string"]],
      ["/api/platform-channels/{tenantId}/channels", "patch", ["tenantId: string"]],
      ["/api/platform-channels/{tenantId}/slack-channel", "get", ["tenantId: string"]],
      ["/api/platform-channels/{tenantId}/webhook-url", "get", ["tenantId: string"]],
    ];
    for (const [p, method, params] of paramPaths) {
      const idx = specText.indexOf(`"${p}": {`);
      expect(idx).toBeGreaterThan(-1);
      const methodIdx = specText.indexOf(`        ${method}: {`, idx);
      expect(methodIdx).toBeGreaterThan(-1);
      const chunk = specText.slice(methodIdx, methodIdx + 800);
      expect(chunk).toContain("path: {");
      expect(chunk).not.toContain("path?: never");
      for (const param of params) {
        expect(chunk).toContain(param);
      }
    }
  });
});

  it("slice-4 routes declare path parameters for every {param} route", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    // Same shape as the slice-2 path-params test: the generated spec
    // types a declared path parameter as a non-never `path` object on
    // the operation's parameters.
    const paramPaths: Array<[string, string, string[]]> = [
      ["/api/enrichment/runs/{id}", "get", ["id: string"]],
    ];
    for (const [p, method, params] of paramPaths) {
      const idx = specText.indexOf(`"${p}": {`);
      expect(idx).toBeGreaterThan(-1);
      const methodIdx = specText.indexOf(`        ${method}: {`, idx);
      expect(methodIdx).toBeGreaterThan(-1);
      const chunk = specText.slice(methodIdx, methodIdx + 800);
      expect(chunk).toContain("path: {");
      expect(chunk).not.toContain("path?: never");
      for (const param of params) {
        expect(chunk).toContain(param);
      }
    }
  });
});

describe("strict domain schemas 7388 — slice 5 ops + trading (opsRoutes, tradingRoutes)", () => {
  it("slice-5 files contain zero GenericDomain* references", () => {
    const offenders: string[] = [];
    for (const file of SLICE_5_FILES) {
      const n = countGenericReferences(file);
      if (n > 0) offenders.push(`${file}: ${n}`);
    }
    console.log(`[7388 slice-5] GenericDomain references in slice-5 files: ${offenders.length === 0 ? 0 : offenders.join(", ")}`);
    expect(offenders).toEqual([]);
  });

  it("total GenericDomain* usages do not exceed the slice-5 baseline", () => {
    const perFile = ALL_BRIDGED_FILES.map((f) => [f, countGenericUsages(f)] as const);
    const total = perFile.reduce((sum, [, n]) => sum + n, 0);
    console.log(`[7388 slice-5] GenericDomain usages total: ${total} (slice-3 target ${TOTAL_USAGES_AFTER_SLICE_3}, slice-5 target ${TOTAL_USAGES_AFTER_SLICE_5})`);
    for (const [f, n] of perFile) console.log(`[7388 slice-5]   ${f}: ${n}`);
    expect(total).toBeLessThanOrEqual(TOTAL_USAGES_AFTER_SLICE_5);
  });

  it("free-form spec slots: slice-5 operations are strict except documented passthroughs", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const slots = measureFreeFormSlots(specText);
    const slice5Ops = slots.filter((s) => {
      const p = s.operation.split(" ").slice(1).join(" ");
      return (
        p === "/health" ||
        p === "/api/health" ||
        p === "/api/platform/nav-availability" ||
        p.startsWith("/api/telemetry/") ||
        p.startsWith("/api/otel/") ||
        p === "/api/audit/history" ||
        p === "/api/ids/resolve" ||
        p.startsWith("/api/schema/") ||
        p === "/api/admin/tenants" ||
        p === "/api/maintenance/kv-wipe" ||
        p === "/api/ops/usage-events-reconcile" ||
        p.startsWith("/api/browser/") ||
        p.startsWith("/browser/") ||
        p === "/api/v2/sec/api-keys" ||
        p.startsWith("/api/broker/") ||
        (p.startsWith("/api/trading/") && !p.startsWith("/api/trading/nlq/")) ||
        p === "/trading/options/catalog" ||
        p === "/trading/options/config" ||
        p === "/api/watchlists" ||
        p.startsWith("/api/options/") ||
        p === "/api/integrations" ||
        p === "/api/environment" ||
        p === "/trade/approve" ||
        p === "/api/ledger/runs" ||
        p === "/clear" ||
        p === "/reset" ||
        p === "/api/clear" ||
        p === "/api/reset"
      );
    });
    const unexpected = slice5Ops.filter((s) => !PASSTHROUGH_OPERATIONS.has(s.operation));
    console.log(`[7388 slice-5] free-form slots total: ${slots.length} (slice-3 target ${TOTAL_FREE_FORM_AFTER_SLICE_3}, slice-5 target ${TOTAL_FREE_FORM_AFTER_SLICE_5})`);
    console.log(`[7388 slice-5] free-form slots in slice-5 operations: ${slice5Ops.length} (${slice5Ops.map((s) => `${s.operation} [${s.kind}]`).join("; ")})`);
    console.log(`[7388 slice-5] unexpected free-form slice-5 slots: ${unexpected.length}`);
    expect(slots.length).toBeLessThanOrEqual(TOTAL_FREE_FORM_AFTER_SLICE_5);
    expect(unexpected).toEqual([]);
    for (const s of slice5Ops) {
      expect(PASSTHROUGH_OPERATIONS.has(s.operation)).toBe(true);
    }
  });

  it("slice-5 routes declare path parameters for every {param} route", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    // Same openapi-typescript shape as the slice-2 test: a declared
    // path parameter types as a non-never `path` object on the
    // operation's parameters. The connect route carries {broker} on
    // both its GET (status read) and POST (credential submit);
    // disconnect carries {broker} on POST; decide carries {id}.
    const paramPaths: Array<[string, string, string[]]> = [
      ["/api/broker/connect/{broker}", "get", ["broker: string"]],
      ["/api/broker/connect/{broker}", "post", ["broker: string"]],
      ["/api/broker/disconnect/{broker}", "post", ["broker: string"]],
      ["/api/telemetry/decisions/{id}/decide", "post", ["id: string"]],
    ];
    for (const [p, method, params] of paramPaths) {
      const idx = specText.indexOf(`"${p}": {`);
      expect(idx).toBeGreaterThan(-1);
      const methodIdx = specText.indexOf(`        ${method}: {`, idx);
      expect(methodIdx).toBeGreaterThan(-1);
      const chunk = specText.slice(methodIdx, methodIdx + 800);
      expect(chunk).toContain("path: {");
      expect(chunk).not.toContain("path?: never");
      for (const param of params) {
        expect(chunk).toContain(param);
      }
    }
  });
});
describe("strict domain schemas 7388 — slice 6 schedules + runs (schedulesRunsRoutes)", () => {
  it("slice-6 file contains zero GenericDomain* references", () => {
    const offenders: string[] = [];
    for (const file of SLICE_6_FILES) {
      const n = countGenericReferences(file);
      if (n > 0) offenders.push(`${file}: ${n}`);
    }
    console.log(`[7388 slice-6] GenericDomain references in slice-6 files: ${offenders.length === 0 ? 0 : offenders.join(", ")}`);
    expect(offenders).toEqual([]);
  });

  it("total GenericDomain* usages do not exceed the slice-6 baseline", () => {
    const perFile = ALL_BRIDGED_FILES.map((f) => [f, countGenericUsages(f)] as const);
    const total = perFile.reduce((sum, [, n]) => sum + n, 0);
    console.log(`[7388 slice-6] GenericDomain usages total: ${total} (slice-4 target ${TOTAL_USAGES_AFTER_SLICE_4}, slice-6 target ${TOTAL_USAGES_AFTER_SLICE_6})`);
    for (const [f, n] of perFile) console.log(`[7388 slice-6]   ${f}: ${n}`);
    expect(total).toBeLessThanOrEqual(TOTAL_USAGES_AFTER_SLICE_6);
  });

  it("free-form spec slots: slice-6 operations are strict except documented passthroughs", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const slots = measureFreeFormSlots(specText);
    const slice6Ops = slots.filter((s) => {
      const p = s.operation.split(" ").slice(1).join(" ");
      return (
        p.startsWith("/api/schedule/") ||
        p.startsWith("/api/schedules") ||
        p.startsWith("/api/jobs") ||
        p.startsWith("/api/chains/") ||
        p === "/api/traces" ||
        p.startsWith("/api/retention/") ||
        p === "/api/workflow-runs"
      );
    });
    const unexpected = slice6Ops.filter((s) => !PASSTHROUGH_OPERATIONS.has(s.operation));
    console.log(`[7388 slice-6] free-form slots total: ${slots.length} (slice-4 target ${TOTAL_FREE_FORM_AFTER_SLICE_4}, slice-6 target ${TOTAL_FREE_FORM_AFTER_SLICE_6})`);
    console.log(`[7388 slice-6] free-form slots in slice-6 operations: ${slice6Ops.length} (${slice6Ops.map((s) => `${s.operation} [${s.kind}]`).join("; ")})`);
    console.log(`[7388 slice-6] unexpected free-form slice-6 slots: ${unexpected.length}`);
    expect(slots.length).toBeLessThanOrEqual(TOTAL_FREE_FORM_AFTER_SLICE_6);
    expect(unexpected).toEqual([]);
    // No slice-6 operation is a documented passthrough: every one
    // of the 45 (36 declared + 9 verified corrections) carries a
    // strict per-field response, and every body-reading route a
    // strict per-field request body.
    for (const s of slice6Ops) {
      expect(PASSTHROUGH_OPERATIONS.has(s.operation)).toBe(true);
    }
  });

  it("slice-6 routes declare path parameters for every {param} route", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    // Same openapi-typescript shape as the slice-2/3 tests: a
    // declared path parameter types as a non-never `path` object on
    // the operation's parameters.
    const paramPaths: Array<[string, string, string[]]> = [
      ["/api/schedule/goals/approvals/{id}/approve", "post", ["id: string"]],
      ["/api/schedule/goals/approvals/{id}/reject", "post", ["id: string"]],
      ["/api/schedule/goals/{id}/enabled", "post", ["id: string"]],
      ["/api/schedule/goals/{id}/trigger", "post", ["id: string"]],
      ["/api/schedule/goals/{id}", "delete", ["id: string"]],
      ["/api/schedules/approvals/{id}/approve", "post", ["id: string"]],
      ["/api/schedules/approvals/{id}/reject", "post", ["id: string"]],
      ["/api/schedules/{id}", "get", ["id: string"]],
      ["/api/schedules/{id}", "put", ["id: string"]],
      ["/api/schedules/{id}", "delete", ["id: string"]],
      ["/api/schedules/{id}/pause", "post", ["id: string"]],
      ["/api/schedules/{id}/resume", "post", ["id: string"]],
      ["/api/schedules/{id}/trigger", "post", ["id: string"]],
      ["/api/jobs/{jobId}", "get", ["jobId: string"]],
    ];
    for (const [p, method, params] of paramPaths) {
      const idx = specText.indexOf(`"${p}": {`);
      expect(idx).toBeGreaterThan(-1);
      const methodIdx = specText.indexOf(`        ${method}: {`, idx);
      expect(methodIdx).toBeGreaterThan(-1);
      const chunk = specText.slice(methodIdx, methodIdx + 800);
      expect(chunk).toContain("path: {");
      expect(chunk).not.toContain("path?: never");
      for (const param of params) {
        expect(chunk).toContain(param);
      }
    }
  });
});


describe("strict domain schemas 7388 — slice 7 iaaa (iaaaRoutes)", () => {
  it("slice-7 file contains zero GenericDomain* references", () => {
    const offenders: string[] = [];
    for (const file of SLICE_7_FILES) {
      const n = countGenericReferences(file);
      if (n > 0) offenders.push(`${file}: ${n}`);
    }
    console.log(`[7388 slice-7] GenericDomain references in slice-7 files: ${offenders.length === 0 ? 0 : offenders.join(", ")}`);
    expect(offenders).toEqual([]);
  });

  it("total GenericDomain* usages do not exceed the slice-7 baseline", () => {
    const perFile = ALL_BRIDGED_FILES.map((f) => [f, countGenericUsages(f)] as const);
    const total = perFile.reduce((sum, [, n]) => sum + n, 0);
    console.log(`[7388 slice-7] GenericDomain usages total: ${total} (slice-4 target ${TOTAL_USAGES_AFTER_SLICE_4}, slice-7 target ${TOTAL_USAGES_AFTER_SLICE_7})`);
    for (const [f, n] of perFile) console.log(`[7388 slice-7]   ${f}: ${n}`);
    expect(total).toBeLessThanOrEqual(TOTAL_USAGES_AFTER_SLICE_7);
  });

  it("free-form spec slots: slice-7 operations are strict except documented passthroughs", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const slots = measureFreeFormSlots(specText);
    const slice7Ops = slots.filter((s) => {
      const p = s.operation.split(" ").slice(1).join(" ");
      return (
        p.startsWith("/api/v2/sec/iaaa/") ||
        p === "/api/v2/sec/governance/seed-halt" ||
        p.startsWith("/api/security/") ||
        p.startsWith("/api/v2/sec/admin/service-user")
      );
    });
    const unexpected = slice7Ops.filter((s) => !PASSTHROUGH_OPERATIONS.has(s.operation));
    console.log(`[7388 slice-7] free-form slots total: ${slots.length} (slice-4 target ${TOTAL_FREE_FORM_AFTER_SLICE_4}, slice-7 target ${TOTAL_FREE_FORM_AFTER_SLICE_7})`);
    console.log(`[7388 slice-7] free-form slots in slice-7 operations: ${slice7Ops.length} (${slice7Ops.map((s) => `${s.operation} [${s.kind}]`).join("; ")})`);
    console.log(`[7388 slice-7] unexpected free-form slice-7 slots: ${unexpected.length}`);
    expect(slots.length).toBeLessThanOrEqual(TOTAL_FREE_FORM_AFTER_SLICE_7);
    expect(unexpected).toEqual([]);
    for (const s of slice7Ops) {
      expect(PASSTHROUGH_OPERATIONS.has(s.operation)).toBe(true);
    }
  });

  it("slice-7 routes declare query parameters for every query-param route", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    // Same openapi-typescript shape as the path-params tests: a
    // declared query parameter types as a non-never `query` object
    // on the operation's parameters. All four query-param slice-7
    // routes declare requestQuery; the {param} count in this area
    // is zero, so there is no path-params test here.
    const queryPaths: Array<[string, string, string[]]> = [
      ["/api/v2/sec/iaaa/role-grants", "get", ["review?: string"]],
      ["/api/v2/sec/iaaa/quota-usage", "get", ["userLogin?: string", "tenantId?: string"]],
      ["/api/v2/sec/iaaa/identity/lookup", "get", ["attribute?: string", "value?: string", "tenantId?: string"]],
      ["/api/v2/sec/iaaa/identity/profile", "get", ["internalUserId?: string", "tenantId?: string"]],
    ];
    for (const [p, method, params] of queryPaths) {
      const idx = specText.indexOf(`"${p}": {`);
      expect(idx).toBeGreaterThan(-1);
      // #7877: sec operations carry api_sec_* operationIds, so the
      // path entry references operations["api_sec_..."] and the
      // parameter block lives in the operations interface.
      const ref = specText
        .slice(idx, idx + 600)
        .match(new RegExp(`${method}: operations\\["([^"]+)"\\]`));
      expect(ref).not.toBeNull();
      const methodIdx = specText.indexOf(`    ${ref![1]}: {`);
      expect(methodIdx).toBeGreaterThan(-1);
      const chunk = specText.slice(methodIdx, methodIdx + 1200);
      expect(chunk).toContain("query?: {");
      expect(chunk).not.toContain("query?: never");
      for (const param of params) {
        expect(chunk).toContain(param);
      }
    }
  });
});

describe("strict domain schemas 7388 — #7523 data providers (dataProvidersRoutes)", () => {
  it("#7523 file contains zero GenericDomain* references", () => {
    const offenders: string[] = [];
    for (const file of FEED_7523_FILES) {
      const n = countGenericReferences(file);
      if (n > 0) offenders.push(`${file}: ${n}`);
    }
    console.log(`[7388 7523] GenericDomain references in #7523 files: ${offenders.length === 0 ? 0 : offenders.join(", ")}`);
    expect(offenders).toEqual([]);
  });

  it("total GenericDomain* usages do not exceed the #7523 baseline", () => {
    const perFile = ALL_BRIDGED_FILES.map((f) => [f, countGenericUsages(f)] as const);
    const total = perFile.reduce((sum, [, n]) => sum + n, 0);
    console.log(`[7388 7523] GenericDomain usages total: ${total} (slice-4 target ${TOTAL_USAGES_AFTER_SLICE_4}, #7523 target ${TOTAL_USAGES_AFTER_7523})`);
    for (const [f, n] of perFile) console.log(`[7388 7523]   ${f}: ${n}`);
    expect(total).toBeLessThanOrEqual(TOTAL_USAGES_AFTER_7523);
  });

  it("free-form spec slots: #7523 operations are strict except documented passthroughs", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const slots = measureFreeFormSlots(specText);
    const slice5Ops = slots.filter((s) => {
      const p = s.operation.split(" ").slice(1).join(" ");
      return p.startsWith("/api/data-providers");
    });
    const unexpected = slice5Ops.filter((s) => !PASSTHROUGH_OPERATIONS.has(s.operation));
    console.log(`[7388 7523] free-form slots total: ${slots.length} (slice-4 target ${TOTAL_FREE_FORM_AFTER_SLICE_4}, #7523 target ${TOTAL_FREE_FORM_AFTER_7523})`);
    console.log(`[7388 7523] free-form slots in #7523 operations: ${slice5Ops.length} (${slice5Ops.map((s) => `${s.operation} [${s.kind}]`).join("; ")})`);
    console.log(`[7388 7523] unexpected free-form #7523 slots: ${unexpected.length}`);
    expect(slots.length).toBeLessThanOrEqual(TOTAL_FREE_FORM_AFTER_7523);
    expect(unexpected).toEqual([]);
    for (const s of slice5Ops) {
      expect(PASSTHROUGH_OPERATIONS.has(s.operation)).toBe(true);
    }
  });

  it("#7523 routes declare path parameters for every {param} route", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const paramPaths: Array<[string, string, string[]]> = [
      ["/api/data-providers/{id}/feed-run", "post", ["id: string"]],
      ["/api/data-providers/{id}/feed-jobs/{jobId}/{action}", "post", ["id: string", "jobId: string", 'action: "run" | "pause" | "resume" | "cancel" | "retry"']],
      ["/api/data-providers/{id}/feed-artifact", "get", ["id: string"]],
    ];
    for (const [p, method, params] of paramPaths) {
      const idx = specText.indexOf(`"${p}": {`);
      expect(idx).toBeGreaterThan(-1);
      const methodIdx = specText.indexOf(`        ${method}: {`, idx);
      expect(methodIdx).toBeGreaterThan(-1);
      const chunk = specText.slice(methodIdx, methodIdx + 800);
      expect(chunk).toContain("path: {");
      expect(chunk).not.toContain("path?: never");
      for (const param of params) {
        expect(chunk).toContain(param);
      }
    }
  });

  it("#7523: the feed-run 200 body declares no ok/success field (the apiTyped throw contract)", () => {
    // Issue #7523 — the typed client throws on a 200 body carrying
    // `ok: false` / `success: false`; the feed-run 200 body is
    // `{ run, feed }` with no such field, so a failed run (status
    // "failed" + codedError) resolves instead of throwing.
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const pathIdx = specText.indexOf(`"/api/data-providers/{id}/feed-run": {`);
    expect(pathIdx).toBeGreaterThan(-1);
    const nextPathIdx = specText.indexOf(`    "/api/`, pathIdx + 10);
    const block = specText.slice(pathIdx, nextPathIdx === -1 ? undefined : nextPathIdx);
    const okIdx = block.indexOf("200: {");
    expect(okIdx).toBeGreaterThan(-1);
    const body200 = block.slice(okIdx);
    expect(body200).toContain("run: {");
    expect(body200).toContain("feed: {");
    expect(body200).not.toContain("ok?:");
    expect(body200).not.toContain("success?:");
  });

  it("#7523: the seeding trigger is declared strict (no body, exact response fields)", () => {
    const specText = readFileSync(SPEC_FILE, "utf-8");
    const pathIdx = specText.indexOf(`"/api/data-providers/seed": {`);
    expect(pathIdx).toBeGreaterThan(-1);
    const nextPathIdx = specText.indexOf(`    "/api/`, pathIdx + 10);
    const block = specText.slice(pathIdx, nextPathIdx === -1 ? undefined : nextPathIdx);
    expect(block).toContain("runId: string;");
    expect(block).toContain("supraflo-seeding");
    expect(block).toContain("descriptor:");
    // No body is declared: openapi-typescript renders an undeclared
    // body as `requestBody?: never`, never as a body schema.
    expect(block).toContain("requestBody?: never");
  });
});
