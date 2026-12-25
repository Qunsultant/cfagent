/**
 * Issue #7385 (#7383 absorbed, #6803 DO-exit) — the social
 * stores on D1 (migration 0011: `social_briefs`,
 * `social_drafts`, `social_pending_approvals`,
 * `social_pipeline_runs`).
 *
 * These records lived in the SessionQuota DO `social`
 * namespace (keys `social-brief:<date>`,
 * `social-draft:<date>:<channel>`,
 * `social-pending:<date>:<channel>`,
 * `social-pipeline-run:<runKey>`), reached through the raw
 * stub-fetch client in `src/agents/social/durableStores.ts`.
 * The interfaces are unchanged — SocialLedger,
 * PendingApprovalStore, SocialBriefStore, PipelineLedger —
 * only the backing store moves, so every caller (messaging
 * routes, orchestrator/scheduled-agent NLQ brief port, social
 * publish + pipeline goals) keeps its contract:
 * - a corrupt/malformed stored record reads as ABSENT, never
 *   as a minted draft/approval/brief/run (self-healing on the
 *   next write);
 * - a transport/store failure THROWS, so goal executors
 *   record the error and leave the goal due for retry;
 * - factories return null when AGENT_DB is unbound, so
 *   callers fail closed instead of writing to nowhere (the
 *   namespace factories' contract, preserved).
 *
 * Zero data migration (owner rule): the tables start empty.
 * Briefs are re-provisioned, pending approvals re-requested,
 * drafts rebuilt from the brief; pipeline stages re-run
 * idempotently.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { and, eq } from "drizzle-orm";
import { createDrizzleD1Db } from "../../../data/d1QueryLogger";
import { agentDb } from "../../../config/agentDb";
import {
  socialBriefs,
  socialDrafts,
  socialPendingApprovals,
  socialPipelineRuns,
} from "../../../data/drizzleSchema";
import type { Env } from "../../../types";
import { KNOWN_SOCIAL_CHANNELS } from "../core/socialConfig";
import { isBriefDate, type SocialDraft } from "../core/socialDraft";
import { isSocialDraft, type SocialLedger } from "./socialLedger";
import type { PendingApproval, PendingApprovalStore } from "../core/socialApprovals";
import { SOCIAL_BRIEF_MAX_CHARS, type SocialBriefStore } from "../ports/socialBriefStore";
import type {
  PipelineLedger,
  PipelineRunRecord,
} from "../../supraflo/core/pipeline";

/** Drizzle D1 database object carrying the social tables. */
export type SocialDb = DrizzleD1Database<{
  socialBriefs: typeof socialBriefs;
  socialDrafts: typeof socialDrafts;
  socialPendingApprovals: typeof socialPendingApprovals;
  socialPipelineRuns: typeof socialPipelineRuns;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1SocialDb(d1: D1Database): SocialDb {
  return createDrizzleD1Db(d1, {
    schema: {
      socialBriefs,
      socialDrafts,
      socialPendingApprovals,
      socialPipelineRuns,
    },
  });
}

function isPendingApproval(value: unknown): value is PendingApproval {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as PendingApproval).date === "string" &&
    typeof (value as PendingApproval).channel === "string" &&
    typeof (value as PendingApproval).draftId === "string" &&
    typeof (value as PendingApproval).requestedAtMs === "number"
  );
}

function isPipelineRunRecord(value: unknown): value is PipelineRunRecord {
  if (typeof value !== "object" || value === null) return false;
  const r = value as PipelineRunRecord;
  if (
    typeof r.pipelineId !== "string" ||
    typeof r.runKey !== "string" ||
    typeof r.date !== "string" ||
    (r.status !== "completed" && r.status !== "skipped" && r.status !== "failed") ||
    typeof r.stages !== "object" ||
    r.stages === null
  ) {
    return false;
  }
  if (r.brief !== undefined && typeof r.brief !== "string") return false;
  return Object.values(r.stages).every(
    (s) => s === "completed" || s === "skipped" || s === "failed",
  );
}

/** D1-backed SocialLedger over `social_drafts`. */
export function createD1SocialLedger(db: SocialDb): SocialLedger {
  const ledger: SocialLedger = {
    async getDraft(date: string, channel: string) {
      const rows = await db
        .select()
        .from(socialDrafts)
        .where(and(eq(socialDrafts.date, date), eq(socialDrafts.channel, channel)))
        .limit(1);
      const row = rows[0];
      if (!row) return undefined;
      try {
        const value: unknown = JSON.parse(row.draftJson);
        return isSocialDraft(value) ? value : undefined;
      } catch {
        return undefined;
      }
    },
    async putDraft(draft: SocialDraft) {
      const row = {
        date: draft.date,
        channel: draft.channel,
        status: draft.status,
        draftJson: JSON.stringify(draft),
        updatedAtMs: Date.now(),
      };
      await db
        .insert(socialDrafts)
        .values(row)
        .onConflictDoUpdate({
          target: [socialDrafts.date, socialDrafts.channel],
          set: row,
        });
    },
    async listDrafts(date: string) {
      const out: SocialDraft[] = [];
      for (const channel of KNOWN_SOCIAL_CHANNELS) {
        const draft = await ledger.getDraft(date, channel);
        if (draft) out.push(draft);
      }
      return out;
    },
  };
  return ledger;
}

