# SupraReg design

Capability: SupraReg (`docs/supra/suprareg.md`). Ways:
`docs/supra/supraways/suprareg-supraway.md` where present.

## Default screener preset definitions (#8015)

Design: the catalogue holds the one declarative definition of the
default screener preset set
(`src/supra/suprareg/catalogue/screenerPresets.ts`, exported from
the catalogue barrel). SupraReg is definition-only here: it owns
the stable `system:<slug>` ids and criteria; SupraRes owns seeding
them into the D1 preset ledger as `scope='system'` rows,
clone/customize, and run-time resolution. No second preset
definition lives in SupraRes, the client, or seed SQL.
