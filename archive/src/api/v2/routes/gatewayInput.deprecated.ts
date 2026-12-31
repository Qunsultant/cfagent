/**
 * @deprecated Superseded by the gateway input transport in the
 * SupraVia home (#8769). Archived path-mirrored, content preserved.
 * superseded-by: src/supra/supravia/gateway/readGatewayInput.ts
 */
export type GatewayInputResult =
  { ok: true; input: Record<string, unknown> } | { ok: false; error: string };
const coerce = (v: string): unknown =>
  v === "true"
    ? true
    : v === "false"
      ? false
      : /^-?\d+(\.\d+)?$/.test(v)
        ? Number(v)
        : v.startsWith("{") || v.startsWith("[")
          ? JSON.parse(v)
          : v;
export async function readGatewayInput(req: {
  method: string;
  url: string;
  text(): Promise<string>;
}): Promise<GatewayInputResult> {
  const method = req.method.toLowerCase();
  if (method === "post" || method === "put" || method === "patch") {
    const text = await req.text();
    if (text.trim() === "") return { ok: true, input: {} };
    try {
      const parsed: unknown = JSON.parse(text);
      return parsed && typeof parsed === "object" && Array.isArray(parsed) === false
        ? { ok: true, input: parsed as Record<string, unknown> }
        : { ok: false, error: "Request body must be a JSON object." };
    } catch {
      return { ok: false, error: "Request body is not valid JSON." };
    }
  }
  const input: Record<string, unknown> = {};
  try {
    for (const [k, v] of new URL(req.url).searchParams) {
      const value = coerce(v);
      input[k] =
        k in input
          ? [...(Array.isArray(input[k]) ? (input[k] as unknown[]) : [input[k]]), value]
          : value;
    }
  } catch {
    return { ok: false, error: "Query parameters are not valid." };
  }
  return { ok: true, input };
}
