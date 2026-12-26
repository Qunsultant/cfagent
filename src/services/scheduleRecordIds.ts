/**
 * Schedule-duty record identities (leaf): the ledger jobIds/crons
 * for the renewal, retention, and watchdog duties, shared by the
 * duty modules and the run-record identity resolvers.
 */
export const RENEWAL_DISPATCH_CRON = "0 3 * * *";
export const TOKEN_RENEWAL_RECORD_ID = "token-renewal";
export const RETENTION_DISPATCH_CRON = "0 4 * * *";
export const RETENTION_RECORD_ID = "retention";
export const SCHEDULE_WATCHDOG_RECORD_ID = "schedule-watchdog";
export const SCHEDULE_WATCHDOG_HEARTBEAT_JOB_ID = "schedule-watchdog-heartbeat";
