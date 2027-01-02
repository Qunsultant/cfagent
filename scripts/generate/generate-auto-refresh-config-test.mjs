import { readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";

const repo = resolve(import.meta.dirname, "../..");
const sourcePath = resolve(repo, "src/client/pollingConfig.ts");
const targetPath = resolve(
  repo,
  "tests/supra/supraops/component/auto-refresh-config.generated.contract.small.i2.test.ts",
);
const source = readFileSync(sourcePath, "utf8");

function numberFromDefinition(name) {
  const match = source.match(new RegExp(`\\b${name}:\\s*(\\d+)\\s*,`));
  if (!match) throw new Error(`Polling configuration is missing ${name}.`);
  return Number(match[1]);
}

const optionsMatch = source.match(/autoRefreshIntervalOptionsS:\s*\[([^\]]+)\]/);
if (!optionsMatch) throw new Error("Polling configuration is missing auto-refresh options.");
const options = [...optionsMatch[1].matchAll(/\d+/g)].map((match) => Number(match[0]));
const defaultInterval = numberFromDefinition("autoRefreshDefaultS");
const minInterval = numberFromDefinition("autoRefreshMinS");
const maxInterval = numberFromDefinition("autoRefreshMaxS");

if (
  options.length === 0 ||
  options.some((value) => !Number.isSafeInteger(value) || value <= 0) ||
  !options.includes(defaultInterval) ||
  minInterval > defaultInterval ||
  defaultInterval > maxInterval
) {
  throw new Error("Auto-refresh polling defaults are inconsistent.");
}

const menuLiteral = JSON.stringify(`[${options.join(", ")}]`);
const generated = `/** @generated from ${relative(repo, sourcePath)} by scripts/generate/generate-auto-refresh-config-test.mjs */
/**
 * Issue #2513 — auto-refresh interval options are externalized in
 * pollingConfig, not hardcoded in the dynamic panel menu.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { POLLING_CONFIG_DEFAULTS } from "../../../../src/client/pollingConfig";
import { AUTO_REFRESH_DEFAULT_INTERVAL_S } from "../../../../src/client/autoRefresh";

describe("auto-refresh config externalization (#2513)", () => {
  it("derives the auto-refresh default from the polling config default", () => {
    expect(AUTO_REFRESH_DEFAULT_INTERVAL_S).toBe(${defaultInterval});
    expect(AUTO_REFRESH_DEFAULT_INTERVAL_S).toBe(
      POLLING_CONFIG_DEFAULTS.autoRefreshDefaultS,
    );
    expect(POLLING_CONFIG_DEFAULTS.autoRefreshIntervalOptionsS).toEqual([
      ${options.join(", ")},
    ]);
    expect(POLLING_CONFIG_DEFAULTS.autoRefreshMinS).toBe(${minInterval});
    expect(POLLING_CONFIG_DEFAULTS.autoRefreshMaxS).toBe(${maxInterval});
  });

  it("reads menu pill options from getPollingConfig, not a literal array", () => {
    const menu = readFileSync("src/client/BrokerDynamicMenu.tsx", "utf8");
    expect(menu).toContain("getPollingConfig().autoRefreshIntervalOptionsS");
    expect(menu).not.toContain(${menuLiteral});
  });

  it("clamps the server interval via the polling config helper", () => {
    const reports = readFileSync("src/server/routes/handlers/reports.ts", "utf8");
    expect(reports).toContain("clampAutoRefreshIntervalS");
    expect(reports).toContain("resolvePollingConfigFromEnv");
  });
});
`;

if (process.argv.includes("--check")) {
  const current = readFileSync(targetPath, "utf8");
  if (current !== generated) {
    throw new Error(
      "Generated auto-refresh contract is stale; run node scripts/generate/generate-auto-refresh-config-test.mjs.",
    );
  }
  console.log("Auto-refresh generated contract is up to date.");
} else {
  writeFileSync(targetPath, generated);
}
