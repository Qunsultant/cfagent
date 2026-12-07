### Fixed

- **Feed failures now name their cause (Qunsultant/cfagent#7316):** a failed feed run carries its scrubbed `errorMessage` through `FeedRunResult` to the `feed.pull` step error, so the job history names the provider failure (for example `Alpaca batch quotes HTTP 401 (feed=default)`) instead of only `(25 requested, 0 received)`. The DO sql handle on the feed capture deps is deprecated in place (`@deprecated`, superseded by the D1 capture port); no behavior change.
