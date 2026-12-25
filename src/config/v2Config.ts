/**
 * Externalized configuration reader for the unified v2 API/MCP foundation
 * (#7347 / #7348). All defaults come from `src/config/environment.config.json`
 * (`defaults.v2Foundation`), never hardcoded in source.
 */
import envConfig from "./environment.config.json";

export interface V2ResilienceConfig {
  maxAttempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  breakerThreshold: number;
  halfOpenAfterMs: number;
  timeoutMs: number;
}

export interface V2FoundationConfig {
  apiPrefix: string;
  mcpPath: string;
  docsPath: string;
  openApiPath: string;
  openApiTitle: string;
  openApiVersion: string;
  mcpServerName: string;
  mcpServerVersion: string;
  mcpProtocolVersion: string;
  tokenIssuer: string;
  tokenAudience: string;
  tokenTtlSeconds: number;
  oauthStateTtlSeconds: number;
  defaultNodePort: number;
  defaultJobsLimit: number;
  maxJobsLimit: number;
  corsAllowedOrigins: string[];
  resilience: V2ResilienceConfig;
}

/** Return the validated `defaults.v2Foundation` block from environment config. */
export function getV2FoundationConfig(): V2FoundationConfig {
  const cfg = (envConfig as { defaults?: { v2Foundation?: V2FoundationConfig } }).defaults?.v2Foundation;
  if (!cfg || !cfg.apiPrefix || !cfg.mcpPath || !cfg.resilience) {
    throw new Error("Missing defaults.v2Foundation block in src/config/environment.config.json");
  }
  return cfg;
}
