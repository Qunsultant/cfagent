### Changed

- Cut over order preview boundary math (`alpaca/platform`, `etrade/platform`), Apple ES256 client-secret JWTs (`appleClientSecret`), schedule UTC cron validation (`cronTime`), retry execution (`resilience`), and OAuth 2.1 PKCE generation (`oauth2Core`) onto `big.js`, `jose`, `croner`, `cockatiel`, and `oauth4webapi` (`Part of #7352`).
