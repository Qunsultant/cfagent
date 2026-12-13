### SupraTik dispatcher move — portable goal-tick engine

- Extract the goal-tick evaluation loop from `ScheduledAgent.onCron` into `src/supra/supratik/core/tickEngine.ts` behind explicit ports (#7603, first slice of #7602). ScheduledAgent remains the host adapter; Worker Cron and heartbeat alarm firers, tick records, and goal semantics are unchanged. No cutover in this slice.
