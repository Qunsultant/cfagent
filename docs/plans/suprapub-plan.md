# SupraPub plan

Programme: #7579 (delivery consolidation into one SupraPub home).
Capability doc: `docs/supra/suprapub.md`; solution:
`docs/architecture/solution/suprapub-solution.md`; way:
`docs/supra/supraways/suprapub-supraway.md`.

## Current slice

- #8741: operations onto the one CFO/CTO definition
  (`defineDoor` schema/permission/service, CFO #8523/#8695,
  CTO #8578); MCP through `registerDoors`; SupraSec scopes
  derived from the one access declaration.

## Named residue (owning issues, never claimed done)

- Capability-definition identity/data/UI/test-invariant
  generation beyond operations: CTO #8116 pipeline.
- REST gateway registrar family migration: CTO #7677 sequence.
- `pub_*` rename to `api_pub_*`/`mcp_pub_*`: separate rename
  slice after definition conformance.
- Docker/live proof: production deploy held, merged != live;
  Docker Scalar/MCP Explorer proof owed after merge.
