/**
 * SupraTik doors — jobs (#7215).
 *
 * The discrete-job dispatch trio (SupraFlo R2 parity slice A3):
 * a schedule firing that dispatches work dispatches a
 * REGISTERED discrete job through this door — `dispatchDiscreteJob`
 * resolves the residency (workflow/R2 by default) and awaits the
 * outcome. An unregistered job id refuses by name; no dispatch is
 * ever invented for a job the registry does not know.
 */
export {
  awaitDiscreteJobOutcome,
  dispatchDiscreteJob,
  startDiscreteJob,
  parseDiscreteJobWorkflowOutcome,
  type DiscreteJobDispatchStart,
} from "../../supraflo/core/discreteJobDispatch";
export {
  DISCRETE_JOB_EXECUTORS,
  DISCRETE_JOB_IDS,
  isDiscreteJobId,
  runDiscreteJobExecutor,
  type DiscreteJobExecutor,
  type DiscreteJobId,
  type DiscreteJobOutcome,
  type DiscreteJobParams,
} from "../../supraflo/core/discreteJobExecutors";
