/**
 * SupraPub draft entry (@supra/pub/draft) — #7884: the pure
 * social-draft formatting core only. Client-reachable consumers
 * (productMarketing via ProductHub) load this graph without the
 * door registry, whose handlers reach agent composition and
 * cannot bundle for the browser.
 */

export {
  CHANNEL_LIMITS,
  createDraft,
  formatDraftText,
  isBriefDate,
  type CreateDraftResult,
  type FormatResult,
  type SocialApprovalRecord,
  type SocialDraft,
  type SocialDraftStatus,
} from "./core/socialDraft";
