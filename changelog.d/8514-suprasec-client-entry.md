### Fixed

- **Blank page after sign-in (Qunsultant/cfagent#8514):** server-only `node:async_hooks` no longer reaches the browser bundle through the SupraSec barrel. Client code imports pure vocabulary from the new browser-safe `@supra/sec/client` entry, and CI mechanically selects the client-graph gate test on every `src/` change so this leak class fails CI instead of blanking the page.
