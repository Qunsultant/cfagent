### Added

- **SupraHub capability directory structure (Qunsultant/cfagent#7631):** one home per ownable capability under `src/supra/<capability>/` (`core/ ports/ adapters/ doors/` + barrel + `@supra/<alias>` + ESLint barrel boundary) for the full SupraPod base and remaining ownable capabilities; 18 homes created, structural gaps filled in 6 existing homes, SupraReg/SupraSec registered in-flight (not duplicated), SupraSet registered exists (home merged in PR #7663) in the one structure index `src/supra/structureIndex.ts`. Structure only — no code moves, no behaviour change.
