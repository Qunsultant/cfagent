/**
 * #9007 — component-contract family of the one generation
 * pipeline (#8163, CTO-mbshr single owner #8116, CDO-mha7
 * pipeline collaborator, CISO-bhdm security proof).
 *
 * Capability owners author panel contract definitions as
 * structured scenarios in their own home; this registered
 * generator emits the mirrored generated contract suite.
 * Deterministic: same definition, byte-identical artifact.
 * Fail closed: a definition that would emit a weaker suite
 * (no scenarios, duplicate titles, assertion-less scenario,
 * undeclared operation, non-generated artifact path) is a
 * refusal, never a silently weaker test.
 */
import { GenerationError } from "./operationContractGenerator";
import type { GeneratedArtifact, Generator } from "./generator";

export type ComponentContractStep =
  | { kind: "fetchReturns"; value: "empty" | "fixture" | "revokedFixture" | "grants" }
  | { kind: "fetchRejects"; message: string }
  | { kind: "mintReturnsSecret" }
  | { kind: "rotateReturnsSecret" }
  | { kind: "render" }
  | { kind: "setInput"; id: string; value: string }
  | { kind: "click"; label: string }
  | { kind: "expectText"; text: string }
  | { kind: "expectNoSelector"; selector: string }
  | { kind: "expectButtonsExclude"; labels: readonly string[] }
  | {
      kind: "expectCall";
      operation: string;
      args?: readonly unknown[];
      objectContaining?: Readonly<Record<string, unknown>>;
    }
  | { kind: "expectNoCall"; operation: string };

export interface ComponentContractDefinition {
  readonly id: string;
  readonly harness: "service-tokens" | "role-grants";
  readonly artifactPath: string;
  readonly describeTitle: string;
  readonly component: { readonly name: string; readonly importFrom: string };
  readonly operations: readonly {
    readonly key: string;
    readonly method: string;
    readonly path?: string;
    readonly pathSuffix?: string;
  }[];
  readonly fixture: unknown;
  readonly secrets: Readonly<Record<string, string>>;
  readonly scenarios: readonly {
    readonly title: string;
    readonly steps: readonly ComponentContractStep[];
  }[];
}

const ARTIFACT_GRAMMAR =
  /^tests\/supra\/[^/]+\/(component|component-integration|system|system-integration|acceptance|static)\/[^/]+\.generated\.contract\.(small|medium|large)\.(i1|i2|i3)\.test\.tsx$/;
const ASSERTION_KINDS = new Set([
  "expectText",
  "expectNoSelector",
  "expectButtonsExclude",
  "expectCall",
  "expectNoCall",
]);

