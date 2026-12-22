/**
 * #7952 — broker presentation PROJECTION (#3417 vocabulary). The
 * copy lives once in each broker's `execution.presentation` block in
 * `src/supra/supratap/seeds/providers.ts`; this module derives the
 * presentation shape and defines no broker. The fallback for an
 * unrecognised id names NO broker.
 */
import { PROVIDER_DEFINITIONS } from "../supra/supratap/seeds/providers";
import { BROKER_CATALOG, isBrokerId, type BrokerId, type TradingType } from "./brokerCatalog";

export interface BrokerPresentation {
  readonly known: boolean;
  readonly label: string;
  readonly icon: string;
  readonly deskName: string;
  readonly deskAgentName: string;
  readonly botName: string;
  readonly modeBadge: Readonly<Record<TradingType, string>>;
  readonly modeWord: Readonly<Record<TradingType, string>>;
  readonly modeShort: Readonly<Record<TradingType, string>>;
  readonly sessionCopy: Readonly<Record<TradingType, string>>;
}

const UNKNOWN_PRESENTATION: BrokerPresentation = {
  known: false,
  label: "Selected broker",
  icon: "",
  deskName: "Voice Trading Desk",
  deskAgentName: "Voice Desk",
  botName: "TradingAgent",
  modeBadge: { paper: "PAPER TRADING", live: "LIVE TRADING" },
  modeWord: { paper: "Paper trading", live: "Live trading" },
  modeShort: { paper: "Paper", live: "Live" },
  sessionCopy: { paper: "Session active.", live: "Session active." },
};

/** Presentation for a broker id — total, with a name-free fallback. */
export function brokerPresentation(broker: unknown): BrokerPresentation {
  if (!isBrokerId(broker)) return UNKNOWN_PRESENTATION;
  const def = PROVIDER_DEFINITIONS.find((d) => d.id === broker);
  const p = def?.execution?.presentation;
  if (!def || !p) return UNKNOWN_PRESENTATION;
  return { known: true, label: def.displayName, ...p };
}

export function brokerDisplayName(broker: unknown): string {
  return brokerPresentation(broker).label;
}

export function brokerModeBadge(broker: unknown, tradingType: TradingType): string {
  return brokerPresentation(broker).modeBadge[tradingType];
}

/** True when every execution broker answers with its own name. */
export function brokerPresentationIsComplete(): boolean {
  return (Object.keys(BROKER_CATALOG) as BrokerId[]).every((broker) => {
    const presentation = brokerPresentation(broker);
    return presentation.known && presentation.label === BROKER_CATALOG[broker].label;
  });
}
