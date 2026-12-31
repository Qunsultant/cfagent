/** Thin Think screener agent (#5828): agentic shell only, delegates to SupraRes gateway. No data/logic/config/state. */
import { PortThink } from "../actors/thinkAdapter";
import type { Env } from "../types";
import { createScreenerGateways } from "../supra/suprares/gateway/screenerGateways";
import { dispatchScreenerA2A, screenerA2AOutcome } from "../supra/suprares/gateway/screenerA2aGateways";

export class ScreenerAgent extends PortThink {
  override async onStart(): Promise<void> {}
  static async handleA2A(env: Env, body: unknown) {
    return screenerA2AOutcome(await dispatchScreenerA2A(env, body, { gateway: createScreenerGateways(env as unknown as Record<string, unknown>) }));
  }
}
