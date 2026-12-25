### Changed

- Hub reallocation (owner ruling 2026-12-17): SupraAud and SupraIVV
  move SecHub → GRCHub (GRC independence triad: SupraPre + SupraAud +
  SupraIVV); SupraDoc and SupraPub move TekHub → OpsHub (run-and-deliver;
  TekHub keeps runtime stewardship, the SupraTik pattern); SupraPre stays
  GRCHub, SupraExe stays OpsHub (separation of duties: GRC gates, Ops
  executes); SecHub is now SupraSec + SupraWho only. Capability
  documents no longer state hub/owner allocation — allocation lives in
  `docs/supra/suprahub.md` §1/§3 and each hub's own document
  (`docs/supra/hubs/grchub.md`, `docs/supra/hubs/opshub.md` created).
  Schema directories moved to match (`sechub/` → `grchub/`,
  `tekhub/` → `opshub/` for the four capabilities); zero DDL.
