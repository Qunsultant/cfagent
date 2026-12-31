/**
 * #8602 / #9007 — SupraExp security panel contract definitions.
 *
 * Pure data, authored once by the owning capability (SupraExp).
 * The one SupraOps generation pipeline (CTO-owned #8116, CDO
 * pipeline collaborator) emits the mirrored generated contract
 * suites from these definitions; CISO owns the security proof
 * (secret shown once, tenant guard, denied state surfaced).
 * No React, no panel import, no server barrel — the client
 * graph stays clean and the generator bundle stays light.
 * Scenarios are structured steps, never a template string:
 * a definition that would emit a weaker suite fails closed
 * in the generator instead of generating one.
 */

export const SERVICE_TOKENS_PANEL_CONTRACT = {
  id: "supraexp-service-tokens-panel",
  harness: "service-tokens",
  artifactPath:
    "tests/supra/supraexp/component/service-tokens-panel.generated.contract.small.i2.test.tsx",
  describeTitle: "issue #2681: ServiceTokensPanel",
  component: { name: "ServiceTokensPanel", importFrom: "@supra/exp" },
  operations: [
    { key: "fetch", method: "GET", path: "/api/v2/sec/admin/service-user/tokens" },
    { key: "mint", method: "POST", path: "/api/v2/sec/admin/service-user/tokens" },
    { key: "rotate", method: "POST", pathSuffix: "/tokens/rotate" },
    { key: "revoke", method: "POST", pathSuffix: "/tokens/revoke" },
  ],
  fixture: {
    id: "svctok_abc123",
    label: "automation",
    prefix: "svc_Ab3dEf7h",
    serviceLogin: "svc-background",
    serviceInternalUserId: "service:svc-background",
    tier: "platform",
    tenantId: null,
    roles: ["member"],
    expiresAtMs: 1_900_000_000_000,
    revokedAtMs: null,
    createdBy: "admin-id-1",
    createdAtMs: 1_800_000_000_000,
    lastUsedAtMs: null,
  },
  secrets: {
    mint: "svc_abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRS",
    rotate: "svc_ROTATEDabcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMN",
  },
  scenarios: [
    {
      title: "lists tokens and mints a new one, showing the secret exactly once",
      steps: [
        { kind: "fetchReturns", value: "empty" },
        { kind: "render" },
        { kind: "expectText", text: "No service tokens yet" },
        { kind: "fetchReturns", value: "fixture" },
        { kind: "mintReturnsSecret" },
        { kind: "setInput", id: "stp-label", value: "automation" },
        { kind: "click", label: "Create token" },
        {
          kind: "expectCall",
          operation: "mint",
          objectContaining: { label: "automation", tier: "platform", roles: ["member"] },
        },
        { kind: "expectText", text: "$secret.mint" },
        { kind: "expectText", text: "You won't see this token again" },
      ],
    },
    {
      title: "requires a tenant id for tenant tokens before calling the API",
      steps: [
        { kind: "fetchReturns", value: "empty" },
        { kind: "render" },
        { kind: "setInput", id: "stp-tier", value: "tenant" },
        { kind: "setInput", id: "stp-label", value: "t" },
        { kind: "click", label: "Create token" },
        { kind: "expectNoCall", operation: "mint" },
        { kind: "expectText", text: "Tenant id is required" },
      ],
    },
    {
      title: "rotates and revokes through the real API functions",
      steps: [
        { kind: "fetchReturns", value: "fixture" },
        { kind: "rotateReturnsSecret" },
        { kind: "render" },
        { kind: "click", label: "Rotate" },
        { kind: "expectCall", operation: "rotate", args: ["svctok_abc123", "$anyNumber"] },
        { kind: "expectText", text: "$secret.rotate" },
        { kind: "fetchReturns", value: "revokedFixture" },
        { kind: "click", label: "Revoke" },
        { kind: "click", label: "Confirm revoke" },
        { kind: "expectCall", operation: "revoke", args: ["svctok_abc123"] },
      ],
    },
  ],
} as const;

export const ROLE_GRANTS_PANEL_CONTRACT = {
  id: "supraexp-role-grants-panel",
  harness: "role-grants",
  artifactPath:
    "tests/supra/supraexp/component/role-grants-panel.generated.contract.small.i2.test.tsx",
  describeTitle: "issue #2688: RoleGrantsPanel",
  component: {
    name: "RoleGrantsPanel",
    importFrom: "../../../../src/supra/supraexp/hubs/exphub/security/RoleGrantsPanel",
  },
  operations: [{ key: "fetch", method: "GET", path: "role-grants" }],
  fixture: [
    {
      grantId: "m-1:0",
      membershipId: "m-1",
      bindingIndex: 0,
      internalUserId: "v1:target00000000000000000000000000000000000000000001",
      identity: "https://github.com:12345",
      email: null,
      tenantId: "primary",
      role: "tenant-admin",
      scope: "tenant",
      grantedBy: "v1:admin000000000000000000000000000000000000000000001",
      grantedAtMs: 1_800_000_000_000,
      revoked: false,
    },
  ],
  secrets: {},
  scenarios: [
    {
      title: "lists grants with identity, grantor, and grant time",
      steps: [
        { kind: "render" },
        { kind: "expectText", text: "https://github.com:12345" },
        { kind: "expectText", text: "tenant-admin" },
        {
          kind: "expectText",
          text: "v1:admin000000000000000000000000000000000000000000001",
        },
        { kind: "expectText", text: "t1800000000000" },
      ],
    },
    {
      title: "offers no grant form and no revoke — #6165 retired them to the Members tab",
      steps: [
        { kind: "render" },
        { kind: "expectNoSelector", selector: "#rgp-target" },
        { kind: "expectButtonsExclude", labels: ["Grant role", "Revoke"] },
        {
          kind: "expectText",
          text: "Grant or revoke admin roles from Grant membership on the Members tab.",
        },
      ],
    },
    {
      title: "shows a denied state instead of a silently empty list",
      steps: [
        {
          kind: "fetchRejects",
          message: "Forbidden: listing role grants requires admin access.",
        },
        { kind: "render" },
        {
          kind: "expectText",
          text: "Forbidden: listing role grants requires admin access.",
        },
      ],
    },
  ],
} as const;

/** Every SupraExp security panel contract, in definition order. */
export const PANEL_CONTRACTS = [SERVICE_TOKENS_PANEL_CONTRACT, ROLE_GRANTS_PANEL_CONTRACT] as const;
