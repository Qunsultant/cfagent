/**
 * Workers AI adapter: chat through the Cloudflare `AI` binding.
 * Byte-identical construction to the pre-port path, including the
 * optional AI Gateway routing when configured.
 */
import { createWorkersAI } from "workers-ai-provider";
import { getGatewayOptions } from "../../../gateway/gatewayConfig";
import type { Env } from "../../../types";
import type { ModelPort, ResolvedModelConfig } from "../ports/modelPort";

export function createWorkersAiModelPort(env: Env, config: ResolvedModelConfig): ModelPort {
  return {
    config,
    languageModel() {
      const gateway = getGatewayOptions(env);
      return createWorkersAI({ binding: env.AI, ...(gateway ? { gateway } : {}) })(
        config.modelId,
      );
    },
  };
}
