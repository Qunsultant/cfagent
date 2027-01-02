/**
 * SupraObs browser-safe client entry (#8518 client boundary).
 * Client code consumes only the console sink and structured
 * logger factory from here; the server barrel (adapters, D1,
 * exporters) stays out of the browser bundle.
 */
export { ConsoleObservabilitySink } from "./ports/observabilityPorts";
export { createStructuredLogger, type StructuredLogger } from "./core/structuredLogger";
