/**
 * SupraExe seeds (#8055) — declarative broker definitions land here
 * (broker rows, account types, modes), registered in SupraReg.
 * Empty until the broker move-in slices; structure only.
 */
export const SUPRAEXE_SEEDS = [] as const;
export const SEED_SET = { id: "supraexe-brokers", owner: "supraexe", dependencies: ["suprareg"], version: 1 } as const;
