### Fixed
- Blank signed-in page: catalogue projections consume pure SupraRes seed definitions via `@supra/res/client`, keeping the server barrel out of the client bundle (#8912).
- Client import allow/block lists externalized in `config/full-verification.json` `clientImports` (block wins, `@supra/*` default-deny, config-only add/remove), enforced always by required `client-graph` full-verification step (#8912).
