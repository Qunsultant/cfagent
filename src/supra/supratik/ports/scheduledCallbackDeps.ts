/**
 * SupraTik ports — scheduled-callback host deps (#7406).
 *
 * Split by ownership from `src/supra/supratik/core/scheduledCallbackHandlers.ts`:
 * the deps contract is SupraTik's (it decides when a callback fires and
 * what host surface a firing may consume), while the callback bodies are
 * product riders that stay with their owners in the orchestrator folder.
 * COO owns SupraTik; CFO is optimizing placement only.
 *
 * Patterns: Hexagonal Port (GoF Adapter seam) — hosts adapt to this
 * interface, SupraTik core depends on the abstraction; SOLID Dependency
 * Inversion + Interface Segregation (one narrow host surface, optional
 * legs fail closed at the dispatch guard); GRASP Low Coupling / High
 * Cohesion (host facts in one contract, product logic outside it).
 */
import type { AgentContext } from "agents";
import type { DatabaseORM } from "../../../orm";
import type { Env } from "../../../types";
import type { MembershipStore } from "@supra/sec/authz/authorization";
import type { ScreenerExecutionContext } from "../../suprares/core/screenerBaselineBinding";

/**
 * Ports the scheduled-callback functions receive from the class. The
 * in-flight slot sets are the class's own Set instances (shared by
 * reference so the re-entrancy guards keep working); storage and
 * lifecycle ownership stay in OrchestratorAgent.
 */
export interface ScheduledCallbacksDeps {
  env: Env;
  agentCtx: AgentContext;
  /** The agent instance, for the (this as any) SDK escape hatches the bodies already used. */
  self: unknown;
  getScreenerExecutionContext: () => Promise<ScreenerExecutionContext | undefined>;
  removeUnownedBaselineSchedules: () => Promise<void>;
  getOrm: () => DatabaseORM;
  sessionKey: () => string;
  waitUntilStable: (options: { timeout: number }) => Promise<boolean>;
  scheduledDiscoverySlots: Set<string>;
  /** Issue #1123 S5b: follow-up bridge for scheduled screener runs
   *  (recorded main job + report/delivery/notification chain). */
  scheduleScreenerFollowups?: (
    outcome: import("@supra/pub/delivery").ScreenerRunOutcome,
    userLogin: string,
    chainReport?: boolean,
  ) => Promise<void>;
  /** #2331 slice 2: the funnel audit for dispatch decisions. Optional
   *  so existing test contexts without it still compile; the
   *  orchestrator builder always supplies it, and a denial without an
   *  audit sink is still a denial (the run does not execute). */
  audit?: (
    type: string,
    agent: "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
  /** #2331 slice 2: the membership store the dispatch guard checks
   *  service identities against. The orchestrator builder supplies the
   *  KV store; a context without one denies every service dispatch
   *  (fail closed — an unverifiable service identity never runs). */
  serviceMembershipStore?: MembershipStore;
  /**
   * #3154 (Q6): owner-identity resolver for the revocation-mid-run
   *  consumer. When supplied (tests, and any future builder that
   *  resolves identity outside the D1 alias kv), the dispatch
   *  guard uses it instead of the default iaaa-alias lookup over
   *  the D1 alias kv (wiredAliasKv). The default keeps production contexts
   *  (built by the orchestrator builder, which does not set this
   *  port) working with no builder change.
   */
  resolveOwnerInternalUserId?: (login: string) => Promise<string | null>;
}
