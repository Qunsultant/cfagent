### Changed

- **SupraPub `pub_send` channel dispatch is one Strategy per channel (Qunsultant/cfagent#8831):** the hand Slack/email/webhook/social if/else chain in `src/supra/suprapub/doors/sendDoors.ts` is replaced by channel strategies behind the `ports/sendChannelStrategy.ts` port, resolved through one dispatch map that refuses a duplicate or missing channel by name. Behavior, operation names, scopes, and refusal reasons are unchanged; strategies prepare or explicitly refuse before any claim, and claiming/recording/retry stay in the one `deliverOnce` contract.