/** D1-backed PendingApprovalStore over `social_pending_approvals`. */
export function createD1PendingApprovalStore(
  db: SocialDb,
): PendingApprovalStore {
  return {
    async recordPending(approval: PendingApproval) {
      const row = {
        date: approval.date,
        channel: approval.channel,
        draftId: approval.draftId,
        requestedAtMs: approval.requestedAtMs,
        deliveredDraftId: approval.deliveredDraftId ?? null,
      };
      await db
        .insert(socialPendingApprovals)
        .values(row)
        .onConflictDoUpdate({
          target: [socialPendingApprovals.date, socialPendingApprovals.channel],
          set: row,
        });
    },
    async listPending(date: string) {
      const out: PendingApproval[] = [];
      for (const channel of KNOWN_SOCIAL_CHANNELS) {
        const rows = await db
          .select()
          .from(socialPendingApprovals)
          .where(
            and(
              eq(socialPendingApprovals.date, date),
              eq(socialPendingApprovals.channel, channel),
            ),
          )
          .limit(1);
        const row = rows[0];
        if (!row) continue;
        const pending: PendingApproval = {
          date: row.date,
          channel: row.channel,
          draftId: row.draftId,
          requestedAtMs: row.requestedAtMs,
          ...(row.deliveredDraftId
            ? { deliveredDraftId: row.deliveredDraftId }
            : {}),
        };
        if (isPendingApproval(pending)) out.push(pending);
      }
      return out;
    },
    async clearPending(date: string, channel: string) {
      await db
        .delete(socialPendingApprovals)
        .where(
          and(
            eq(socialPendingApprovals.date, date),
            eq(socialPendingApprovals.channel, channel),
          ),
        );
    },
  };
}

/** D1-backed SocialBriefStore over `social_briefs`. */
export function createD1SocialBriefStore(db: SocialDb): SocialBriefStore {
  return {
    async getBrief(date: string) {
      if (!isBriefDate(date)) return null;
      const rows = await db
        .select()
        .from(socialBriefs)
        .where(eq(socialBriefs.date, date))
        .limit(1);
      const row = rows[0];
      return row && typeof row.text === "string" ? row.text : null;
    },
    async putBrief(date: string, text: string) {
      if (!isBriefDate(date)) {
        throw new Error(
          `social brief: invalid date "${date}" (expected YYYY-MM-DD)`,
        );
      }
      if (typeof text !== "string" || !text.trim()) {
        throw new Error("social brief: text must be a non-empty string");
      }
      if (text.length > SOCIAL_BRIEF_MAX_CHARS) {
        throw new Error(
          `social brief: text must be ${SOCIAL_BRIEF_MAX_CHARS} characters or fewer`,
        );
      }
      const row = { date, text, updatedAtMs: Date.now() };
      await db
        .insert(socialBriefs)
        .values(row)
        .onConflictDoUpdate({ target: socialBriefs.date, set: row });
    },
  };
}

/** D1-backed PipelineLedger over `social_pipeline_runs`. */
export function createD1SocialPipelineLedger(db: SocialDb): PipelineLedger {
  return {
    async getRun(runKey: string) {
      const rows = await db
        .select()
        .from(socialPipelineRuns)
        .where(eq(socialPipelineRuns.runKey, runKey))
        .limit(1);
      const row = rows[0];
      if (!row) return null;
      try {
        const parsed: unknown = JSON.parse(row.recordJson);
        return isPipelineRunRecord(parsed) ? parsed : null;
      } catch {
        return null;
      }
    },
    async putRun(record: PipelineRunRecord) {
      const row = {
        runKey: record.runKey,
        pipelineId: record.pipelineId,
        date: record.date,
        status: record.status,
        recordJson: JSON.stringify(record),
        updatedAtMs: Date.now(),
      };
      await db
        .insert(socialPipelineRuns)
        .values(row)
        .onConflictDoUpdate({ target: socialPipelineRuns.runKey, set: row });
    },
  };
}

/**
 * Resolve the durable social draft/approval stores from env.
 * Null when AGENT_DB is unbound — callers fail closed (the
 * namespace factory's contract, preserved on D1).
 */
export function createSocialStoresFromEnv(
  env: Env,
): { ledger: SocialLedger; approvals: PendingApprovalStore } | null {
  const binding = agentDb(env);
  if (!binding) return null;
  const db = createD1SocialDb(binding);
  return {
    ledger: createD1SocialLedger(db),
    approvals: createD1PendingApprovalStore(db),
  };
}

/** Resolve the social brief store from env; null when AGENT_DB is unbound. */
export function createSocialBriefStoreFromEnv(
  env: Env,
): SocialBriefStore | null {
  const binding = agentDb(env);
  if (!binding) return null;
  return createD1SocialBriefStore(createD1SocialDb(binding));
}

/** Resolve all durable social pipeline stores from env; null when AGENT_DB is unbound. */
export function createSocialPipelineStoresFromEnv(env: Env): {
  store: SocialLedger;
  approvals: PendingApprovalStore;
  briefStore: SocialBriefStore;
  ledger: PipelineLedger;
} | null {
  const binding = agentDb(env);
  if (!binding) return null;
  const db = createD1SocialDb(binding);
  return {
    store: createD1SocialLedger(db),
    approvals: createD1PendingApprovalStore(db),
    briefStore: createD1SocialBriefStore(db),
    ledger: createD1SocialPipelineLedger(db),
  };
}
