/**
 * Mesh options-strategy door binding seams (leaf contract).
 *
 * Tests (and only tests) populate them through the executor-shaped
 * tool context (McpToolContext's meshOptionsStrategyDoorSeams
 * carrier) to fake the binding seams — the engine seam itself, the
 * listings seam, and the ETradeService composition (the
 * programme's acceptance rule: fakes only at binding seams).
 * Production contexts carry none: the door composes every seam
 * from env/orm (suprares/doors/optionsStrategyDoor).
 *
 * Structural by design: the carrier type lives here so the tool
 * context contract never imports the door graph.
 */
import type { ETradeServicePort } from "../services/etradeServicePort";
import type { UniverseId } from "../trading/universes";

export interface MeshOptionsStrategyDoorSeams {
  /**
   * The engine seam. Absent → runOptionsStrategyAction
   * (src/agents/nlqOptionsStrategy.ts), the callable the NLQ
   * options_opportunities action dispatches to.
   */
  runOptionsStrategy?: (
    etrade: ETradeServicePort & Record<string, unknown>,
    action: string,
    filters: Record<string, unknown> | undefined,
    deps?: Record<string, unknown>,
  ) => Promise<
    Record<string, unknown> & {
      count: number;
      status: string;
      summary: string;
      rows: Record<string, unknown>[];
    }
  >;
  /**
   * Universe → symbol batch. Absent → the listings seam
   * (fetchAllUsStockListings + resolveUniverse, capped at the
   * universe's defaultMaxSymbols).
   */
  resolveUniverseSymbols?: (universe: UniverseId) => Promise<string[]>;
  /**
   * The E*TRADE facade composition. Absent → a new
   * ETradeService(orm, env, actingLogin) per call — the same
   * composition the NLQ execution layer builds (execution.ts).
   */
  createEtradeService?: (actingLogin: string) => ETradeServicePort;
}
