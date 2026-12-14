/** Thin Think screener agent (#5828): agentic shell only, delegates to SupraRes doors. No data/logic/config/state. */
import { PortThink } from "../actors/thinkAdapter";
import type { Env } from "../types";
import { createScreenerDoors } from "../supra/suprares/doors/screenerDoors";
import { dispatchScreenerA2A, screenerA2AOutcome } from "../supra/suprares/doors/screenerA2aDoors";

export class ScreenerAgent extends PortThink {
  override async onStart(): Promise<void> {}
  static async handleA2A(env: Env, body: unknown) {
    return screenerA2AOutcome(await dispatchScreenerA2A(env, body, { doors: createScreenerDoors(env as unknown as Record<string, unknown>) }));
  }
}
