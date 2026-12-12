/**
 * Model port (owner directive 2026-12-11): configuration and code
 * are two different things. Which provider serves chat — Cloudflare
 * Workers AI, Ollama local, Ollama cloud, OpenAI, LiteLLM, any other
 * provider — is configuration; consumers depend only on this port.
 * Adding a provider is a config change, or one new adapter behind
 * this port, with zero consumer change.
 *
 * All settings resolve from the config home
 * (src/config/environment.ts `defaults.ai`, env-driven):
 * provider, base URL, API-key env reference, model name, context
 * window, per-task model overrides. No model id, context number, or
 * provider choice is hardcoded in code.
 */
import type { LanguageModel } from "ai";

/** Provider kinds with an adapter behind the port. */
export type ModelProviderKind = "workers-ai" | "openai-compatible";

/** Fully resolved, config-driven model selection for one task. */
export interface ResolvedModelConfig {
  provider: ModelProviderKind;
  /** Model id as the selected provider knows it. */
  modelId: string;
  /** Configured context window in tokens (input + max output). */
  contextWindow: number;
  /** OpenAI-compatible endpoint; empty for the Workers AI binding. */
  baseUrl: string;
  /** Name of the env var holding the API key (never the key itself). */
  apiKeyEnv: string;
}

/**
 * The port consumers use: a resolved config plus the AI SDK language
 * model built by the selected adapter.
 */
export interface ModelPort {
  readonly config: ResolvedModelConfig;
  languageModel(): LanguageModel;
}

/**
 * Coded refusal for a model configuration that cannot serve the
 * request (SW-54: a named outcome, never a silent empty or a raw
 * upstream body).
 */
export class ModelConfigError extends Error {
  readonly code = "MODEL_PROVIDER_MISCONFIGURED" as const;
  constructor(message: string) {
    super(message);
    this.name = "ModelConfigError";
  }
}
