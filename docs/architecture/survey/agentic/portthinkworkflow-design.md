---
type: survey
status: snapshot
domains: [agentic]
capabilities: [SupraFlo]
issue: null
adr: []
---

# PortThinkWorkflow / JobPipelineControl design verification

Date: 2026-11-23. Fresh main head `a5b12e28` (2026-11-23T23:47:58Z), tree
`~/workspace/ooda-followups/cfagent-main-portthink/`.
Task: verify the exact PortThinkWorkflow / JobPipelineControl design relationships,
then correct the framing in #6380, #6382, and #6381 if it misstates the seam.
Issue-body corrections only — no code, no PR, no scope/dependency changes.

## The user's design ruling (2026-11-23 19:12 EST)

"This must be PortThinkWorkflow and JobPipelineControl is an instance of it and OODA
must reuse it. We are using ThinkWorkflow through PortThinkWorkflow that leverages
Cloudflare Workflows — so ensure that OODA uses PortThinkWorkflow as per this design
through JobPipelineControl."

## Verified design chain (each link with file:line)

1. `ThinkWorkflow` — the `@cloudflare/think/workflows` SDK base class.
   The SOLE import site of that specifier in src/ is
   `src/workflows/portThinkWorkflow.ts` (pinned by
   `tests/workflow_port_4924.test.ts`).
2. `PortThinkWorkflow` — `src/workflows/portThinkWorkflow.ts:34`:
   `export class PortThinkWorkflow<AgentType extends Think = Think, Params,
   ProgressType, Env> extends ThinkWorkflow<AgentType, Params, ProgressType, Env>`.
   Header: "the workflow-side port: the single seam between the repo's workflow
   classes and the SDK's ThinkWorkflow base", issue #4924. "The base carries no
   behavior by design (#4924 scope): it forwards the SDK base's generic
   parameters unchanged." The five workflow classes (TradingTradeWorkflow,
   ScreenerScreenWorkflow, JobPipelineWorkflow, PaymentWorkflow,
   CrossDomainSagaWorkflow) extend this base, never ThinkWorkflow directly.
   It is the workflow-side mirror of the PortThink discipline on the agent side
   (`src/actors/thinkAdapter.ts:282`, `PortThink extends Think<any>`;
   ResearchAgent `src/agents/research-agent.ts:205` and OrchestratorAgent
   `src/agents/orchestrator.ts:297` extend PortThink).
3. `JobPipelineWorkflow` — `src/workflows/jobPipelineWorkflow.ts:423`:
   `export class JobPipelineWorkflow extends PortThinkWorkflow<any,
   JobPipelineWorkflowPayload, DefaultProgress, Env>`. Its `run()` (:429)
   builds deps via `createJobPipelineWorkflowDeps(this.env)` (:283) and calls
   `runJobPipelineWorkflowFlow(deps, step, event.payload, { workflowInstanceId:
   event.instanceId })` (:438).
4. `createJobPipelineWorkflowDeps` — `src/workflows/jobPipelineWorkflow.ts:283`:
   sets `invocation: "workflow-shard"` (:416) and wires research step deps via
   `createWorkflowResearchStepDeps(env)` (:414).
5. `runJobPipelineWorkflowFlow` — `src/workflows/jobPipelineWorkflowFlow.ts:75`:
   builds the control through the ONE factory —
   `createJobPipelineControl({ ...deps, journal: { do: (name, fn) => step.do(name, fn) } })`
   — then `control.runJob(payload.jobId, { trigger, workflowInstanceId })`.
   The workflow instance's `step.do` BECOMES the engine's journal
   (header: "The workflow's step object becomes the engine's journal").
6. `JobPipelineControl` — `src/services/jobPipelineEngine.ts:953`:
   `export class JobPipelineControl {` — a PLAIN class, no `extends`.
   `createJobPipelineControl` is `src/services/jobPipelineControlFactory.ts:146`.
7. The inline OODA dispatch — `src/workflows/researchScreenEngine.ts:211`
   `dispatchResearchEngineRun` builds its control through the ONE factory with
   `invocation: "sync"` (:291) and `publisher: null`, then awaits
   `dispatch.completion` (:320).
8. `StageRunnerInvocation` — `src/workflows/stageRunnerPorts.ts:198`:
   `"sync" | "async-alarm" | "workflow-shard"`.

## Verdict on the user's statement

- The chain as the user states it is VERIFIED, with one precision correction:
  `JobPipelineControl` is NOT a subclass of `PortThinkWorkflow` in the code as
  written — it is a plain host-agnostic engine class (`jobPipelineEngine.ts:953`,
  no `extends`), so a control fails an `instanceof PortThinkWorkflow` check.
- The TRUE relationship: a `JobPipelineControl` is constructed and driven INSIDE
  a `PortThinkWorkflow` instance. On the residency, the `JobPipelineWorkflow`
  instance's `run()` builds the control through the ONE factory and drives it
  with the workflow instance's `step.do` as the engine's journal, under
  `invocation: "workflow-shard"`. The control is the engine; the
  PortThinkWorkflow instance is its durable host. The control runs ON
  PortThinkWorkflow; it is not a subclass of it.
- GAP (not a class-hierarchy gap): today OODA builds its control inline in the
  request isolate (`invocation: "sync"`, `publisher: null`), so NO
  PortThinkWorkflow instance exists for any OODA run. The design requires the
  OODA run's control to run ON a PortThinkWorkflow instance — built and driven
  inside a `JobPipelineWorkflow` instance. Closing that gap is the #6380
  cutover (routing the dispatch through the residency), NOT a change to the
  class hierarchy: the control stays host-agnostic by design (the J-stack is
  not built on ThinkWorkflow; ThinkWorkflow is one durable host).

## Corrections applied

- #6380 (under #5109): title + scope + reuse class now say PortThinkWorkflow
  residency; a new "Design (verified …)" section records the chain and the gap
  (control hosted by, not a subclass of, PortThinkWorkflow; no OODA run's
  control is hosted today; the cutover closes it).
- #6382 (under #6324): verdict now says "PortThinkWorkflow leveraging Cloudflare
  Workflows" and "OODA creates no PortThinkWorkflow instance today"; the
  blocking dependency now names the PortThinkWorkflow residency.
- #6381 (under #5109): the durable-async path now says PortThinkWorkflow
  residency (title, scope, reuse class) — it previously said "ThinkWorkflow
  residency" without naming PortThinkWorkflow.
- Scope, dependencies, homes unchanged in all three. Issue title FIELDS left
  unchanged (body text corrected; the title field is the parent's call).
- All three verified by read-back after update: open, labels
  `['lane:clo-arsi']` intact, corrected wording present (#6380: 8226 chars,
  Design section + "constructed and driven INSIDE a PortThinkWorkflow instance"
  + "plain class, no `extends`" + "NO PortThinkWorkflow instance exists for any
  OODA run" all present; #6381: 6780 chars, "PortThinkWorkflow residency"
  present; #6382: 9770 chars, "PortThinkWorkflow leveraging Cloudflare
  Workflows" + "OODA creates no PortThinkWorkflow instance today" present).
