### Changed

- **Tastytrade data/execution split (Qunsultant/cfagent#8042):** SupraTap keeps the data-only broker platform (status/accounts/positions/quotes/order history); order preview (dry-run), human-approved execution, placement, and cancel move to `src/supra/supraexe/adapters/brokers/tastytrade/`, composing the data platform. Behaviour unchanged; no execution export remains in SupraTap.
