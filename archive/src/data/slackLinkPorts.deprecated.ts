// @deprecated Archived 2026-12-23 (#7666 slice 3): superseded by src/supra/suprasec/ports/slackLinkPorts.ts; consumers import @supra/sec. #CISO-bhdm
/**
 * Slack principal-link port (#7385) — the deterministic contract
 * for Slack identity links, owned by the data layer so the D1
 * adapter (d1SlackLinkAdapter.ts) never imports trading code
 * (trading boundary #290). The trading channel intake re-exports
 * these types for its callers.
 */
import type { ChannelTier } from "@supra/sec/identity/emailPrincipals";

export interface SlackPrincipalLink {
  login: string;
  tier: ChannelTier;
  linkedAt: string;
}

export interface SlackLinkCodeRecord {
  teamId: string;
  userId: string;
}

export interface SlackPrincipalLinkStore {
  getLink(teamId: string, userId: string): Promise<SlackPrincipalLink | null>;
  putLink(teamId: string, userId: string, link: SlackPrincipalLink): Promise<void>;
  /** Issue a connect code for (teamId, userId). `now` is injectable for tests. */
  issueLinkCode(teamId: string, userId: string, now?: number): Promise<{ code: string; expiresAt: number }>;
  /** Atomically consume a code: returns its Slack user exactly once. */
  consumeLinkCode(code: string, now?: number): Promise<SlackLinkCodeRecord | null>;
}
