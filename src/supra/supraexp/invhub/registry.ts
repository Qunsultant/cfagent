/**
 * InvHub generated surface registry (#7838): every InvHub area's
 * generated + custom sections, aggregated from the area folders
 * under invhub/<area>/{generated,custom}. Derivation from operation
 * schemas + SupraReg pickers lives in ./surface.
 */
import {
  deriveGeneratedSection,
  type DerivedGeneratedSection,
  type InvHubAreaId,
  type InvHubAreaSurface,
} from "./surface";
import { EQUITY_CUSTOM_SECTIONS, EQUITY_GENERATED_SECTIONS } from "./equity";
import { OPTIONS_CUSTOM_SECTIONS, OPTIONS_GENERATED_SECTIONS } from "./options";
import { FOREX_CUSTOM_SECTIONS, FOREX_GENERATED_SECTIONS } from "./forex";
import { FUTURES_CUSTOM_SECTIONS, FUTURES_GENERATED_SECTIONS } from "./futures";
import { COMMODITIES_CUSTOM_SECTIONS, COMMODITIES_GENERATED_SECTIONS } from "./commodities";
import { BONDS_CUSTOM_SECTIONS, BONDS_GENERATED_SECTIONS } from "./bonds";
import { CRYPTO_CUSTOM_SECTIONS, CRYPTO_GENERATED_SECTIONS } from "./crypto";
import { ETF_CUSTOM_SECTIONS, ETF_GENERATED_SECTIONS } from "./etf";
import { OPPHUNT_CUSTOM_SECTIONS, OPPHUNT_GENERATED_SECTIONS } from "./opphunt";
import { GOAL_SCREEN_CUSTOM_SECTIONS, GOAL_SCREEN_GENERATED_SECTIONS } from "./goal-screen";
import { MARKET_SCREEN_CUSTOM_SECTIONS, MARKET_SCREEN_GENERATED_SECTIONS } from "./market-screen";
import { OODA_CUSTOM_SECTIONS, OODA_GENERATED_SECTIONS } from "./ooda";
import { DISCOVERY_CUSTOM_SECTIONS, DISCOVERY_GENERATED_SECTIONS } from "./discovery";
import { PLANNING_CUSTOM_SECTIONS, PLANNING_GENERATED_SECTIONS } from "./planning";
import { RISK_CUSTOM_SECTIONS, RISK_GENERATED_SECTIONS } from "./risk";
import { CAPITAL_CUSTOM_SECTIONS, CAPITAL_GENERATED_SECTIONS } from "./capital";
import { SIMULATION_CUSTOM_SECTIONS, SIMULATION_GENERATED_SECTIONS } from "./simulation";
import { EVALUATION_CUSTOM_SECTIONS, EVALUATION_GENERATED_SECTIONS } from "./evaluation";
import { TRADING_CUSTOM_SECTIONS, TRADING_GENERATED_SECTIONS } from "./trading";
import { FEED_CUSTOM_SECTIONS, FEED_GENERATED_SECTIONS } from "./feed";
import { SANDBOX_CUSTOM_SECTIONS, SANDBOX_GENERATED_SECTIONS } from "./sandbox";
import { BusinessError } from "../../../outcomes/outcomeAspects";

/** The generated surface registry: every area, generated + custom. */
export const INVHUB_SURFACE_REGISTRY: ReadonlyArray<InvHubAreaSurface> = [
  { area: "equity", generated: EQUITY_GENERATED_SECTIONS, custom: EQUITY_CUSTOM_SECTIONS },
  { area: "options", generated: OPTIONS_GENERATED_SECTIONS, custom: OPTIONS_CUSTOM_SECTIONS },
  { area: "forex", generated: FOREX_GENERATED_SECTIONS, custom: FOREX_CUSTOM_SECTIONS },
  { area: "futures", generated: FUTURES_GENERATED_SECTIONS, custom: FUTURES_CUSTOM_SECTIONS },
  { area: "commodities", generated: COMMODITIES_GENERATED_SECTIONS, custom: COMMODITIES_CUSTOM_SECTIONS },
  { area: "bonds", generated: BONDS_GENERATED_SECTIONS, custom: BONDS_CUSTOM_SECTIONS },
  { area: "crypto", generated: CRYPTO_GENERATED_SECTIONS, custom: CRYPTO_CUSTOM_SECTIONS },
  { area: "etf", generated: ETF_GENERATED_SECTIONS, custom: ETF_CUSTOM_SECTIONS },
  { area: "opphunt", generated: OPPHUNT_GENERATED_SECTIONS, custom: OPPHUNT_CUSTOM_SECTIONS },
  { area: "goal-screen", generated: GOAL_SCREEN_GENERATED_SECTIONS, custom: GOAL_SCREEN_CUSTOM_SECTIONS },
  { area: "market-screen", generated: MARKET_SCREEN_GENERATED_SECTIONS, custom: MARKET_SCREEN_CUSTOM_SECTIONS },
  { area: "ooda", generated: OODA_GENERATED_SECTIONS, custom: OODA_CUSTOM_SECTIONS },
  { area: "discovery", generated: DISCOVERY_GENERATED_SECTIONS, custom: DISCOVERY_CUSTOM_SECTIONS },
  { area: "planning", generated: PLANNING_GENERATED_SECTIONS, custom: PLANNING_CUSTOM_SECTIONS },
  { area: "risk", generated: RISK_GENERATED_SECTIONS, custom: RISK_CUSTOM_SECTIONS },
  { area: "capital", generated: CAPITAL_GENERATED_SECTIONS, custom: CAPITAL_CUSTOM_SECTIONS },
  { area: "simulation", generated: SIMULATION_GENERATED_SECTIONS, custom: SIMULATION_CUSTOM_SECTIONS },
  { area: "evaluation", generated: EVALUATION_GENERATED_SECTIONS, custom: EVALUATION_CUSTOM_SECTIONS },
  { area: "trading", generated: TRADING_GENERATED_SECTIONS, custom: TRADING_CUSTOM_SECTIONS },
  { area: "feed", generated: FEED_GENERATED_SECTIONS, custom: FEED_CUSTOM_SECTIONS },
  { area: "sandbox", generated: SANDBOX_GENERATED_SECTIONS, custom: SANDBOX_CUSTOM_SECTIONS },
];

export function invHubAreaSurface(area: InvHubAreaId): InvHubAreaSurface {
  const surface = INVHUB_SURFACE_REGISTRY.find((entry) => entry.area === area);
  if (!surface) throw new BusinessError("FAILURE_INVHUB_AREA_NOT_REGISTERED", { area });
  return surface;
}

export function deriveAreaSurface(
  openApiDocument: unknown,
  area: InvHubAreaId,
): { surface: InvHubAreaSurface; sections: DerivedGeneratedSection[] } {
  const surface = invHubAreaSurface(area);
  return {
    surface,
    sections: surface.generated.map((descriptor) =>
      deriveGeneratedSection(openApiDocument, descriptor),
    ),
  };
}
