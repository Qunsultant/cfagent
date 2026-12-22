/**
 * Issue #3887 / #5034 — the continuation ladder's durable state.
 *
 * Re-exports the port (`src/data/ladderStatePorts.ts`) and the D1
 * adapter (SupraExe home, #7530 DO-exit consumer move).
 */
export {
  createInMemoryLadderStateStore,
  type LadderStateStore,
  type StoredLadderRung,
  type StoredLadderState,
} from "../data/ladderStatePorts";
export { createD1LadderStateStore } from "../supra/supraexe/adapters/d1LadderStateAdapter";
