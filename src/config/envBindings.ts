/**
 * Env binding resolution port (#7838, suprahub-SW-6 AOP): the one
 * place callers resolve runtime bindings/config from the env object,
 * instead of direct `env.<BINDING>` reads scattered through services.
 * Resolvers are pure lookups — no defaults invented beyond the
 * recorded app base URL fallback the call sites already used.
 */

type EnvLike = Record<string, unknown>;

function binding(env: unknown, name: string): unknown {
  if (!env || typeof env !== "object") return undefined;
  return (env as EnvLike)[name];
}

/** Payment workflow binding (SupraFlo execution), or undefined. */
export function paymentWorkflowBinding(env: unknown): unknown {
  return binding(env, "PAYMENT_WORKFLOW");
}

/** Discrete-job workflow binding (SupraFlo), or undefined. */
export function discreteJobWorkflowBinding(env: unknown): unknown {
  return binding(env, "DISCRETE_JOB_WORKFLOW");
}

/** Job-pipeline workflow binding (SupraFlo), or undefined. */
export function jobPipelineWorkflowBinding(env: unknown): unknown {
  return binding(env, "JOB_PIPELINE_WORKFLOW");
}

/** Agent D1 database binding, or undefined when unbound. */
export function agentDbBinding(env: unknown): D1Database | undefined {
  return binding(env, "AGENT_DB") as D1Database | undefined;
}

/** Report blob bucket binding (REPORTS_BUCKET), or undefined when unbound. */
export function reportsBucketBinding(env: unknown): unknown {
  return binding(env, "REPORTS_BUCKET");
}

/** Public app base URL; recorded production fallback when unset. */
export function appBaseUrl(env: unknown): string {
  const value = binding(env, "APP_BASE_URL");
  return typeof value === "string" && value ? value : "https://agent.openaimp.com";
}

/** Raw configured app base URL (undefined when unset). */
export function configuredAppBaseUrl(env: unknown): string | undefined {
  const value = binding(env, "APP_BASE_URL");
  return typeof value === "string" && value ? value : undefined;
}

/** Slack webhook URL for snap dispatch (undefined when unset). */
export function slackWebhookUrl(env: unknown): string | undefined {
  const value = binding(env, "SLACK_WEBHOOK_URL");
  return typeof value === "string" && value ? value : undefined;
}

/** Slack signing secret for ingress verification (undefined when unset). */
export function slackSigningSecret(env: unknown): string | undefined {
  const value = binding(env, "SLACK_SIGNING_SECRET");
  return typeof value === "string" && value ? value : undefined;
}

/** DID attestation signing key (undefined when unset). */
export function didAttestationKey(env: unknown): string | undefined {
  const value = binding(env, "DID_ATTESTATION_KEY");
  return typeof value === "string" && value ? value : undefined;
}

/** CF wallet recipient address (undefined when unset). */
export function cfWalletRecipient(env: unknown): string | undefined {
  const value = binding(env, "CF_WALLET_RECIPIENT");
  return typeof value === "string" && value ? value : undefined;
}

/** API ingress mode raw value (undefined when unset). */
export function apiIngressModeValue(env: unknown): string | undefined {
  const value = binding(env, "API_INGRESS_MODE");
  return typeof value === "string" && value ? value : undefined;
}

/** Slack bot token (undefined when unset). */
export function slackBotToken(env: unknown): string | undefined {
  const value = binding(env, "SLACK_BOT_TOKEN");
  return typeof value === "string" && value ? value : undefined;
}

/** Outbound webhook URL (undefined when unset). */
export function outboundWebhookUrl(env: unknown): string | undefined {
  const value = binding(env, "OUTBOUND_WEBHOOK_URL");
  return typeof value === "string" && value ? value : undefined;
}

/** Raw deployment platform id value (undefined when unset). */
export function platformIdValue(env: unknown): string | undefined {
  const value = binding(env, "PLATFORM_ID");
  return typeof value === "string" && value ? value : undefined;
}

/** E*TRADE environment, recorded sandbox fallback, lower-cased. */
export function etradeEnvironment(env: unknown): string {
  const value = binding(env, "ETRADE_ENVIRONMENT");
  return (typeof value === "string" && value ? value : "sandbox").toLowerCase();
}
