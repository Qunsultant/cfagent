### Changed

- **Options-chain shards now run only as engine units (Qunsultant/cfagent#7012):** the old `shard.execute` executor path for options chains is retired — `planShardAdvance` plans nothing for options chains, and the `shard.execute` row handler refuses options shard rows by name (`options_shard_retired`), so no `shard.execute` row is minted or executed on the options-chain path. The shards run as engine units through the engine's `planStageFanout` on the `options-chain:<chainId>` job. Stock sharded chains keep the old planner and handler, unchanged.
