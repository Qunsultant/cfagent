### Added

- Index-list refresh on the parameterized feed job (#6799): a live iShares holdings fetcher (IWM/IWB/IWV) bound as the feed job's holdings source, three scheduled group universe jobs (wikipedia weekly, holdings daily, listings weekly) replacing the standalone Nasdaq-100 universe job, and the index-refresh goals plus the J6 discrete-job wrapper retired; all feed-job parameters externalized to D1 config (`agent_feed_job_config`) and manageable through Platform Admin → Engine Tuning.
