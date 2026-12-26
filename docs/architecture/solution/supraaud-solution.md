# SupraAud solution — audit verdicts and track records

Capability: SupraAud (`docs/supra/supraaud.md`). Ways:
`docs/supra/supraways/supraaud-supraway.md`. Allocation:
`docs/supra/suprahub.md` §1.

SupraAud owns the security-audit store, hash-chain integrity, gate,
tamper alert, and audit reporting doors, consumed through the
`@supra/aud` barrel alias only. Schema lives in the per-capability
file `src/data/schema/grchub/supraaud.ts` behind the
`src/data/drizzleSchema.ts` barrel (#7895 schema split).
