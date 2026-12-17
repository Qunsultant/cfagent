/**
 * SupraPub brief entry (@supra/pub/brief) — slice 5 of #7579:
 * social brief port only, so leaf consumers (nlq execution) do
 * not drag the delivery adapter graph into their bundle.
 */
export {
  SOCIAL_BRIEF_MAX_CHARS,
  resolveBriefDate,
  type SocialBriefStore,
} from "./ports/socialBriefStore";
