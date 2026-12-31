/**
 * SupraBrk public surface — the ONE capability barrel
 * (docs/supra/suprahub.md: one barrel per capability).
 * Owner: TekHub (CTO).
 */
export { SUPRABRK_IDENTITY } from "./core/identity";
export { SUPRABRK_DEFINITION } from "./core/definition";
export { withBreaker } from "./core/breakerDecorator";
export {
  BreakerWrappedMarketDataProvider,
  yahooQuoteCacheFallback,
} from "./core/marketDataBreakerWrapper";
export type { BreakerRegistry, BreakerSnapshot, CircuitBreaker } from "./ports/breakerPorts";
export { defaultBreakerRegistry } from "./ports/createBreakerPorts";
