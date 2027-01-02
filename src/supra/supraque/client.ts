/**
 * Browser-safe public surface of SupraQue (#7665 slice 1).
 * The @supra/que barrel is the server surface (ports, adapters,
 * DLQ); client-reachable code imports pure stage vocabulary from
 * @supra/que/client only, so the server graph stays out of the
 * browser bundle (#8328). Event consumers live on
 * @supra/que/consumers.
 */
export { STAGE_NAMES, type StageName } from "./ports/stageName";
