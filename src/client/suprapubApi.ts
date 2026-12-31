/**
 * Client for the SupraPub gateway (#7889, program #7579 slice D;
 * originally #7858 slice 6).
 *
 * The generated surface is schema-driven: it reads the gateway catalogue
 * (GET /api/v2/pub/gateway), whose operations each carry the
 * input JSON Schema derived server-side from the registry Zod
 * schema, renders the SupraExp generated section per operation
 * (@supra/exp GeneratedFormSection), and invokes it through its
 * catalogue REST path. There is no per-operation client code
 * and no hand-shaped send/descriptor helper — a new registry
 * operation is operable here with zero client change.
 *
 * The catalogue read goes through the typed platform client
 * (#7390) and its shape derives from the generated OpenAPI
 * paths. Invocation is necessarily dynamic (the path comes
 * from the catalogue), so it uses same-origin fetch with the
 * session cookie; the gateway re-validates input with its strict
 * schema and enforces caller auth/scope/feature gates — a
 * refusal is shown verbatim, never masked as success.
 */
import { platformApiClient, type GeneratedPlatformPaths } from "./v2/apiClient";

type Json200<Path extends keyof GeneratedPlatformPaths> =
  GeneratedPlatformPaths[Path] extends {
    get: { responses: { 200: { content: { "application/json": infer Body } } } };
  }
    ? Body
    : never;

export type SupraPubGatewayCatalogue = Json200<"/api/v2/pub/gateway">;
export type SupraPubGateway = SupraPubGatewayCatalogue["gateway"][number];
export type SupraPubCatalogueOperation =
  SupraPubGatewayCatalogue["operations"][number];

/** A failed gateway call, carrying the HTTP status so callers can
 *  tell unauthenticated (401) from every other failure. */
export class SupraPubApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SupraPubApiError";
    this.status = status;
  }
}

export function isSupraPubUnauthenticated(err: unknown): boolean {
  return err instanceof SupraPubApiError && err.status === 401;
}

export async function fetchSupraPubGatewayCatalogue(): Promise<SupraPubGatewayCatalogue> {
  const { data, error, response } = await platformApiClient.GET("/api/v2/pub/gateway");
  if (!response.ok) {
    const failure = error as { error?: string } | undefined;
    throw new SupraPubApiError(
      response.status,
      failure?.error ||
        (response.status === 401
          ? "Authentication required."
          : `Request failed (${response.status})`),
    );
  }
  if (
    !data ||
    !Array.isArray(data.channels) ||
    !Array.isArray(data.gateway) ||
    !Array.isArray(data.operations)
  ) {
    throw new SupraPubApiError(0, "Unexpected SupraPub gateway catalogue response.");
  }
  return data;
}

/**
 * Invoke one catalogue operation with values coerced from its
 * generated form. Query-input operations encode values in the
 * query string; body operations POST JSON. Resolves with the
 * server-confirmed result body; any refusal (auth, scope,
 * feature gate, validation, HMAC ingress) throws
 * SupraPubApiError with the server's message.
 */
export async function invokeSupraPubOperation(
  operation: Pick<
    SupraPubCatalogueOperation,
    "name" | "method" | "path" | "inputLocation"
  >,
  values: Record<string, unknown>,
): Promise<unknown> {
  let url = operation.path;
  const init: RequestInit = {
    method: operation.method.toUpperCase(),
    headers: { Accept: "application/json" },
  };
  if (operation.inputLocation === "query") {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(values)) {
      params.set(
        key,
        typeof value === "object" && value !== null
          ? JSON.stringify(value)
          : String(value),
      );
    }
    const query = params.toString();
    if (query) url = `${url}?${query}`;
  } else if (operation.inputLocation === "body") {
    init.headers = {
      ...init.headers,
      "Content-Type": "application/json",
    };
    init.body = JSON.stringify(values);
  }
  const response = await fetch(url, init);
  const body = (await response.json().catch(() => null)) as
    | { error?: string }
    | null;
  if (!response.ok) {
    throw new SupraPubApiError(
      response.status,
      body?.error ||
        (response.status === 401
          ? "Authentication required."
          : `${operation.name} failed (${response.status})`),
    );
  }
  return body;
}
