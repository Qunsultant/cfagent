### Fixed

- **Configured providers seed enabled (#8547, SupraTap):** alpaca/etrade/yahoo/nasdaq (plus ishares/wikipedia rows) now seed `lifecycleState: "enabled"` with the enabled flag on, so a fresh DB resolves quotes/history/universe through the registry gate with no manual lifecycle act (owner ruling 2026-12-24: providers enabled all the time, platform must work). Descriptor-only public/tastytrade/ibkr stay `registered` + disabled until their data adapters land. Existing DB rows untouched (insert-missing-only seeding). #CISO-bhdm