/** One-line literal for expectation arguments. */
function compactLiteral(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(compactLiteral).join(", ")}]`;
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    return `{ ${entries.map(([k, v]) => `${k}: ${compactLiteral(v)}`).join(", ")} }`;
  }
  return JSON.stringify(value);
}

/** Fail closed on any definition that would weaken the suite. */
export function validateComponentContract(definition: ComponentContractDefinition): void {
  const fail = (reason: string): never => {
    throw new GenerationError(`component-contract ${definition.id}: fail closed — ${reason}`);
  };
  if (!ARTIFACT_GRAMMAR.test(definition.artifactPath)) {
    fail(`artifactPath ${definition.artifactPath} is not a generated mirrored contract path`);
  }
  if (!definition.describeTitle.trim()) fail("describeTitle is empty");
  if (definition.scenarios.length === 0) fail("no scenarios declared");
  const titles = new Set<string>();
  const operations = new Set(definition.operations.map((op) => op.key));
  for (const scenario of definition.scenarios) {
    if (!scenario.title.trim()) fail("scenario title is empty");
    if (titles.has(scenario.title)) fail(`duplicate scenario title "${scenario.title}"`);
    titles.add(scenario.title);
    if (!scenario.steps.some((step) => ASSERTION_KINDS.has(step.kind))) {
      fail(`scenario "${scenario.title}" has no assertion step`);
    }
    for (const step of scenario.steps) {
      if (
        (step.kind === "expectCall" || step.kind === "expectNoCall") &&
        !operations.has(step.operation)
      ) {
        fail(`scenario "${scenario.title}" names undeclared operation ${step.operation}`);
      }
      if (step.kind === "mintReturnsSecret" && !definition.secrets.mint) {
        fail(`scenario "${scenario.title}" needs secrets.mint`);
      }
      if (step.kind === "rotateReturnsSecret" && !definition.secrets.rotate) {
        fail(`scenario "${scenario.title}" needs secrets.rotate`);
      }
    }
  }
}

const q = (value: unknown): string => JSON.stringify(value);

/** Deterministic TS literal, prettier-shaped (unquoted keys). */
function tsLiteral(value: unknown, indent: number): string {
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    if (value.every((item) => item === null || typeof item !== "object")) {
      return `[${value.map((item) => JSON.stringify(item)).join(", ")}]`;
    }
    const items = value.map((item) => `${" ".repeat(indent + 2)}${tsLiteral(item, indent + 2)},`);
    return `[\n${items.join("\n")}\n${" ".repeat(indent)}]`;
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>);
    if (entries.length === 0) return "{}";
    const items = entries.map(
      ([key, item]) => `${" ".repeat(indent + 2)}${key}: ${tsLiteral(item, indent + 2)},`,
    );
    return `{\n${items.join("\n")}\n${" ".repeat(indent)}}`;
  }
  return JSON.stringify(value);
}

function resolveText(definition: ComponentContractDefinition, text: string): string {
  if (text === "$secret.mint") return definition.secrets.mint;
  if (text === "$secret.rotate") return definition.secrets.rotate;
  return text;
}

function emitStep(definition: ComponentContractDefinition, step: ComponentContractStep): string[] {
  switch (step.kind) {
    case "fetchReturns":
      if (definition.harness === "role-grants") return [];
      return [
        step.value === "empty"
          ? "    mockedFetch.mockResolvedValue([]);"
          : step.value === "revokedFixture"
            ? "    mockedFetch.mockResolvedValue([{ ...TOKEN, revokedAtMs: 1_800_000_000_001 }]);"
            : "    mockedFetch.mockResolvedValue([TOKEN]);",
      ];
    case "fetchRejects": {
      const line = `    mockedFetch.mockRejectedValueOnce(new Error(${q(step.message)}));`;
      return line.length <= 100
        ? [line]
        : [
            "    mockedFetch.mockRejectedValueOnce(",
            `      new Error(${q(step.message)}),`,
            "    );",
          ];
    }
    case "mintReturnsSecret":
      return [
        "    mockedMint.mockResolvedValue({",
        "      token: TOKEN,",
        `      secret: ${q(definition.secrets.mint)},`,
        "    });",
      ];
    case "rotateReturnsSecret":
      return [
        "    mockedRotate.mockResolvedValue({",
        "      token: TOKEN,",
        `      secret: ${q(definition.secrets.rotate)},`,
        "    });",
        "    mockedRevoke.mockResolvedValue(undefined);",
      ];
    case "render":
      return ["    await renderPanel();"];
    case "setInput":
      return [`    setInput(${q(step.id)}, ${q(step.value)});`];
    case "click":
      return [`    await click(${q(step.label)});`];
    case "expectText": {
      const text = q(resolveText(definition, step.text));
      const line = `    expect(bodyText()).toContain(${text});`;
      return line.length <= 100
        ? [line]
        : ["    expect(bodyText()).toContain(", `      ${text},`, "    );"];
    }
    case "expectNoSelector":
      return [`    expect(document.body.querySelector(${q(step.selector)})).toBeNull();`];
    case "expectButtonsExclude":
      return [
        '    const buttons = Array.from(container.querySelectorAll("button")).map((b) =>',
        '      (b.textContent ?? "").trim(),',
        "    );",
        ...step.labels.map((label) => `    expect(buttons).not.toContain(${q(label)});`),
      ];
    case "expectCall": {
      const mock = `mocked${step.operation[0].toUpperCase()}${step.operation.slice(1)}`;
      if (step.objectContaining) {
        return [
          `    expect(${mock}).toHaveBeenCalledWith(`,
          `      expect.objectContaining(${compactLiteral(step.objectContaining)}),`,
          "    );",
        ];
      }
      const args = (step.args ?? [])
        .map((arg) => (arg === "$anyNumber" ? "expect.any(Number)" : q(arg)))
        .join(", ");
      return [`    expect(${mock}).toHaveBeenCalledWith(${args});`];
    }
    case "expectNoCall": {
      const mock = `mocked${step.operation[0].toUpperCase()}${step.operation.slice(1)}`;
      return [`    expect(${mock}).not.toHaveBeenCalled();`];
    }
  }
}

function emitScenarios(definition: ComponentContractDefinition): string[] {
  const lines: string[] = [`describe(${q(definition.describeTitle)}, () => {`];
  for (const scenario of definition.scenarios) {
    lines.push(`  it(${q(scenario.title)}, async () => {`);
    for (const step of scenario.steps) lines.push(...emitStep(definition, step));
    lines.push("  });", "");
  }
  lines.pop();
  lines.push("});", "");
  return lines;
}

function header(definition: ComponentContractDefinition): string[] {
  return [
    `// @generated by component-contract-tests (SupraOps generation #8163/#8116)`,
    `// from the ${definition.id} definition in`,
    "// src/supra/supraexp/hubs/exphub/security/panelContracts.contractDefinition.ts",
    "// — do not hand-edit; regenerate with npm run gen:all.",
  ];
}

function emitServiceTokens(definition: ComponentContractDefinition): string {
  const rotate = definition.operations.find((op) => op.key === "rotate");
  const revoke = definition.operations.find((op) => op.key === "revoke");
  return [
    ...header(definition),
    'import React from "react";',
    'import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";',
    'import { act } from "react";',
    'import { createRoot, type Root } from "react-dom/client";',
    `import { ${definition.component.name} } from ${q(definition.component.importFrom)};`,
    'import { platformApiClient } from "../../../../src/client/v2/apiClient";',
    "",
    "// The panel + serviceTokensApi live in the SupraExp security home",
    "// behind the @supra/exp barrel, so the mock seam is the typed",
    "// platform client the resident API consumes — the real",
    "// serviceTokensApi functions run against these stubs.",
    'vi.mock("../../../../src/client/v2/apiClient", () => ({',
    "  platformApiClient: { GET: vi.fn(), POST: vi.fn() },",
    "}));",
    "",
    "const mockedFetch = vi.fn();",
    "const mockedMint = vi.fn();",
    "const mockedRotate = vi.fn();",
    "const mockedRevoke = vi.fn();",
    "const mockedGet = platformApiClient.GET as unknown as ReturnType<typeof vi.fn>;",
    "const mockedPost = platformApiClient.POST as unknown as ReturnType<typeof vi.fn>;",
    "const ok = (data: unknown) => ({ data, error: undefined, response: { ok: true, status: 200 } });",
    "",
    "let container: HTMLDivElement;",
    "let root: Root;",
    "",
    `const TOKEN = ${tsLiteral(definition.fixture, 0)};`,
    "",
    "function bodyText(): string {",
    '  return document.body.textContent ?? "";',
    "}",
    "",
    "async function renderPanel() {",
    '  container = document.createElement("div");',
    "  document.body.appendChild(container);",
    "  root = createRoot(container);",
    "  await act(async () => {",
    `    root.render(<${definition.component.name} />);`,
    "  });",
    "}",
    "",
    "async function click(label: string) {",
    '  const buttons = Array.from(document.body.querySelectorAll("button"));',
    '  const target = buttons.find((b) => (b.textContent ?? "").trim() === label);',
    "  if (!target) {",
    "    throw new \u0045rror(",
    '      `No button labelled "' + "$" + '{label}" (found: ' + "$" + '{buttons.map((b) => b.textContent).join(" | ")})`,',
    "    );",
    "  }",
    "  await act(async () => {",
    "    (target as HTMLElement).click();",
    "  });",
    "}",
    "",
    "function setInput(id: string, value: string) {",
    "  const el = document.body.querySelector(`#" + "$" + "{id}`) as HTMLInputElement | HTMLSelectElement | null;",
    "  if (!el) throw new \u0045rror(`No input #" + "$" + "{id}`);",
    "  // React controlled inputs ignore plain .value assignment in jsdom;",
    "  // drive the native setter so React's onChange fires.",
    "  const proto =",
    "    el instanceof HTMLSelectElement",
    "      ? window.HTMLSelectElement.prototype",
    "      : window.HTMLInputElement.prototype;",
    '  const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;',
    "  act(() => {",
    "    setter.call(el, value);",
    '    el.dispatchEvent(new Event("input", { bubbles: true }));',
    '    el.dispatchEvent(new Event("change", { bubbles: true }));',
    "  });",
    "}",
    "",
    "beforeEach(() => {",
    '  document.body.innerHTML = "";',
    "  vi.clearAllMocks();",
    "  mockedGet.mockImplementation(async () => ok({ tokens: await mockedFetch() }));",
    "  mockedPost.mockImplementation(async (path: string, opts?: { body?: Record<string, unknown> }) => {",
    `    if (path.endsWith(${q(rotate?.pathSuffix ?? "/tokens/rotate")})) {`,
    "      return ok(await mockedRotate(opts?.body?.tokenId, opts?.body?.expiresAtMs));",
    "    }",
    `    if (path.endsWith(${q(revoke?.pathSuffix ?? "/tokens/revoke")})) {`,
    "      await mockedRevoke(opts?.body?.tokenId);",
    "      return ok({ ok: true });",
    "    }",
    "    return ok(await mockedMint(opts?.body));",
    "  });",
    "});",
    "",
    "afterEach(() => {",
    "  act(() => {",
    "    root?.unmount();",
    "  });",
    "  container?.remove();",
    "});",
    "",
    ...emitScenarios(definition),
  ].join("\n");
}

function emitRoleGrants(definition: ComponentContractDefinition): string {
  return [
    ...header(definition),
    'import React from "react";',
    'import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";',
    'import { act } from "react";',
    'import { createRoot, type Root } from "react-dom/client";',
    `import { ${definition.component.name} } from ${q(definition.component.importFrom)};`,
    'import { fetchRoleGrants } from "../../../../src/client/roleGrantsApi";',
    "",
    'vi.mock("../../../../src/client/roleGrantsApi", () => ({',
    "  fetchRoleGrants: vi.fn(),",
    "  grantRoleGrant: vi.fn(),",
    "  revokeRoleGrant: vi.fn(),",
    "  fmtRoleGrantTime: (ms: number) => `t" + "$" + "{ms}`,",
    '  ROLE_GRANT_ROLE_OPTIONS: ["platform-admin", "tenant-admin"],',
    "}));",
    "",
    "const mockedFetch = vi.mocked(fetchRoleGrants);",
    "",
    "let container: HTMLDivElement;",
    "let root: Root;",
    "",
    `const GRANTS = ${tsLiteral(definition.fixture, 0)};`,
    "",
    "function bodyText(): string {",
    '  return document.body.textContent ?? "";',
    "}",
    "",
    "async function renderPanel() {",
    '  container = document.createElement("div");',
    "  document.body.appendChild(container);",
    "  root = createRoot(container);",
    "  await act(async () => {",
    `    root.render(<${definition.component.name} />);`,
    "  });",
    "}",
    "",
    "beforeEach(() => {",
    "  mockedFetch.mockResolvedValue([...GRANTS] as never);",
    "});",
    "",
    "afterEach(async () => {",
    "  await act(async () => {",
    "    root?.unmount();",
    "  });",
    "  container?.remove();",
    "  vi.clearAllMocks();",
    "});",
    "",
    ...emitScenarios(definition),
  ].join("\n");
}

/** Emit one generated contract artifact from one definition. */
export function generateComponentContract(
  definition: ComponentContractDefinition,
): GeneratedArtifact {
  validateComponentContract(definition);
  return {
    path: definition.artifactPath,
    content:
      definition.harness === "service-tokens"
        ? emitServiceTokens(definition)
        : emitRoleGrants(definition),
  };
}

/** The registered component-contract generator module. */
export const componentContractGenerator: Generator = {
  id: "component-contract-tests",
  generate(context) {
    return (context.componentContracts ?? []).map(generateComponentContract);
  },
};
