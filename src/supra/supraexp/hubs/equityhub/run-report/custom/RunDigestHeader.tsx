/**
 * Custom run digest header (#7838 Slice 2).
 *
 * Why custom: the morning-digest style summary composes run metadata
 * (universe, provider, scanned/matched, time) into one narrative
 * line — cross-field presentation beyond the response schema. Fields
 * arrive as props; missing values are omitted, never fabricated.
 */
import React from "react";
import { Text } from "../../../../seam";

export interface RunDigestData {
  universe: string | null;
  provider: string | null;
  totalScanned: number | null;
  matchedCount: number | null;
  scannedAt: string | null;
}

export function RunDigestHeader({ run }: { run: RunDigestData | null }) {
  if (!run) return null;
  const line =
    [
      run.universe,
      run.provider,
      run.totalScanned !== null ? `${run.totalScanned} scanned` : null,
      run.matchedCount !== null ? `${run.matchedCount} matched` : null,
      run.scannedAt,
    ]
      .filter(Boolean)
      .join(" · ") || "Latest screener run";
  return (
    <section data-section-id="equityhub.run-digest" data-section-kind="custom">
      <Text size={200} block>
        {line}
      </Text>
    </section>
  );
}
