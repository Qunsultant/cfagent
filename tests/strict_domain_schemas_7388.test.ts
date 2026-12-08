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
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
const ROUTES_DIR = join(ROOT, "src", "api", "v2", "routes");
const SPEC_FILE = join(ROOT, "generated", "openapi", "platformV2.ts");

const SLICE_1_FILES = [
  "sagaRoutes.ts",
  "authPublicRoutes.ts",
  "messagingSocialRoutes.ts",
];

const ALL_BRIDGED_FILES = [
  "agentsChatRoutes.ts",
  "authPublicRoutes.ts",
  "commercialRoutes.ts",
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
  "GET /api/public/callback",
  "GET /auth/public/start",
  "GET /auth/public/callback",
  "GET /auth/etrade/callback",
  "GET /api/social/approval",
  "POST /slack/commands",
  "POST /slack/slash",
  "GET /slack/install",
  "GET /slack/oauth_callback",
]);

/** Total GenericDomain* route-schema usages after slice 1 (192 baseline − 7). */
const TOTAL_USAGES_AFTER_SLICE_1 = 185;

/** Total free-form spec slots after slice 1 (343 baseline − 30). */
const TOTAL_FREE_FORM_AFTER_SLICE_1 = 313;

function countGenericUsages(file: string): number {
  const text = readFileSync(join(ROUTES_DIR, file), "utf-8");
  return text
    .split("\n")
    .filter((line) => /requestBody:\s*GenericDomain|responseSchema:\s*GenericDomain/.test(line))
    .length;
}

function countGenericReferences(file: string): number {
  const text = readFileSync(join(ROUTES_DIR, file), "utf-8");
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
        p.startsWith("/api/public/") ||
        p.startsWith("/api/etrade/") ||
        p.startsWith("/api/social/") ||
        p.startsWith("/slack") ||
        p.startsWith("/nlq/") ||
        p.startsWith("/api/nlq/") ||
        p.startsWith("/api/trading/nlq/") ||
        // The oauth metadata document is authPublicRoutes (slice 1);
        // /.well-known/agent.json is agentsChatRoutes (slice 3).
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
