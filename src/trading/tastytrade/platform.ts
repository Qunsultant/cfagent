/**
 * Delegate-only re-export (#8042 split): Tastytrade execution lives in
 * SupraExe, data reads in SupraTap. Archive after importers repoint
 * (Qunsultant/cfagent#8050); no logic here.
 */
export { TastytradeTradingPlatform } from "@supra/exe";
