/**
 * Workflow stage port types — leaf module so schedule capability
 * consumers do not cycle through the stage-schedule domain.
 */
import type { JobDefinition, JobNodeConfig } from "../../../data/jobPipelinePorts";

/** One resolved stage: the definition it belongs to and the node itself. */
export interface ResolvedWorkflowStage {
  jobId: string;
  nodePath: string;
  stageId: string;
  definition: JobDefinition;
  node: JobNodeConfig;
}

/**
 * True when firing the stage sends outside the platform: a deliver
 * stage, or any stage with output channels.
 */
export function isExternalSendStage(node: JobNodeConfig): boolean {
  if (node.kind === "deliver") return true;
  const channels = node.outputs?.channels;
  return Array.isArray(channels) && channels.length > 0;
}
