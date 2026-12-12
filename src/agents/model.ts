/**
 * Thin model seam (owner directive 2026-12-11): configuration and
 * code are two different things. All model settings — provider,
 * base URL, API-key env reference, model name, context window,
 * per-task overrides — live in configuration
 * (src/config/environment.ts `defaults.ai`, env-driven); provider
 * construction lives behind the model port in ./model/ (ports +
 * adapters). This file only selects from configuration and exposes
 * the port to existing consumers, unchanged. No model id, context
 * number, or provider choice is hardcoded here.
 */
import { resolveEnvironmentConfig } from "../config/environment";
import { getAiConfig, getAvailableAiModels, type AiModelDefinition, type AiConfig } from "../config/etapiConfig";
import type { Env } from "../types";
import {
  getModelPort,
  ModelConfigError,
  type ModelPort,
  type ModelProviderKind,
  type ResolvedModelConfig,
} from "./model/index";

export { getAiConfig, getAvailableAiModels, type AiModelDefinition, type AiConfig };
export {
  getModelPort,
  ModelConfigError,
  type ModelPort,
  type ModelProviderKind,
  type ResolvedModelConfig,
} from "./model/index";

/**
 * Configured default model id, read from configuration — not a
 * hardcoded constant. Kept for existing importers.
 */
export const DEFAULT_AI_MODEL: string =
  resolveEnvironmentConfig(undefined).workerSettings.ai.model;

/**
 * Model name for a task key or explicit id, before provider mapping.
 * Precedence: config-home per-task override > etapi catalogue
 * per-task model > explicit id > configured default model.
 * Voice task ids (voiceStt/voiceTts) resolve here unchanged: they
 * are Workers AI speech models, not chat, and keep their @cf/ ids.
 */
export function resolveAiModelName(env?: Partial<Env>, taskOrCustomModel?: string): string {
  const settings = resolveEnvironmentConfig(env).workerSettings.ai;
  if (taskOrCustomModel) {
    const override = settings.taskModels[taskOrCustomModel];
    if (override) return override;
    try {
      const taskModel = getAiConfig(env).taskModels?.[taskOrCustomModel];
      if (taskModel) return taskModel;
    } catch {
      // Catalogue unavailable: fall through to the explicit id.
    }
    return taskOrCustomModel;
  }
  return settings.model || getAiConfig(env).defaultModel;
}

function selectProvider(settings: { provider: string; baseUrl: string }): ModelProviderKind {
  const configured = settings.provider.trim().toLowerCase();
  if (configured === "openai-compatible") return "openai-compatible";
  if (configured === "workers-ai") {
    // A configured base URL with the default provider means a local
    // or external OpenAI-wire endpoint was configured (e.g. only
    // MODEL_BASE_URL set in .dev.vars): serve it through the
    // OpenAI-compatible adapter. Still config-driven, never code.
    return settings.baseUrl.trim() !== "" ? "openai-compatible" : "workers-ai";
  }
  throw new ModelConfigError(
    `Unknown model provider "${settings.provider}" in configuration ` +
      `(MODEL_PROVIDER / defaults.ai.provider). Known providers: ` +
      `"workers-ai", "openai-compatible".`,
  );
}

/**
 * Full config-driven selection for chat: provider, model id mapped
 * to that provider, context window, endpoint, API-key reference.
 * A Cloudflare @cf/ id never reaches a non-Cloudflare adapter: it
 * maps to the configured model when that is provider-native, and
 * refuses by name otherwise.
 */
export function selectModelConfig(
  env?: Partial<Env>,
  taskOrCustomModel?: string,
): ResolvedModelConfig {
  const settings = resolveEnvironmentConfig(env).workerSettings.ai;
  const provider = selectProvider(settings);
  let modelId = resolveAiModelName(env, taskOrCustomModel);

  if (provider === "openai-compatible") {
    if (settings.baseUrl.trim() === "") {
      throw new ModelConfigError(
        `Model provider is "openai-compatible" but no base URL is ` +
          `configured (MODEL_BASE_URL / defaults.ai.baseUrl).`,
      );
    }
    if (modelId.startsWith("@cf/")) {
      if (settings.model && !settings.model.startsWith("@cf/")) {
        modelId = settings.model;
      } else {
        throw new ModelConfigError(
          `Configured model "${modelId}" is a Cloudflare Workers AI id ` +
            `and cannot be served by the openai-compatible provider. ` +
            `Set AI_MODEL to a model the configured endpoint serves.`,
        );
      }
    }
  }

  const envContext = (env as Record<string, unknown> | undefined)?.MODEL_CONTEXT_WINDOW;
  let contextWindow = settings.contextWindow;
  if (provider === "workers-ai" && (envContext === undefined || envContext === "")) {
    // Cloud path unchanged: catalogue context for known models,
    // configured window otherwise.
    try {
      const found = getAvailableAiModels(env).find((m) => m.id === modelId);
      if (found?.contextWindow) contextWindow = found.contextWindow;
    } catch {
      // Catalogue unavailable: configured window stands.
    }
  }

  return {
    provider,
    modelId,
    contextWindow,
    baseUrl: settings.baseUrl,
    apiKeyEnv: settings.apiKeyEnv,
  };
}

/** True when chat is configured away from the Workers AI binding. */
export function isLocalModelMode(env?: Partial<Env>): boolean {
  try {
    return selectModelConfig(env).provider !== "workers-ai";
  } catch {
    return false;
  }
}

/**
 * Chat language model for a task, through the configured provider
 * adapter. Name retained for existing consumers; construction is
 * provider-selected by configuration behind the port.
 */
export function getWorkersAIModel(env: Env, taskOrCustomModel?: string) {
  return getModelPort(env, selectModelConfig(env, taskOrCustomModel)).languageModel();
}

/** Configured context window in tokens for a task's model. */
export function getModelContextWindow(env?: Partial<Env>, taskOrCustomModel?: string): number {
  return selectModelConfig(env, taskOrCustomModel).contextWindow;
}
