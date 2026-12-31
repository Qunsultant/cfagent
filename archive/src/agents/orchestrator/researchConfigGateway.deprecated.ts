/**
 * @deprecated (gitops section 22) — superseded by
 * src/supra/supraset/core/researchConfig/researchConfigGateway.ts (Qunsultant/cfagent#8128, 6c-0 of #7466).
 * Zero production consumers; retained path-mirrored for audit only.
 * Do not import.
 */
/** @deprecated #7577 §22 rename. Superseded by `src/supra/supraset/core/researchConfig/researchConfigGateway.ts`. Frozen, zero consumers. */
/** Issue #5976 — the chat/MCP config gateway: one owner, no second store. */
import type { ResearchConfig } from "../../../../src/services/researchConfig";
import { BusinessError } from "../../../../src/outcomes/outcomeAspects";
import type { ResearchAgent } from "../../../../src/agents/research-agent";

export async function readResearchConfig(
  agent: ResearchAgent | null,
): Promise<Record<string, unknown>> {
  if (!agent) {
    throw new BusinessError("FAILURE_RESEARCH_OWNER_MISSING");
  }
  return (await agent.getResearchConfig()) as unknown as Record<string, unknown>;
}

export async function writeResearchConfig(
  agent: ResearchAgent | null,
  patch: Record<string, unknown>,
): Promise<{ config: Record<string, unknown>; errors: string[] }> {
  if (!agent) {
    throw new BusinessError("FAILURE_RESEARCH_OWNER_MISSING");
  }
  const result = await agent.saveConfig(patch as Partial<ResearchConfig>);
  return {
    config: result.config as unknown as Record<string, unknown>,
    errors: result.errors,
  };
}
