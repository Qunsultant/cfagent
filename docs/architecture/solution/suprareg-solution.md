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

## Screener old-naming/door removal (#7949)

Capability document: [docs/supra/suprareg.md](../../supra/suprareg.md). The operation catalogue derives the 13 screener entries through OPERATION_CATALOGUE / operationEntries() from the one SupraRes definition (#7949 old-naming/door removal); screener door names are never hand-carried in the catalogue. SupraReg is information-only; generation is build-time from the one schema (CISO #8116, CTO consumes via #8157).
