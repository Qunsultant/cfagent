/**
 * SupraFlo ports (#7654 §4 layout): named interfaces the
 * capability exposes/consumes. Seeding/migration deps are the
 * host-wired ports; verification is the engine aspect port.
 */
export type { SeedingStepDeps } from "../core/seeding/seedingJob";
export type { VerificationSpec } from "../core/verificationAspect";
export * from "./stageRunnerPorts";
export const SUPRAFLO_PORTS = [] as const;
