/**
 * Browser-safe public surface of SupraRev (#8328): pure monetization
 * gate vocabulary only; the @supra/rev barrel is the server surface.
 */
export {
  CfPayMonetizationGate,
  type CommercialAccount,
  type RunTrigger,
  type ScheduleKind,
  type ScreenerFamily,
} from "./core/cfpayMonetization";
