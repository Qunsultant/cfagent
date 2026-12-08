/**
 * `cockatiel`-backed resilience policy factory (#7348) configured externally via
 * `src/config/environment.config.json` (`defaults.v2Foundation.resilience`).
 */
import {
  CircuitBreakerPolicy,
  ConsecutiveBreaker,
  ExponentialBackoff,
  TimeoutStrategy,
  circuitBreaker,
  handleAll,
  retry,
  timeout,
  wrap,
} from "cockatiel";
import { getV2FoundationConfig, type V2ResilienceConfig } from "../config/v2Config";

export interface V2ResiliencePolicyHandle {
  execute<T>(fn: () => Promise<T>): Promise<T>;
  breaker: CircuitBreakerPolicy;
}

/**
 * Create a composed `timeout(retry(circuitBreaker))` policy using `cockatiel`.
 */
export function createV2ResiliencePolicy(
  overrides: Partial<V2ResilienceConfig> = {},
): V2ResiliencePolicyHandle {
  const defaults = getV2FoundationConfig().resilience;
  const cfg: V2ResilienceConfig = { ...defaults, ...overrides };

  const retryPolicy = retry(handleAll, {
    maxAttempts: cfg.maxAttempts,
    backoff: new ExponentialBackoff({
      initialDelay: cfg.initialDelayMs,
      maxDelay: cfg.maxDelayMs,
    }),
  });
  const breaker = circuitBreaker(handleAll, {
    halfOpenAfter: cfg.halfOpenAfterMs,
    breaker: new ConsecutiveBreaker(cfg.breakerThreshold),
  });
  const timeoutPolicy = timeout(cfg.timeoutMs, TimeoutStrategy.Cooperative);
  const policy = wrap(timeoutPolicy, retryPolicy, breaker);

  return {
    breaker,
    execute: <T>(fn: () => Promise<T>) => policy.execute(fn),
  };
}
