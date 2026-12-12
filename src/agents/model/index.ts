/**
 * Model access barrel: port + adapters, one entry point. Adapter
 * selection is by resolved configuration only; consumers never name
 * a provider.
 *
 * Capability-home note: no existing src/supra home clearly owns
 * model access today, so port + adapters sit beside the existing
 * seam in the standard layout; naming the owning capability is a
 * follow-up for the owner (named in the PR body).
 */
import type { Env } from "../../types";
import { createOpenAiCompatibleModelPort } from "./adapters/openAiCompatibleAdapter";
import { createWorkersAiModelPort } from "./adapters/workersAiAdapter";
import type { ModelPort, ResolvedModelConfig } from "./ports/modelPort";

export {
  ModelConfigError,
  type ModelPort,
  type ModelProviderKind,
  type ResolvedModelConfig,
} from "./ports/modelPort";

/** Select the adapter by resolved configuration, expose the port. */
export function getModelPort(env: Env, config: ResolvedModelConfig): ModelPort {
  return config.provider === "openai-compatible"
    ? createOpenAiCompatibleModelPort(env, config)
    : createWorkersAiModelPort(env, config);
}
