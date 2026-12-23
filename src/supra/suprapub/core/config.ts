/**
 * Issue #7156 — the SupraReg registry for managed webhook endpoints.
 *
 * The endpoint list is data (`config/webhook-endpoints.json`), read
 * through this one validating reader — the job-catalogue precedent
 * (`src/supra/supratik/config/jobCatalogue.ts`). An endpoint names the Worker secret
 * that verifies it (`secretEnv`); the secret value itself is never
 * registry data. Unknown endpoints, duplicate ids, unregistered event
 * types, and out-of-contract limits refuse by name at read time, so a
 * bad registry can never silently widen ingress.
 */
import raw from "../../../../config/webhook-endpoints.json";

/** The consumer family a verified webhook event is routed to. */
export type WebhookEndpointTargetKind =
  | "stage-event"
  | "schedule-trigger"
  | "agent-door"
  | "record";

export interface WebhookEndpointConfig {
  id: string;
  label: string;
  /** Worker secret name that verifies this endpoint; never a secret value. */
  secretEnv: string;
  /** Registered event types this endpoint may carry. */
  eventTypes: string[];
  target: { kind: WebhookEndpointTargetKind };
  maxBodyBytes: number;
  timestampWindowMs: number;
  replayTtlMs: number;
  throttle: { maxRequests: number; windowMs: number };
}

export interface WebhookEndpointRegistry {
  version: number;
  endpoints: WebhookEndpointConfig[];
}

const TARGET_KINDS: readonly string[] = [
  "stage-event",
  "schedule-trigger",
  "agent-door",
  "record",
];

const ENDPOINT_ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const SECRET_ENV_RE = /^[A-Z][A-Z0-9_]*$/;
const EVENT_TYPE_RE = /^[a-z0-9][a-z0-9._-]*$/;

function fail(field: string, detail: string): never {
  throw new Error(`webhook endpoint registry: ${field} ${detail}`);
}

function positiveInteger(value: unknown, field: string, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0 || value > max) {
    fail(field, `must be a positive integer no greater than ${max}`);
  }
  return value;
}

function validateEndpoint(value: unknown, index: number): WebhookEndpointConfig {
  const field = `endpoints[${index}]`;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail(field, "must be an object");
  }
  const e = value as Record<string, unknown>;
  if (typeof e.id !== "string" || !ENDPOINT_ID_RE.test(e.id)) {
    fail(`${field}.id`, "must be a lowercase slug");
  }
  if (typeof e.label !== "string" || e.label.trim() === "") {
    fail(`${field}.label`, "must be a non-empty string");
  }
  if (typeof e.secretEnv !== "string" || !SECRET_ENV_RE.test(e.secretEnv)) {
    fail(`${field}.secretEnv`, "must name a Worker secret");
  }
  if (!Array.isArray(e.eventTypes) || e.eventTypes.length === 0) {
    fail(`${field}.eventTypes`, "must register at least one event type");
  }
  const eventTypes: string[] = [];
  for (const eventType of e.eventTypes) {
    if (typeof eventType !== "string" || !EVENT_TYPE_RE.test(eventType)) {
      fail(`${field}.eventTypes`, "must contain registered event type names");
    }
    if (eventTypes.includes(eventType)) {
      fail(`${field}.eventTypes`, `duplicates event type "${eventType}"`);
    }
    eventTypes.push(eventType);
  }
  const target = e.target as Record<string, unknown> | null;
  if (!target || typeof target !== "object" || Array.isArray(target) || !TARGET_KINDS.includes(String(target.kind))) {
    fail(`${field}.target.kind`, "must name a registered consumer family");
  }
  const throttle = e.throttle as Record<string, unknown> | null;
  if (!throttle || typeof throttle !== "object" || Array.isArray(throttle)) {
    fail(`${field}.throttle`, "must be an object");
  }
  const timestampWindowMs = positiveInteger(e.timestampWindowMs, `${field}.timestampWindowMs`, 3_600_000);
  const replayTtlMs = positiveInteger(e.replayTtlMs, `${field}.replayTtlMs`, 2_592_000_000);
  if (replayTtlMs < timestampWindowMs) {
    fail(`${field}.replayTtlMs`, "must cover the timestamp window");
  }
  return {
    id: e.id,
    label: e.label,
    secretEnv: e.secretEnv,
    eventTypes,
    target: { kind: target.kind as WebhookEndpointTargetKind },
    maxBodyBytes: positiveInteger(e.maxBodyBytes, `${field}.maxBodyBytes`, 128_000),
    timestampWindowMs,
    replayTtlMs,
    throttle: {
      maxRequests: positiveInteger(throttle.maxRequests, `${field}.throttle.maxRequests`, 10_000),
      windowMs: positiveInteger(throttle.windowMs, `${field}.throttle.windowMs`, 3_600_000),
    },
  };
}

/** Validate a registry value; throws naming the offending field. */
export function validateWebhookEndpointRegistry(value: unknown): WebhookEndpointRegistry {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    fail("registry", "must be an object");
  }
  const registry = value as Record<string, unknown>;
  if (registry.version !== 1) fail("version", "must be 1");
  if (!Array.isArray(registry.endpoints)) fail("endpoints", "must be an array");
  const endpoints = registry.endpoints.map(validateEndpoint);
  const seen = new Set<string>();
  for (const endpoint of endpoints) {
    if (seen.has(endpoint.id)) fail("endpoints", `duplicates endpoint id "${endpoint.id}"`);
    seen.add(endpoint.id);
  }
  return { version: 1, endpoints };
}

let fileRegistry: WebhookEndpointRegistry | null = null;

/** The registered endpoints, validated on first read. */
export function readWebhookEndpoints(): WebhookEndpointConfig[] {
  if (!fileRegistry) fileRegistry = validateWebhookEndpointRegistry(raw);
  return fileRegistry.endpoints;
}

/** Resolve one endpoint by id; unknown ids resolve to null, never a guess. */
export function resolveWebhookEndpoint(id: string): WebhookEndpointConfig | null {
  return readWebhookEndpoints().find((endpoint) => endpoint.id === id) ?? null;
}

/**
 * Resolve an endpoint's verification secret from the Worker env.
 * A missing or blank secret is unconfigured — verification fails
 * closed (#140), never permissive.
 */
export function resolveWebhookEndpointSecret(
  endpoint: WebhookEndpointConfig,
  env: Record<string, unknown>,
): string | undefined {
  const value = env[endpoint.secretEnv];
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}
