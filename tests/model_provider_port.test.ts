// @vitest-environment node
/**
 * Local model slice (owner directives 2026-12-11): configuration
 * and code are separate. Provider, base URL, API-key env reference,
 * model name, context window, and per-task overrides resolve from
 * configuration; adapters sit behind the model port. Embeddings
 * refuse by name locally (option B — chat only). Cloud path is
 * unchanged when configured for Workers AI.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  getModelContextWindow,
  getModelPort,
  isLocalModelMode,
  ModelConfigError,
  resolveAiModelName,
  selectModelConfig,
} from "../src/agents/model";
import {
  EmbeddingsUnavailableError,
  VectorMemory,
  vectorMemoryForEnv,
} from "../src/memory/vector-memory";
import type { Env } from "../src/types";

const localEnv = {
  MODEL_PROVIDER: "openai-compatible",
  MODEL_BASE_URL: "http://ollama:11434/v1",
  AI_MODEL: "qwen2.5:7b",
  MODEL_CONTEXT_WINDOW: "32768",
} as unknown as Env;

describe("model provider port — config-driven selection", () => {
  it("defaults to the Workers AI binding with the configured model and catalogue context", () => {
    const config = selectModelConfig({} as Env);
    expect(config.provider).toBe("workers-ai");
    expect(config.modelId).toBe("@cf/zai-org/glm-4.7-flash");
    expect(config.contextWindow).toBe(24000);
    expect(isLocalModelMode({} as Env)).toBe(false);
  });

  it("selects the OpenAI-compatible adapter from configuration alone", () => {
    const config = selectModelConfig(localEnv);
    expect(config).toMatchObject({
      provider: "openai-compatible",
      modelId: "qwen2.5:7b",
      contextWindow: 32768,
      baseUrl: "http://ollama:11434/v1",
      apiKeyEnv: "MODEL_API_KEY",
    });
    expect(isLocalModelMode(localEnv)).toBe(true);
    const port = getModelPort(localEnv, selectModelConfig(localEnv));
    expect(port.config.provider).toBe("openai-compatible");
    expect(port.languageModel().modelId).toBe("qwen2.5:7b");
  });

  it("a configured base URL alone selects the OpenAI-compatible adapter", () => {
    const env = { MODEL_BASE_URL: "http://ollama:11434/v1", AI_MODEL: "llama3.1:8b" } as unknown as Env;
    expect(selectModelConfig(env).provider).toBe("openai-compatible");
  });

  it("never passes a @cf/ id to a non-Cloudflare adapter — task models map to the configured model", () => {
    // researchAgent's catalogue model is a @cf/ id; locally it maps
    // to the configured local model instead of reaching Ollama.
    expect(selectModelConfig(localEnv, "researchAgent").modelId).toBe("qwen2.5:7b");
    expect(selectModelConfig(localEnv, "@cf/meta/llama-3.3-70b-instruct-fp8-fast").modelId).toBe(
      "qwen2.5:7b",
    );
  });

  it("refuses by name when only a @cf/ model is configured for a local provider", () => {
    const env = {
      MODEL_PROVIDER: "openai-compatible",
      MODEL_BASE_URL: "http://ollama:11434/v1",
    } as unknown as Env;
    expect(() => selectModelConfig(env)).toThrow(ModelConfigError);
    expect(() => selectModelConfig(env)).toThrow(/MODEL|Cloudflare Workers AI id/);
  });

  it("refuses by name on an unknown provider or a missing base URL", () => {
    expect(() =>
      selectModelConfig({ MODEL_PROVIDER: "carrier-pigeon" } as unknown as Env),
    ).toThrow(ModelConfigError);
    expect(() =>
      selectModelConfig({ MODEL_PROVIDER: "openai-compatible" } as unknown as Env),
    ).toThrow(ModelConfigError);
  });

  it("per-task overrides come from configuration and win over the catalogue", () => {
    const env = {
      MODEL_TASK_MODELS: JSON.stringify({ researchAgent: "qwen2.5:14b" }),
      ...localEnv,
    } as unknown as Env;
    expect(resolveAiModelName(env, "researchAgent")).toBe("qwen2.5:14b");
    expect(selectModelConfig(env, "researchAgent").modelId).toBe("qwen2.5:14b");
  });

  it("voice task ids keep their Workers AI ids (speech is not chat)", () => {
    expect(resolveAiModelName(localEnv, "voiceStt")).toBe("@cf/openai/whisper-large-v3-turbo");
    expect(resolveAiModelName(localEnv, "voiceTts")).toBe("@cf/myshell-ai/melotts");
  });

  it("context window is configuration, locally and as an env override on cloud", () => {
    expect(getModelContextWindow(localEnv)).toBe(32768);
    expect(getModelContextWindow({ MODEL_CONTEXT_WINDOW: "8192" } as unknown as Env)).toBe(8192);
  });

  it("compose drives Ollama context and the app context from one value", () => {
    const compose = readFileSync("docker-compose.yml", "utf8");
    expect(compose).toContain("OLLAMA_CONTEXT_LENGTH=${MODEL_CONTEXT_WINDOW:-32768}");
    expect(compose).toContain("MODEL_CONTEXT_WINDOW=${MODEL_CONTEXT_WINDOW:-32768}");
    expect(compose).toContain('"127.0.0.1:11434:11434"');
  });
});

describe("embeddings named refusal locally (option B)", () => {
  const vectorize = { upsert: async () => {}, query: async () => ({ matches: [] }) };

  it("refuses by name with a coded outcome when the provider is local", async () => {
    const vm = vectorMemoryForEnv(localEnv, vectorize);
    await expect(vm.embedText("hello")).rejects.toBeInstanceOf(EmbeddingsUnavailableError);
    await expect(vm.recallForPlan("goal")).rejects.toMatchObject({
      code: "EMBEDDINGS_UNAVAILABLE_LOCAL",
    });
  });

  it("refuses by name when the AI binding is absent, never a raw upstream error", async () => {
    const vm = new VectorMemory(undefined, vectorize, undefined);
    await expect(vm.embedText("hello")).rejects.toBeInstanceOf(EmbeddingsUnavailableError);
  });

  it("cloud path unchanged: embeddings run through the binding when configured for Workers AI", async () => {
    const vm = vectorMemoryForEnv(
      { AI: { run: async () => ({ data: [[0.1, 0.2]] }) } } as unknown as Env,
      vectorize,
    );
    await expect(vm.embedText("hello")).resolves.toEqual([0.1, 0.2]);
  });
});
