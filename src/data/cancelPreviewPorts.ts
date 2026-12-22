/**
 * Issue #5034 — Port & in-memory adapter for `mas_cancel_previews` (#3885).
 */
export const CANCEL_ALL_PREVIEW_TTL_MS = 120_000;

export interface CancelPreviewRecord {
  token: string;
  ids: string[];
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
}

/** #7530 DO-exit: async port — D1 adapter in SupraFlo home; in-memory twin below. */
export interface CancelPreviewStore {
  save(record: Omit<CancelPreviewRecord, "usedAt">): Promise<void>;
  find(token: string): Promise<CancelPreviewRecord | null>;
  markUsed(token: string, usedAt: string): Promise<void>;
}

export function createInMemoryCancelPreviewStore(): CancelPreviewStore {
  const rows = new Map<string, CancelPreviewRecord>();
  return {
    async save(record) {
      rows.set(record.token, { ...record, usedAt: null });
    },
    async find(token) {
      return rows.get(token) ?? null;
    },
    async markUsed(token, usedAt) {
      const existing = rows.get(token);
      if (existing) existing.usedAt = usedAt;
    },
  };
}
