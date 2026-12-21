### Added

- **SupraReg operation auto-catalogue (Qunsultant/cfagent#7793):** one operation declaration shape (`defineOperation`, canonical `api_<slug>_<op>` / `mcp_<slug>_<op>` derivation) in the SupraReg catalogue home, and `OPERATION_CATALOGUE` behind `@supra/reg/operations` aggregating the SupraTik, SupraPub, SupraSec, SupraRes screener, SupraSet, SupraLin, and SupraDoc door declarations — one import + one family adapter per capability, so a new operation in any capability registry auto-appears with no per-operation list edit. SupraSet/SupraLin endpoint and tool lists now derive from their new `*_DOOR_OPERATIONS` declarations; SupraDoc operations declare method/path/scope/output beside their input schemas. Census pin `tests/suprareg_operation_catalogue_7793.test.ts` (suprareg-SW-1) proves every declaration is catalogued and vice versa.

Version bump: minor
