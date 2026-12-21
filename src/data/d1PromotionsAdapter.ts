/**
 * src/data/d1PromotionsAdapter.ts — issue #7980 (#7456 PR3):
 * the D1 implementation of AsyncPromotionsPort over
 * mas_promotions, binding the generic D1 repository engine
 * to the family's drizzle table. readActiveCheck returns
 * the exact snapshot shape of the DO readPromotionsActiveCheck
 * (snake_case in-flight rows, per-stage counts) so the
 * active-check route's response is unchanged at cutover.
 */
import { masPromotions } from "./drizzleSchema";
import {
  D1RepositoryAdapter,
  type D1RepositoryDb,
} from "./d1RepositoryAdapter";
import type {
  AsyncPromotionsPort,
  PromotionRecord,
} from "./promotionsPorts";
import type { PromotionsActiveCheckSnapshot } from "./promotionsReadAdapter";

export class D1PromotionsAdapter
  extends D1RepositoryAdapter<PromotionRecord>
  implements AsyncPromotionsPort
{
  constructor(db: D1RepositoryDb) {
    super(db, {
      tableName: "mas_promotions",
      table: masPromotions,
      idField: "id",
    });
  }

  async readActiveCheck(): Promise<PromotionsActiveCheckSnapshot> {
    const inFlight = await this.findMany({
      where: {
        $or: [
          { stage: "shadow" },
          { stage: "partial" },
          { stage: "full" },
        ],
      },
      orderBy: "created_at ASC",
    });
    const all = await this.findMany();
    const counts = new Map<string, number>();
    for (const row of all) {
      counts.set(row.stage, (counts.get(row.stage) ?? 0) + 1);
    }
    return {
      inFlight: inFlight.map((r) => ({
        id: r.id,
        candidate_id: r.candidateId,
        stage: r.stage,
        stage_started_at: r.stageStartedAt,
        created_at: r.createdAt,
      })),
      byStage: [...counts.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([stage, count]) => ({ stage, count })),
    };
  }
}
