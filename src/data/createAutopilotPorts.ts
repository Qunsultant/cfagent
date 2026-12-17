/**
 * Issue #7223 (#6935 S7 pre-work) — composition root for the
 * autopilot-state + policy-verdict ports (mirrors
 * src/data/createReportConfirmationPorts.ts).
 *
 * This is the ONLY module besides the adapters that may touch the
 * AGENT_DB binding for mas_autopilot / mas_policy_verdicts rows, and
 * the one place env-specific wiring lives: callers pass env + (when
 * they have one) a DO sql handle, and the root resolves per store.
 * It is also the ONLY place that reads the in-memory-mode setting
 * (#7224): no other code path may select an in-memory adapter.
 *
 * Selection, per store, in order:
 *  1. In-memory mode ON (the externalized managed setting
 *     `processing.inMemoryEnabled`, env carrier
 *     `PROCESSING_IN_MEMORY_ENABLED`, OFF by default — see
 *     src/config/inMemoryProcessingMode.ts) → the in-memory twins.
 *     An explicit operator choice; it wins over D1 because the
 *     operator asked for in-memory processing. In-memory state is
 *     lost on isolate restart — the mode must never serve live
 *     traffic unless the operator enabled it.
 *  2. D1 (per-store #6609 rollback lever `<STORE>_D1_ENABLED=false`
 *     → DO; default D1 when AGENT_DB is bound).
 *  3. DO adapter when the lever is off or AGENT_DB is unbound.
 *  4. Neither a D1 binding nor a sql handle → fail closed (throw).
 * There is NO silent fallback to in-memory: with the mode off, an
 * unbound AGENT_DB resolves to the DO adapter (or throws), never to
 * an in-memory twin.
 *
 * D1 is the only home for data: the DO adapter is the lever-off
 * fallback for transition, not a second home — DO rows are legacy
 * data being vacated.
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  IN_MEMORY_MODE_ENV_VAR,
  IN_MEMORY_MODE_SETTING_KEY,
  resolveInMemoryMode,
} from "../config/inMemoryProcessingMode";
import {
  createD1AutopilotStateDb,
  D1AutopilotStateAdapter,
} from "./d1AutopilotStateAdapter";
import {
  createD1PolicyVerdictDb,
  D1PolicyVerdictAdapter,
} from "./d1PolicyVerdictAdapter";
import {
  InMemoryAutopilotStateStore,
  InMemoryPolicyVerdictStore,
} from "./inMemoryOrchestratorTableAdapters";
import type {
  AutopilotStatePort,
  OrchestratorTableSqlExecutor,
  PolicyVerdictPort,
} from "./orchestratorTablePorts";

export interface AutopilotPortsEnv {
  AGENT_DB?: unknown;
  PROCESSING_IN_MEMORY_ENABLED?: string;
}

export interface AutopilotPorts {
  autopilot: AutopilotStatePort;
  verdicts: PolicyVerdictPort;
}

// #7893: AUTOPILOT_D1_ENABLED / POLICY_VERDICTS_D1_ENABLED rollback levers deleted — D1 is the only home, no DO fallback.


/**
 * Whether in-memory processing is explicitly enabled: managed
 * setting > env carrier > default OFF. The ONLY in-memory
 * selection check in the codebase.
 */
export function inMemoryModeEnabled(env: AutopilotPortsEnv): boolean {
  // #7893: env carrier only — the DO mas_settings managed read is deleted.
  return resolveInMemoryMode({ managed: null, env: env[IN_MEMORY_MODE_ENV_VAR] });
}

// Memoized D1 adapters per AGENT_DB binding: the autopilot ports()
// helper is called per operation, and a fresh adapter per call would
// re-run the migration ensure (PRAGMA + _migrations marker read) on
// every read/write. One adapter per isolate; the adapter's own
// per-instance ensure memo still guards concurrent first calls.
const d1AutopilotAdapters = new WeakMap<object, D1AutopilotStateAdapter>();
const d1PolicyVerdictAdapters = new WeakMap<object, D1PolicyVerdictAdapter>();

function d1AutopilotStateAdapter(binding: object): D1AutopilotStateAdapter {
  const existing = d1AutopilotAdapters.get(binding);
  if (existing) return existing;
  const adapter = new D1AutopilotStateAdapter(
    createD1AutopilotStateDb(binding),
  );
  d1AutopilotAdapters.set(binding, adapter);
  return adapter;
}

function d1PolicyVerdictAdapter(binding: object): D1PolicyVerdictAdapter {
  const existing = d1PolicyVerdictAdapters.get(binding);
  if (existing) return existing;
  const adapter = new D1PolicyVerdictAdapter(createD1PolicyVerdictDb(binding));
  d1PolicyVerdictAdapters.set(binding, adapter);
  return adapter;
}

// The in-memory pair is ONE pair per isolate (the isolate's memory):
// fresh twins per call would read empty on every operation, so the
// root holds the pair for the isolate's lifetime. A restart loses
// it — that is the nature of the mode, and why it is OFF by default.
let inMemoryPorts: AutopilotPorts | null = null;

function inMemoryAutopilotPorts(): AutopilotPorts {
  if (!inMemoryPorts) {
    inMemoryPorts = {
      autopilot: new InMemoryAutopilotStateStore(),
      verdicts: new InMemoryPolicyVerdictStore(),
    };
  }
  return inMemoryPorts;
}

/**
 * Resolve the autopilot + verdicts ports. In-memory twins only when
 * the in-memory mode is explicitly enabled; otherwise D1 per store
 * when its lever is on and AGENT_DB is bound, DO when the lever is
 * off, AGENT_DB is unbound, or both. Throws only when NEITHER store
 * can resolve (no D1 binding and no DO sql handle) — the agent path
 * always supplies sql, so it never throws there; the handler path
 * calls inside its existing try/catch.
 */
export function createAutopilotPorts(env: AutopilotPortsEnv): AutopilotPorts {
  if (inMemoryModeEnabled(env)) return inMemoryAutopilotPorts();
  const binding = env.AGENT_DB as object | undefined;
  if (!binding) {
    // #7893 fail closed: no DO fallback, no lever.
    throw new BusinessError("FAILURE_SETTINGS_STORE_UNAVAILABLE", {
      reason: "autopilot/verdicts D1-only, AGENT_DB unbound, no DO fallback (#7893)",
    });
  }
  return {
    autopilot: d1AutopilotStateAdapter(binding),
    verdicts: d1PolicyVerdictAdapter(binding),
  };
}
