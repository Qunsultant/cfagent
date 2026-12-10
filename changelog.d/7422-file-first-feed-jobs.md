### Fixed

- Feed jobs now run from the file catalogue when the `feedJobUseStoredDefinitions` switch is off (the default): no definitions-store read or write reaches D1 on any feed path (door list, MCP run, REST run, scheduled ensure), so the definitions table's state can no longer block a run (#7422). The switch resolves env `FEED_JOB_USE_STORED_DEFINITIONS` > D1 `feedJob:useStoredDefinitions` > file default `false` and is managed through the one Feed Jobs config surface; ON preserves the stored-definitions behavior.
