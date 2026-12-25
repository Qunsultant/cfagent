### Fixed

- **Blank page after sign-in (Qunsultant/cfagent#8514):** SupraExp owns the sign-in experience vocabulary through `@supra/exp/doors`; the wrong-shaped `@supra/sec/client` entry from #8517 is removed and archived, quota families come from the API door response, and the required client-graph gate fails on any `node:` or `@supra/sec` barrel/client import reachable from the client.
