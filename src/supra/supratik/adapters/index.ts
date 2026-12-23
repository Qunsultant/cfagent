/**
 * SupraTik adapters (#7215) — D1 first, DO deprecated.
 *
 * The D1 adapters are the production path; the DO adapters are the
 * deprecated drain, superseded by ./d1.ts. Nothing new imports
 * from ./do.ts. The DO host adapter (./doHost.ts, #7606) wires
 * the extracted services to the ScheduledAgent DO until the
 * firer cutover (#7604) and host retirement (#7607). The
 * orchestrator delegations are archived, superseded by the
 * direct doors (archive/src/supra/supratik/adapters/orchestratorDelegation.deprecated.ts);
 * the two legs with named blockers live in
 * ../core/orchestratorExecution.ts.
 */
export * from "./d1";
export * from "./do";
export * from "./doHost";
export * from "./budget";
