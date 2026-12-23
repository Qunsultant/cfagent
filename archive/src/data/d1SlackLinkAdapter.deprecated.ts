// @deprecated Archived 2026-12-23 (#7666 slice 3): superseded by src/supra/suprasec/adapters/d1SlackLinkAdapter.ts; consumers import @supra/sec. #CISO-bhdm
/**
 * Issue #7385 (#7383 absorbed, #6803 DO-exit) — Slack
 * principal links on D1 (migration 0011:
 * `iaaa_slack_principal_links`; link codes + the single-use
 * code claim on `iaaa_claims`, bucket
 * `slack_principal_links`).
 *
 * The link records lived in the SessionQuota DO
 * `slack_principal_links` bucket (keys
 * `link:<teamId>:<userId>`, `code:<code>`,
 * `code-claim:<code>`). The SlackPrincipalLinkStore contract
 * is unchanged; only the backing store moves:
 * - unlinked users resolve to null (fail closed, no default
 *   tier);
 * - a connect code is single-use: the atomic `code-claim`
 *   claim decides the winner, anything but "consumed" fails
 *   the spend closed;
 * - when AGENT_DB is unbound the store reads as empty —
 *   resolution fails closed rather than throwing (the DO
 *   factory's contract, preserved).
 *
 * Zero data migration (owner rule): the table starts empty;
 * every linked user re-links through the DM `link` code flow.
 */
import { type DrizzleD1Database } from "drizzle-orm/d1";
import { and, eq } from "drizzle-orm";
import { createDrizzleD1Db } from "./d1QueryLogger";
import { iaaaSlackPrincipalLinks } from "./drizzleSchema";
import { createD1ClaimDb, createD1ClaimPort } from "./d1ClaimAdapter";
import type { Env } from "../types";
import { isTier } from "@supra/sec/identity/emailPrincipals";
import type {
  SlackLinkCodeRecord,
  SlackPrincipalLink,
  SlackPrincipalLinkStore,
} from "./slackLinkPorts";

/** Connect-code lifetime: 10 minutes (single-use, see intake). */
export const SLACK_LINK_CODE_TTL_MS = 10 * 60 * 1000;
/** The iaaa_claims bucket holding link codes and code claims. */
export const SLACK_LINK_STORE_NAMESPACE = "slack_principal_links" as const;

/** Drizzle D1 database object carrying the slack-links table. */
export type SlackLinkDb = DrizzleD1Database<{
  iaaaSlackPrincipalLinks: typeof iaaaSlackPrincipalLinks;
}>;

/** Build the Drizzle D1 database object from a bound D1 client. */
export function createD1SlackLinkDb(d1: D1Database): SlackLinkDb {
  return createDrizzleD1Db(d1, { schema: { iaaaSlackPrincipalLinks } });
}

const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L ambiguity

function generateLinkCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(
    bytes,
    (b) => CODE_ALPHABET[b % CODE_ALPHABET.length],
  ).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4)}`;
}

function normalizeLinkCode(code: string): string {
  return (code || "").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

interface LinkCodePayload extends SlackLinkCodeRecord {
  expiresAt: number;
}

/** D1-backed SlackPrincipalLinkStore. */
export function createD1SlackPrincipalLinkStore(
  env: Env,
): SlackPrincipalLinkStore {
  if (!env.AGENT_DB) {
    // Fail closed, never throw: nobody is linked, no code confirms.
    return {
      async getLink() {
        return null;
      },
      async putLink() {},
      async issueLinkCode(_teamId, _userId, now = Date.now()) {
        return {
          code: generateLinkCode(),
          expiresAt: now + SLACK_LINK_CODE_TTL_MS,
        };
      },
      async consumeLinkCode() {
        return null;
      },
    };
  }
  const db = createD1SlackLinkDb(env.AGENT_DB);
  const claims = createD1ClaimPort(createD1ClaimDb(env.AGENT_DB));
  const bucket = SLACK_LINK_STORE_NAMESPACE;
  const codeKey = (normalized: string) => `code:${normalized}`;

  return {
    async getLink(teamId, userId) {
      const rows = await db
        .select()
        .from(iaaaSlackPrincipalLinks)
        .where(
          and(
            eq(iaaaSlackPrincipalLinks.teamId, teamId),
            eq(iaaaSlackPrincipalLinks.userId, userId),
          ),
        )
        .limit(1);
      const row = rows[0];
      if (!row || !isTier(row.tier)) return null;
      const link: SlackPrincipalLink = {
        login: row.login,
        tier: row.tier,
        linkedAt: row.linkedAt,
      };
      return link;
    },

    async putLink(teamId, userId, link) {
      const row = {
        teamId,
        userId,
        login: link.login,
        tier: link.tier,
        linkedAt: link.linkedAt,
      };
      await db
        .insert(iaaaSlackPrincipalLinks)
        .values(row)
        .onConflictDoUpdate({
          target: [
            iaaaSlackPrincipalLinks.teamId,
            iaaaSlackPrincipalLinks.userId,
          ],
          set: row,
        });
    },

    async issueLinkCode(teamId, userId, now = Date.now()) {
      const expiresAt = now + SLACK_LINK_CODE_TTL_MS;
      const payload: LinkCodePayload = { teamId, userId, expiresAt };
      const ttlSeconds = Math.ceil(SLACK_LINK_CODE_TTL_MS / 1000) + 60;
      // The code record is a claim: a collision with a live code
      // regenerates instead of overwriting another user's code.
      for (let attempt = 0; attempt < 5; attempt++) {
        const code = generateLinkCode();
        const outcome = await claims.consume(
          bucket,
          codeKey(normalizeLinkCode(code)),
          JSON.stringify(payload),
          ttlSeconds,
        );
        if (outcome === "consumed") return { code, expiresAt };
        if (outcome === "unavailable") {
          throw new Error("slack link code store unavailable");
        }
      }
      throw new Error("slack link code generation collided repeatedly");
    },

    async consumeLinkCode(code, now = Date.now()) {
      const normalized = normalizeLinkCode(code);
      if (normalized.length === 0) return null;
      const raw = await claims.getClaim(bucket, codeKey(normalized));
      if (!raw) return null;
      let payload: LinkCodePayload;
      try {
        payload = JSON.parse(raw) as LinkCodePayload;
      } catch {
        return null;
      }
      if (!payload.teamId || !payload.userId || typeof payload.expiresAt !== "number") {
        return null;
      }
      if (now > payload.expiresAt) {
        await claims.release(bucket, codeKey(normalized));
        return null;
      }
      const outcome = await claims.consume(
        bucket,
        `code-claim:${normalized}`,
        "1",
        Math.ceil(SLACK_LINK_CODE_TTL_MS / 1000) + 60,
      );
      if (outcome !== "consumed") return null; // already spent, or store unreachable: fail closed
      await claims.release(bucket, codeKey(normalized));
      return { teamId: payload.teamId, userId: payload.userId };
    },
  };
}
