/**
 * SupraTap slice D — HTTP adapter for the one gateway operation
 * client port. This is the protocol boundary made concrete: an
 * operation is invoked by its generated name at its gateway path,
 * validated claims travel in a header for the gateway middleware
 * to revalidate, and the credential is supplied per call by a
 * host-bound reference resolver (SupraSec) — never stored here,
 * never in claims, never in code.
 */
import {
  GatewayOperationError,
  type GatewayOperationClient,
  type GatewayOperationRequest,
  type GatewayOperationResult,
} from "../ports/gatewayOperationClient";
import { parseValidatedClaims } from "../ports/validatedClaims";

export interface GatewayHttpClientOptions {
  /** Gateway origin, e.g. the deployed SupraVia base URL. */
  baseUrl: string;
  /**
   * Resolve the bearer credential for this call from the claims'
   * credential reference. Host-bound to SupraSec; optional where
   * the gateway session already authenticates the caller.
   */
  credentialFor?: (
    request: GatewayOperationRequest,
  ) => Promise<string | undefined>;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function substitutePath(request: GatewayOperationRequest): {
  path: string;
  rest: Record<string, unknown>;
} {
  const input =
    request.input && typeof request.input === "object"
      ? { ...(request.input as Record<string, unknown>) }
      : {};
  const path = request.ref.path.replace(/\{([^}]+)\}/g, (_match, name) => {
    const value = input[name];
    if (value === undefined || value === null || value === "") {
      throw new GatewayOperationError(
        "FAILURE_SUPRATAP_OPERATION_INPUT_INVALID",
        request.ref,
        `path parameter ${name} is required`,
      );
    }
    delete input[name];
    return encodeURIComponent(String(value));
  });
  return { path, rest: input };
}

function claimsHeader(request: GatewayOperationRequest): string {
  const claims = parseValidatedClaims(request.claims);
  const json = JSON.stringify(claims);
  // base64url without padding; btoa is available in Workers/browsers.
  return btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function createGatewayOperationHttpClient(
  options: GatewayHttpClientOptions,
): GatewayOperationClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const base = options.baseUrl.replace(/\/$/, "");
  return {
    async invoke<T = unknown>(
      request: GatewayOperationRequest,
    ): Promise<GatewayOperationResult<T>> {
      const { path, rest } = substitutePath(request);
      const isRead =
        request.ref.method === "GET" || request.ref.method === "DELETE";
      const query = isRead
        ? new URLSearchParams(
            Object.entries(rest)
              .filter(([, v]) => v !== undefined)
              .map(([k, v]) => [k, String(v)]),
          ).toString()
        : "";
      const url = `${base}${path}${query ? `?${query}` : ""}`;
      const credential = await options.credentialFor?.(request);
      const controller = new AbortController();
      const timer = setTimeout(
        () => controller.abort(),
        options.timeoutMs ?? 30_000,
      );
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: request.ref.method,
          headers: {
            "content-type": "application/json",
            "x-validated-claims": claimsHeader(request),
            "x-operation-name": request.ref.apiName,
            ...(request.run?.traceId
              ? { "x-trace-id": request.run.traceId }
              : {}),
            ...(credential ? { authorization: `Bearer ${credential}` } : {}),
          },
          body: isRead ? undefined : JSON.stringify(rest),
          signal: controller.signal,
        });
      } catch (error) {
        throw new GatewayOperationError(
          "FAILURE_SUPRATAP_GATEWAY_UNREACHABLE",
          request.ref,
          error instanceof Error ? error.message : String(error),
        );
      } finally {
        clearTimeout(timer);
      }
      const text = await response.text();
      let data: unknown = text;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch {
          data = text;
        }
      }
      if (!response.ok) {
        throw new GatewayOperationError(
          "FAILURE_SUPRATAP_GATEWAY_REFUSED",
          request.ref,
          `gateway returned ${response.status}`,
          response.status,
        );
      }
      return { ref: request.ref, status: response.status, data: data as T };
    },
  };
}
