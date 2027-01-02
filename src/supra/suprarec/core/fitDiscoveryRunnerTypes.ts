/** Fit discovery runner contract — leaf types. */
import type {
  DiscoveryModeRequest,
  DiscoveryModeResult,
} from "../../../services/researchDiscoveryTypes";

export interface FitDiscoveryRunOutcome {
  ok: boolean;
  error?: string;
  result?: DiscoveryModeResult;
  weightsApplied: boolean;
  notes: string[];
}

export interface FitDiscoveryRunner {
  run(request: DiscoveryModeRequest): Promise<FitDiscoveryRunOutcome>;
}
