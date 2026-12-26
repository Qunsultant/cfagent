import { and, count, desc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { masDiscoveryAlerts } from "./drizzleSchema";
import type {
  DiscoveryAlertRecord,
  DiscoveryAlertRecordInput,
  DiscoveryAlertStore,
} from "./discoveryAlertPorts";
import type { OptionThesis } from "../trading/options/strategyRequest";

export type DiscoveryAlertDb = DrizzleD1Database<{
  masDiscoveryAlerts: typeof masDiscoveryAlerts;
}>;
export function createD1DiscoveryAlertDb(d1: D1Database): DiscoveryAlertDb {
  return createDrizzleD1Db(d1, { schema: { masDiscoveryAlerts } });
}

export class D1DiscoveryAlertStore implements DiscoveryAlertStore {
  constructor(private readonly db: DiscoveryAlertDb) {}
  async hasAlerted(
    scopeKey: string,
    symbol: string,
    thesis: OptionThesis,
    day: string,
  ): Promise<boolean> {
    const rows = await this.db
      .select({ id: masDiscoveryAlerts.id })
      .from(masDiscoveryAlerts)
      .where(
        and(
          eq(masDiscoveryAlerts.scopeKey, scopeKey),
          eq(masDiscoveryAlerts.symbol, symbol),
          eq(masDiscoveryAlerts.thesis, thesis),
          eq(masDiscoveryAlerts.day, day),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }
  async countForDay(scopeKey: string, day: string): Promise<number> {
    const [row] = await this.db
      .select({ value: count() })
      .from(masDiscoveryAlerts)
      .where(and(eq(masDiscoveryAlerts.scopeKey, scopeKey), eq(masDiscoveryAlerts.day, day)));
    return Number(row?.value ?? 0);
  }
  async record(input: DiscoveryAlertRecordInput): Promise<DiscoveryAlertRecord> {
    const id = `disc_alert_${crypto.randomUUID()}`;
    await this.db.insert(masDiscoveryAlerts).values({
      id,
      runId: input.runId,
      scopeKey: input.scopeKey,
      symbol: input.symbol,
      thesis: input.thesis,
      score: input.discoveryScore,
      day: input.day,
      evidence: input.evidence,
      firedSignals: JSON.stringify(input.firedSignals),
      createdAt: input.createdAt,
    });
    return { ...input, id };
  }
  async list(scopeKey: string, options: { limit?: number } = {}): Promise<DiscoveryAlertRecord[]> {
    const rows = await this.db
      .select()
      .from(masDiscoveryAlerts)
      .where(eq(masDiscoveryAlerts.scopeKey, scopeKey))
      .orderBy(desc(masDiscoveryAlerts.createdAt))
      .limit(options.limit ?? 25);
    return rows.map((row) => ({
      id: row.id,
      runId: row.runId,
      scopeKey: row.scopeKey,
      symbol: row.symbol,
      thesis: row.thesis as OptionThesis,
      discoveryScore: row.score,
      day: row.day,
      evidence: row.evidence,
      firedSignals: JSON.parse(row.firedSignals),
      createdAt: row.createdAt,
    }));
  }
}
