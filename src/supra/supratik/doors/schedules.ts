/**
 * SupraTik doors — schedules (#7215, #8306).
 *
 * The schedules route family and its helpers now live in this
 * capability folder (./schedulesHandler.ts, moved from
 * src/server/routes/handlers/schedules.ts in slice D). Paths and
 * contracts are unchanged; this door is the barrel's re-export of
 * that one home — no second route table lives here.
 */
export * from "./schedulesHandler";
