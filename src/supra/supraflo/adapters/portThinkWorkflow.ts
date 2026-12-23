/**
 * Issue #4924 — the workflow-side port: the single seam between the
 * repo's workflow classes and the platform workflow host.
 *
 * The six workflow classes (TradingTradeWorkflow,
 * JobPipelineWorkflow, PaymentWorkflow, CrossDomainSagaWorkflow,
 * DiscreteJobWorkflow) extend this base, never the platform host
 * directly — the workflow-side mirror of the PortThink discipline on
 * the agent side (src/actors/thinkAdapter.ts).
 *
 * SupraFlo host decoupling (audit, #7838 slice): the base is now the
 * plain platform `WorkflowEntrypoint` from "cloudflare:workers", not
 * the SDK's ThinkWorkflow/AgentWorkflow. No workflow class uses agent
 * tracking (`this.agent`): runs are tracked via D1 projection rows +
 * instance status, and every class only reads `this.env` and the
 * `step` API. The AgentWorkflow host DO therefore bought nothing and
 * cost the `__agentName`/`__agentBinding`/`__workflowName` param
 * stamp every start had to carry (#4140/#5776) — that stamp is
 * deleted; params pass through startManagedWorkflowInstance verbatim.
 * This supersedes ADR 0004 W13's ThinkWorkflow prescription (see the
 * W13 supersession note in docs/architecture/adr/application/0004-screener-workflows.md);
 * W13's thin-adapter shape and `any` agent-type argument stand.
 *
 * The exported name and generic signature are unchanged so the six
 * subclasses keep their exact type arguments (agent type `any` per
 * ADR 0004 W13, its params, DefaultProgress, Env); the first and
 * third parameters are now inert carriers — only Params and Env
 * reach the platform base. Shared behavior, if any is ever
 * identified, gets its own sub-issue with grounds — it is not
 * smuggled in here.
 *
 * Under tests the "cloudflare:workers" specifier resolves to the stub
 * (tests/stubs/cloudflareWorkers.ts, aliased in vite.config.ts), so
 * the `instanceof WorkflowEntrypoint` assertions pass through this
 * base. No src/ module imports "@cloudflare/think/workflows" anymore
 * (pinned by tests/workflow_port_4924.test.ts).
 */
import { WorkflowEntrypoint } from "cloudflare:workers";
import type { DefaultProgress } from "agents/workflows";
import type { Think } from "../../../actors/thinkAdapter";

export class PortThinkWorkflow<
  AgentType extends Think = Think,
  Params = unknown,
  ProgressType = DefaultProgress,
  Env extends Cloudflare.Env = Cloudflare.Env
> extends WorkflowEntrypoint<Env, Params> {
  // No behavior: the seam only. See the header. AgentType and
  // ProgressType are retained signature carriers (see header).
}
