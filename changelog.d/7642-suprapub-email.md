### SupraPub email channel consolidation (#7579 slice 3, #7642)

Moved the email channel into the SupraPub home: Cloudflare EMAIL
sender + port, lifecycle email, digest pass/content, provisioning
welcome, options-run email, and the per-user email destination now
live in `src/supra/suprapub/{adapters,ports}/` behind the one
transport port and the `@supra/pub` barrel; the `src/services/`
homes are deleted and zero old-path imports are pinned by test.
Added the `pub_email_channel` door (REST `GET /api/v2/pub/email` +
MCP, one Zod schema, short capability slug standard). cfpay
`email.send` remains the cfpay boundary, consumed never duplicated.
No behaviour change; deploy held, no live proof claimed.
