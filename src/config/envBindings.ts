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

/** Agent D1 database binding, or undefined when unbound. */
export function agentDbBinding(env: unknown): D1Database | undefined {
  return binding(env, "AGENT_DB") as D1Database | undefined;
}

/** Scheduled agent binding (SupraTik scheduler host) for schedule arming. */
export function scheduledAgentBinding<T>(env: unknown): T {
  return binding(env, "SCHEDULED_AGENT") as T;
}

/** Report blob bucket binding (REPORTS_BUCKET), or undefined when unbound. */
export function reportsBucketBinding(env: unknown): unknown {
  return binding(env, "REPORTS_BUCKET");
}

/** Orchestrator agent binding for schedule callback dispatch. */
export function orchestratorAgentBinding<T>(env: unknown): T {
  return binding(env, "ORCHESTRATOR_AGENT") as T;
}

/** Public app base URL; recorded production fallback when unset. */
export function appBaseUrl(env: unknown): string {
  const value = binding(env, "APP_BASE_URL");
  return typeof value === "string" && value
    ? value
    : "https://agent.openaimp.com";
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
