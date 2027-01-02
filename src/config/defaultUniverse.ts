/**
 * The configured default universe, in the screener registry's stored
 * spelling (#5516, #7956). Leaf module: reads the externalized
 * default (vocabulary) and the one universe definition list
 * (alias spelling), never the trading barrel — a value import there
 * broke the options-screen route via an import cycle (#5516).
 * A configured default that is not a screener universe still fails
 * by name in `resolveUniverse`, the one place indexing the registry.
 */
import { vocabularyDefaults } from "../supra/supraflo/seeds/vocabulary";
import { UNIVERSE_DEFINITIONS } from "../supra/supratap/seeds/universes";
import type { UniverseId } from "../trading/universes";

export function defaultUniverseId(): UniverseId {
  const configured = vocabularyDefaults().universe;
  const def = UNIVERSE_DEFINITIONS.find((d) => d.id === configured);
  return (def?.alias ?? configured.toUpperCase()) as UniverseId;
}
