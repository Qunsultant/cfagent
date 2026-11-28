### SupraHub brand migration (#6709)

- Brand mark, copilot/chat/search copy, referral/social copy, and the email
  footer now read from the brand manifest through the BrandPort; the visible
  brand is SupraHub (was NextGenTP). Renames are config edits in
  `config/brand.json`, no code change.
- Capability map gains a fourteenth capability, SupraSec (Safety, Partial,
  surfaces SecurityHub), a SupraStack column (platform and owner per
  capability), and a features-without-a-capability section.
- Dead brand tokens removed: the three `--brand-*` CSS tokens (zero
  consumers) and the `BRAND` re-export in `designTokens.ts` (nothing
  imported `BRAND` through it); no generator change.
- `docs/architecture/enterprise/supralab.md` updated to fourteen capabilities.
