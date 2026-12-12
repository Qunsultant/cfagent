/**
 * OpenAI-compatible adapter: one adapter for every provider that
 * speaks the OpenAI wire protocol — Ollama local, Ollama cloud,
 * OpenAI, LiteLLM, any other external provider. Which one is purely
 * configuration (base URL + API-key env reference + model name).
 */
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { Env } from "../../../types";
import type { ModelPort, ResolvedModelConfig } from "../ports/modelPort";

export function createOpenAiCompatibleModelPort(
  env: Env,
  config: ResolvedModelConfig,
): ModelPort {
  return {
    config,
    languageModel() {
      const apiKey = (env as unknown as Record<string, unknown>)[config.apiKeyEnv];
      return createOpenAICompatible({
        name: "openai-compatible",
        baseURL: config.baseUrl,
        ...(typeof apiKey === "string" && apiKey !== "" ? { apiKey } : {}),
      })(config.modelId);
    },
  };
}
