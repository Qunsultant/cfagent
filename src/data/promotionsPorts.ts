/**
 * src/data/promotionsPorts.ts — issue #7980 (#7456 PR3): the
 * mas_promotions port. The family had no port module: the
 * active-check read lived in promotionsReadAdapter.ts as raw
 * DO SQL, and promote/rollback/list reached the table through
 * getOrm() consumers. This module carries the record type and
 * the async (D1) port ONLY (ADR 0022 D-B: types, no store
 * client); D1PromotionsAdapter implements it over
 * mas_promotions in D1 via the generic D1 repository engine.
 *
 * The record mirrors the drizzle table (drizzleSchema.ts
 * masPromotions) field-for-field; stage defaults to "shadow"
 * and the JSON columns default to "{}" at the schema level.
 */
import type { AsyncFullRepositoryPort } from "./repositoryPorts";
import type { PromotionsActiveCheckSnapshot } from "./promotionsReadAdapter";

export interface PromotionRecord {
  id: string;
  candidateId: string;
  stage: string;
  stageStartedAt: string;
  baselineJson: string;
  appliedJson: string;
  lastCheckJson?: string | null;
  createdAt: string;
}

/** The async (D1) promotions port: full repository vocabulary
 *  plus the active-check snapshot read (#1257 / #4412). */
export interface AsyncPromotionsPort
  extends AsyncFullRepositoryPort<PromotionRecord> {
  /** In-flight promotions (shadow/partial/full, oldest first)
   *  plus per-stage counts — the active-check route's read,
   *  same shape as the DO readPromotionsActiveCheck. */
  readActiveCheck(): Promise<PromotionsActiveCheckSnapshot>;
}
