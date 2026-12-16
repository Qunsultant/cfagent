### Added

- **SupraHub capability directory structure (Qunsultant/cfagent#7631):** one home per ownable capability under `src/supra/<capability>/` (`core/ ports/ adapters/ doors/` + barrel + `@supra/<alias>` + ESLint barrel boundary) for the full SupraPod base and remaining ownable capabilities; all 32 ownable capability homes registered in the one structure index `src/supra/structureIndex.ts`, remaining structural gaps filled as unions preserving main's code (no home duplicated). Structure only — no code moves, no behaviour change.
