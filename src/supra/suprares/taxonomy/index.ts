/**
 * Shared options-catalog barrel (#7543; barrel-only imports).
 *
 * The vocabulary implementation converged into core/ by #8007
 * (core/strategyVocabulary.ts); this entry re-exports it so the
 * @supra/res/taxonomy door every consumer imports is unchanged.
 * One implementation — this file carries no logic of its own.
 */
export * from "../core/strategyVocabulary";
