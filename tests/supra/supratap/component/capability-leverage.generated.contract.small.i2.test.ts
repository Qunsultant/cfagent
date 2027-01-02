/**
 * Generated mirrored contract (#8621): cases generated from the
 * consumed operation refs and the leverage disposition table in
 * docs/architecture/solution/supratap-solution.md — generated
 * catalogue parity per ref, disposition completeness per row,
 * protocol-only import scan, claims fail-closed, execution
 * sequence, breaker refusal, HTTP adapter contract, and the
 * wired claims consumer in the feed-run handler.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  SUPRATAP_CONSUMED_OPERATION_REFS,
  createSupraTapCapabilityClients,
  executeLeveragedOperation,
} from "../../../../src/supra/supratap/core/capabilityLeverage";
import { createGatewayOperationHttpClient } from "../../../../src/supra/supratap/adapters/gatewayOperationHttpClient";
import {
  parseValidatedClaims,
  validatedClaimsFromContext,
  type ValidatedClaims,
} from "../../../../src/supra/supratap/ports/validatedClaims";
import { GENERATED_OPERATION_DOORS } from "../../../../src/supra/suprareg/operations.generated";

const claims: ValidatedClaims = parseValidatedClaims({
  version: 1,
  tenantId: "tenant-1",
  principalId: "principal-1",
  principalType: "service",
  actingLogin: "operator",
  serviceId: "supratap",
  environment: { name: "default" },
  providerId: "yahoo",
});

const root = new URL("../../../..", import.meta.url).pathname;

describe("SupraTap slice D capability leverage", () => {
  it("consumed generated operations exist in the SupraReg generated catalogue", () => {
    for (const group of [
      SUPRATAP_CONSUMED_OPERATION_REFS.supraflo,
      SUPRATAP_CONSUMED_OPERATION_REFS.supratik,
    ]) {
      for (const ref of Object.values(group)) {
        const door = GENERATED_OPERATION_DOORS.find(
          (d) => d.api.name === ref.apiName,
        );
        expect(door, ref.apiName).toBeTruthy();
        expect(door?.mcp.name).toBe(ref.mcpName);
        expect(door?.api.path).toBe(ref.path);
        expect(door?.api.method).toBe(ref.method);
      }
    }
  });

  it("served legacy surfaces are recorded verbatim, never claimed generated", () => {
    expect(SUPRATAP_CONSUMED_OPERATION_REFS.supraset.getSetting.generated).toBe(
      false,
    );
    expect(SUPRATAP_CONSUMED_OPERATION_REFS.supraset.getSetting.apiName).toBe(
      "set_get_setting",
    );
    expect(SUPRATAP_CONSUMED_OPERATION_REFS.supralin.recordAuditEvent.apiName).toBe(
      "lin_record_audit_event",
    );
    // SupraSec halt read is served but not yet in the generated
    // catalogue: recorded verbatim, never claimed generated.
    expect(SUPRATAP_CONSUMED_OPERATION_REFS.suprasec.governedHaltRead.generated).toBe(
      false,
    );
    expect(SUPRATAP_CONSUMED_OPERATION_REFS.suprasec.governedHaltRead.apiName).toBe(
      "api_sec_get_governed_halt",
    );
  });

  it("solution disposition table dispositions every leveraged capability exactly once", () => {
    const solution = readFileSync(
      `${root}docs/architecture/solution/supratap-solution.md`,
      "utf8",
    );
    const rows = [
      ...solution.matchAll(
        /^\| (Supra\w+) \| (consumed-operation|hook-port|not-consumed-boundary) \|/gm,
      ),
    ].map((m) => ({ capability: m[1], disposition: m[2] }));
    const names = rows.map((r) => r.capability);
    expect(new Set(names).size).toBe(names.length);
    for (const expected of [
      "SupraSet",
      "SupraReg",
      "SupraFlo",
      "SupraTik",
      "SupraBrk",
      "SupraObs",
      "SupraQue",
      "SupraRec",
      "SupraLin",
      "SupraPre",
      "SupraAud",
      "SupraIVV",
      "SupraExp",
      "SupraVia",
      "SupraOps",
      "SupraSec",
      "SupraWho",
    ]) {
      expect(names).toContain(expected);
    }
    // Brk/Obs homes are not on main: hook ports, not duplicated.
    for (const name of ["SupraBrk", "SupraObs"]) {
      expect(rows.find((r) => r.capability === name)?.disposition).toBe(
        "hook-port",
      );
    }
    // No hand registry in code: disposition lives in the solution doc.
    expect(
      readFileSync(
        `${root}src/supra/supratap/core/capabilityLeverage.ts`,
        "utf8",
      ),
    ).not.toContain("CAPABILITY_LEVERAGE_REGISTRY");
  });

  it("claims consumer is wired in the feed-run handler outside the home", () => {
    const handler = readFileSync(
      `${root}src/server/routes/handlers/dataProviders.ts`,
      "utf8",
    );
    expect(handler).toContain("validatedClaimsForFeedRun(def");
    expect(handler).toContain("FAILURE_SUPRATAP_CLAIMS_INVALID");
  });

  it("leverage modules import no other capability (protocol-only)", () => {
    for (const path of [
      "src/supra/supratap/ports/validatedClaims.ts",
      "src/supra/supratap/ports/gatewayOperationClient.ts",
      "src/supra/supratap/core/capabilityLeverage.ts",
      "src/supra/supratap/core/leverageHooks.ts",
      "src/supra/supratap/adapters/gatewayOperationHttpClient.ts",
    ]) {
      const source = readFileSync(`${root}${path}`, "utf8");
      const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map(
        (m) => m[1],
      );
      for (const specifier of imports) {
        expect(specifier.startsWith("@supra/"), `${path}: ${specifier}`).toBe(
          false,
        );
        expect(specifier.includes("supra"), `${path}: ${specifier}`).toBe(
          false,
        );
      }
    }
  });

  it("claims validation fails closed on expiry and unknown fields", () => {
    expect(() =>
      parseValidatedClaims(
        { ...claims, expiresAt: "2020-01-01T00:00:00.000Z" },
        new Date("2026-01-01T00:00:00.000Z"),
      ),
    ).toThrow(/FAILURE_SUPRATAP_CLAIMS_INVALID/);
    expect(() => parseValidatedClaims({ ...claims, secret: "nope" })).toThrow(
      /FAILURE_SUPRATAP_CLAIMS_INVALID/,
    );
  });

  it("claims derive from a stable context shape without importing its owner", () => {
    const derived = validatedClaimsFromContext(
      {
        version: 1,
        identity: {
          tenantId: "t",
          principalId: "p",
          principalType: "user",
          userLogin: "operator",
        },
        environment: { name: "default" },
        brokers: [
          {
            brokerId: "alpaca",
            mode: "paper",
            assetType: "equity",
            accountType: "margin",
            accountId: "acct-1",
          },
        ],
        providers: [{ providerId: "yahoo" }],
        delivery: { channels: [{ channelId: "email" }] },
      },
      { providerId: "yahoo" },
    );
    expect(derived.actingLogin).toBe("operator");
    expect(derived.broker?.accountRef).toBe("acct-1");
    expect(derived.deliveryChannelId).toBe("email");
    expect(() =>
      validatedClaimsFromContext(
        {
          version: 1,
          identity: { tenantId: "t", principalId: "p", principalType: "user" },
          environment: { name: "default" },
          brokers: [],
          providers: [{ providerId: "yahoo" }],
          delivery: { channels: [] },
        },
        { providerId: "etrade" },
      ),
    ).toThrow(/not in the validated selection/);
  });

  it("execute sequence: pre, breaker, invoke, SLI, ledger, event, audit", async () => {
    const order: string[] = [];
    const clients = createSupraTapCapabilityClients({
      client: {
        invoke: async (request) => {
          order.push(`invoke:${request.ref.apiName}`);
          return { ref: request.ref, status: 200, data: { ok: true } };
        },
      },
      preExecution: {
        check: async () => (order.push("pre"), { allowed: true }),
      },
      breaker: {
        admit: async () => (order.push("breaker"), { admitted: true }),
      },
      sli: { record: async () => void order.push("sli") },
      ledger: { record: async () => void order.push("ledger") },
      events: { publish: async () => void order.push("event") },
      audit: { verdict: async () => void order.push("audit") },
    });
    const outcome = await clients.flo.runFeedJob({ jobId: "j1" }, claims);
    expect(outcome.data).toEqual({ ok: true });
    expect(outcome.unboundHooks).toEqual([]);
    expect(order).toEqual([
      "pre",
      "breaker",
      "invoke:api_flo_run_feed_job",
      "sli",
      "ledger",
      "event",
      "audit",
    ]);
  });

  it("breaker refusal invokes nothing and refuses by name; unbound hooks named", async () => {
    const invoke = vi.fn(async () => {
      throw new Error("must not invoke");
    });
    await expect(
      executeLeveragedOperation(
        {
          client: { invoke },
          breaker: {
            admit: async () => ({ admitted: false, reason: "source down" }),
          },
        },
        {
          ref: SUPRATAP_CONSUMED_OPERATION_REFS.supraflo.runFeedJob,
          input: {},
          claims,
        },
      ),
    ).rejects.toThrow(/FAILURE_SUPRATAP_BREAKER_OPEN/);
    expect(invoke).not.toHaveBeenCalled();

    const outcome = await executeLeveragedOperation(
      {
        client: {
          invoke: async (request) => ({
            ref: request.ref,
            status: 200,
            data: null,
          }),
        },
      },
      {
        ref: SUPRATAP_CONSUMED_OPERATION_REFS.supratik.scheduleList,
        input: {},
        claims,
      },
    );
    expect(outcome.unboundHooks).toContain("breaker");
    expect(outcome.unboundHooks).toContain("sli");
  });

  it("HTTP adapter invokes by generated name with claims header, no stored credential", async () => {
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const client = createGatewayOperationHttpClient({
      baseUrl: "https://gateway.example/",
      credentialFor: async () => "token-from-reference",
      fetchImpl: async (url, init) => {
        seen.push({ url: String(url), init: init ?? {} });
        return new Response(JSON.stringify({ value: 42 }), { status: 200 });
      },
    });
    const result = await client.invoke({
      ref: SUPRATAP_CONSUMED_OPERATION_REFS.supraset.getSetting,
      input: { key: "feed.enabled" },
      claims,
    });
    expect(result.data).toEqual({ value: 42 });
    expect(seen[0].url).toBe(
      "https://gateway.example/api/v2/set/managed-settings/feed.enabled",
    );
    const headers = seen[0].init.headers as Record<string, string>;
    expect(headers["x-operation-name"]).toBe("set_get_setting");
    expect(headers.authorization).toBe("Bearer token-from-reference");
    const decoded = JSON.parse(
      Buffer.from(headers["x-validated-claims"], "base64url").toString(),
    );
    expect(decoded.tenantId).toBe("tenant-1");
    expect(decoded).not.toHaveProperty("credentialRef");
  });
});
