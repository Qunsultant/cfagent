/**
 * #7577 (Thin Orchestrator slice 3, #7456) — the research-config door.
 * One responsibility: research config read/write over D1.
 *
 * Moved off the Orchestrator's researchConfigDoor (which RPC'd the
 * ResearchExecutor's DO research_settings table). The D1 home is
 * research_settings via the #6892 port (already live for workflow
 * stages); the ResearchExecutor's own DO table is frozen — nothing
 * reads or writes it after this slice. Fail-closed to defaults on
 * corrupt stored config or D1 outage (never a half-loaded filter
 * set); a D1 outage is loudly logged. No scheduling here: the
 * retired schedule key stays refused by name (#6029).
 */
import { createResearchStorePortsFromD1 } from "../../../../data/createResearchStoreD1Ports";
import type { Env } from "../../../../types";
import type { ResearchConfig } from "../../../../services/researchConfig";

// The research-config service is loaded lazily: it imports
// config/researchJobConfig, which imports the @supra/set barrel that
// exports this door — a static import here closes that cycle and
// leaves JobPipelineError undefined at class-definition time in
// workflows/optionsStepPorts (pin suites, #7577).
async function researchConfigService() {
  return import("../../../../services/researchConfig");
}
import { createStructuredLogger } from "../../../../observability/structuredLogger";
import { createObservabilitySink } from "../../../../observability/createObservabilityPorts";

const structuredLog = createStructuredLogger(createObservabilitySink({}), {
  component: "supra/supraset/researchConfigDoor",
});

type EnvWithAgentDb = Env;

/** Read the effective research config (stored overrides over defaults). */
export async function readResearchConfigD1(
  env: EnvWithAgentDb,
): Promise<ResearchConfig> {
  const ports = createResearchStorePortsFromD1(env);
  const { RESEARCH_CONFIG_DEFAULTS, loadResearchConfig } =
    await researchConfigService();
  if (!ports) {
    structuredLog.warn("supraset.research_config_d1_unbound", {
      message:
        "[SupraSet] research config read with AGENT_DB unbound; reading defaults",
    });
    return { ...RESEARCH_CONFIG_DEFAULTS };
  }
  return loadResearchConfig(ports.settings);
}

/**
 * Write a research-config patch (atomic refusal on invalid input —
 * nothing is written). Returns the effective config and any errors.
 */
export async function writeResearchConfigD1(
  env: EnvWithAgentDb,
  patch: Partial<ResearchConfig>,
): Promise<{ config: ResearchConfig; errors: string[] }> {
  const ports = createResearchStorePortsFromD1(env);
  const { RESEARCH_CONFIG_DEFAULTS, saveResearchConfig } =
    await researchConfigService();
  if (!ports) {
    return {
      config: { ...RESEARCH_CONFIG_DEFAULTS },
      errors: ["research store unavailable: AGENT_DB is not bound"],
    };
  }
  return saveResearchConfig(ports.settings, patch);
}
