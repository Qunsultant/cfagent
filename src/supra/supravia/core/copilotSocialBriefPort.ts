/** Copilot social-brief port adapter. */
import type { NLQSocialBriefPort } from "../../../agents/queryPorts";
import type { UniversalEnvContext } from "../../../config/environment";
import { CopilotPortsDeps } from "./copilotPortsDeps";

/**
 * #1077 Phase 5b slice 2: the NLQ social-brief port — binds the
 * durable brief store into the NLQ execution deps, so an explicit
 * "set social brief" request in trusted chat writes the day's brief
 * the social goal will publish. Returns null when no store is
 * available, so callers pass no port and the executor fails honestly
 * instead of writing to nowhere.
 */
export function copilotSocialBriefPort(
  // #6983: the composed pair leads every handler signature (see nlqSchedulingPort).
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotPortsDeps,
): NLQSocialBriefPort | null {
  void execution;
  void universal;
  const store = deps.getSocialBriefStore();
  if (!store) return null;
  return {
    setBrief: async ({ date, text }) => {
      await store.putBrief(date, text);
    },
  };
}
