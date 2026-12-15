/**
 * Issue #7743 — per-service defaults, defined once in SupraReg with the
 * catalogue. A service never defaults to one provider: e.g. stockscr
 * needs alpaca quotes + yahoo bars/fundamentals + nasdaq/ishares
 * universe/sectors/holdings. accountId is resolved per tenant at
 * runtime; the broker tuple (brokerId+mode+assetType+accountType)
 * defaults here so research and execution agree.
 */
export interface ServiceBrokerDefault {
  brokerId: string;
  mode: "paper" | "live";
  assetType: string;
  accountType: string;
}

export interface ServiceDefaults {
  serviceId: string;
  brokers: ServiceBrokerDefault[];
  providerIds: string[];
  universeId: string;
  channelIds: string[];
  sessionId: string;
  horizonId: string;
  reportFormatId: string;
}

const stockBroker: ServiceBrokerDefault = { brokerId: "alpaca", mode: "paper", assetType: "stock", accountType: "margin" };
const optionsBroker: ServiceBrokerDefault = { brokerId: "alpaca", mode: "paper", assetType: "options", accountType: "margin" };
const d = (
  serviceId: string, brokers: ServiceBrokerDefault[], providerIds: string[],
  universeId = "nasdaq100", channelIds = ["ui"], sessionId = "regular",
  horizonId = "swing", reportFormatId = "pdf",
): ServiceDefaults => ({ serviceId, brokers, providerIds, universeId, channelIds, sessionId, horizonId, reportFormatId });

export const SERVICE_DEFAULTS: readonly ServiceDefaults[] = [
  d("stockscr", [stockBroker], ["alpaca", "yahoo", "nasdaq", "ishares"]),
  d("optionsscr", [optionsBroker], ["alpaca", "yahoo", "nasdaq"]),
  d("strategy-scanner", [optionsBroker], ["alpaca", "yahoo"]),
  d("strategyscr", [optionsBroker], ["alpaca", "yahoo", "nasdaq"]),
  d("goalscr", [stockBroker, optionsBroker], ["alpaca", "yahoo", "nasdaq", "ishares"]),
  d("oodares", [stockBroker], ["alpaca", "yahoo", "nasdaq", "wikipedia"], "sp500", ["ui", "email"]),
  d("opphunt", [stockBroker, optionsBroker], ["alpaca", "yahoo", "nasdaq", "ishares"]),
  d("options-discovery", [optionsBroker], ["alpaca", "yahoo", "nasdaq"]),
  d("fit-discovery", [optionsBroker], ["alpaca", "yahoo"]),
  d("scenario-discovery", [stockBroker], ["yahoo", "nasdaq"], "sp500"),
  d("comparison", [optionsBroker], ["alpaca", "yahoo"]),
  d("market-data-research", [stockBroker], ["alpaca", "yahoo"]),
  d("patterns", [stockBroker], ["yahoo", "nasdaq"]),
  d("custom-thesis", [optionsBroker], ["alpaca", "yahoo"]),
  d("ai-strategy-ideas", [optionsBroker], ["alpaca", "yahoo"]),
  d("iv-history", [optionsBroker], ["alpaca", "etrade"]),
  d("options-flows", [optionsBroker], ["alpaca", "yahoo"]),
  d("screening-review", [stockBroker], ["alpaca", "yahoo", "nasdaq"]),
  d("research-reports", [stockBroker], ["alpaca", "yahoo"], "nasdaq100", ["ui", "email"]),
  d("premium-research", [optionsBroker], ["alpaca", "yahoo"]),
];

export function serviceDefaults(serviceId: string): ServiceDefaults | null {
  return SERVICE_DEFAULTS.find((s) => s.serviceId === serviceId) ?? null;
}
