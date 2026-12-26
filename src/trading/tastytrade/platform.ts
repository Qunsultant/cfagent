/**
 * Delegate-only re-export (#8042 split): Tastytrade execution lives in
 * SupraExe, data reads in SupraTap. Archive after importers repoint
 * (Qunsultant/cfagent#8050); no logic here.
 */
export * from "../../supra/supraexe/adapters/brokers/tastytrade/platform";
