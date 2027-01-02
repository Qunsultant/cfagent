/**
 * Issue #5034 — Port & in-memory adapter for `mas_ladder_states` (#3887).
 */
export interface StoredLadderRung {
  rungIndex: number;
  limitPrice: number;
  quantity: number;
  orderId: string | null;
  clientOrderId: string;
}

export interface StoredLadderState {
  ladderId: string;
  symbol: string;
  entryMode: "baseBreakout";
  specJson: string;
  planJson: string;
  placed: StoredLadderRung[];
  committedNotional: number;
  stoppedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** #7530 DO-exit: async port — D1 adapter in SupraExe home; in-memory twin below. */
export interface LadderStateStore {
  save(state: StoredLadderState): Promise<void>;
  load(ladderId: string): Promise<StoredLadderState | null>;
}

export function createInMemoryLadderStateStore(): LadderStateStore {
  const rows = new Map<string, StoredLadderState>();
  return {
    async save(state) {
      rows.set(state.ladderId, {
        ...state,
        placed: state.placed.map((r) => ({ ...r })),
      });
    },
    async load(ladderId) {
      return rows.get(ladderId) ?? null;
    },
  };
}
