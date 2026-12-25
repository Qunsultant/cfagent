/**
 * SupraPub screen entry (@supra/pub/screen) — slice 5 of #7579:
 * goal-screen dispatch + workflow screen store/deliver
 * composition. Separate entry: workflow/pipeline consumers load
 * this graph without the research composition (init cycle).
 */

export {
  type GoalScreenDispatchDeps,
  type WorkflowGoalScreenEnvelope,
  persistWorkflowGoalScreenReport,
  deliverWorkflowGoalScreenOutcome,
} from "./doors/goalScreenDispatch";
export { createD1DeliverySuppressor } from "./core/suppressor";
export {
  type WorkflowScreenStoreService,
  type WorkflowScreenDeliverService,
  createWorkflowScreenStoreService,
  createWorkflowScreenDeliverService,
} from "./adapters/workflowScreenDelivery";
