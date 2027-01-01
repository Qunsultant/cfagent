/**
 * SupraTap slice D — consumed-operation refs and the per-capability
 * leverage disposition registry. One row per capability: consumed
 * operation, hook port, or not-consumed boundary, with the contract
 * stated. Brk/Obs homes are draft #9171, not main — hook ports,
 * never duplicated here.
 */
import {
  generatedOperationRef,
  servedOperationRef,
} from "../ports/gatewayOperationClient";

/** Real generated/served operations SupraTap consumes, by capability. */
export const SUPRATAP_CONSUMED_OPERATIONS = {
  supraflo: {
    runFeedJob: generatedOperationRef({
      capability: "supraflo",
      slug: "flo",
      operation: "run_feed_job",
    }),
    getFeedJobStatus: generatedOperationRef({
      capability: "supraflo",
      slug: "flo",
      operation: "get_feed_job_status",
      method: "GET",
    }),
  },
  supratik: {
    scheduleCreate: generatedOperationRef({
      capability: "supratik",
      slug: "tik",
      operation: "schedule_create",
    }),
    scheduleList: generatedOperationRef({
      capability: "supratik",
      slug: "tik",
      operation: "schedule_list",
      method: "GET",
    }),
  },
  supraset: {
    getSetting: servedOperationRef({
      capability: "supraset",
      slug: "set",
      operation: "get_setting",
      servedName: "set_get_setting",
      method: "GET",
      path: "/api/v2/set/managed-settings/{key}",
    }),
    getResearchConfig: servedOperationRef({
      capability: "supraset",
      slug: "set",
      operation: "get_research_config",
      servedName: "set_get_research_config",
      method: "GET",
      path: "/api/v2/set/research-config",
    }),
  },
  supralin: {
    recordAuditEvent: servedOperationRef({
      capability: "supralin",
      slug: "lin",
      operation: "record_audit_event",
      servedName: "lin_record_audit_event",
      method: "POST",
      path: "/api/v2/lin/audit/event",
    }),
  },
  suprasec: {
    governedHaltRead: generatedOperationRef({
      capability: "suprasec",
      slug: "sec",
      operation: "get_governed_halt",
      method: "GET",
      path: "/api/v2/sec/governance/halt",
    }),
  },
} as const;

export type LeverageDisposition =
  "consumed-operation" | "hook-port" | "not-consumed-boundary";

export interface CapabilityLeverageEntry {
  capability: string;
  disposition: LeverageDisposition;
  contract: string;
}

/** One row per leveraged capability; the disposition is the evidence. */
export const CAPABILITY_LEVERAGE_REGISTRY: readonly CapabilityLeverageEntry[] =
  Object.freeze([
    {
      capability: "SupraSet",
      disposition: "consumed-operation",
      contract:
        "set_get_setting / set_get_research_config served operations; configuration values resolved by operation, never imported resolver",
    },
    {
      capability: "SupraReg",
      disposition: "consumed-operation",
      contract:
        "generated operation catalogue identity carried on every OperationRef; no private registry",
    },
    {
      capability: "SupraFlo",
      disposition: "consumed-operation",
      contract:
        "api_flo_run_feed_job / api_flo_get_feed_job_status generated operations",
    },
    {
      capability: "SupraTik",
      disposition: "consumed-operation",
      contract:
        "api_tik_schedule_create / api_tik_schedule_list generated operations; manual and scheduled runs invoke the same acquisition operation",
    },
    {
      capability: "SupraVia",
      disposition: "consumed-operation",
      contract:
        "the one gateway transport for every operation call; middleware validates claims, limits, audit once",
    },
    {
      capability: "SupraSec",
      disposition: "consumed-operation",
      contract:
        "api_sec_get_governed_halt; authorization and credential references revalidated at point of use, secrets never in claims",
    },
    {
      capability: "SupraLin",
      disposition: "consumed-operation",
      contract:
        "lin_record_audit_event served operation for lineage/audit records",
    },
    {
      capability: "SupraBrk",
      disposition: "hook-port",
      contract:
        "BreakerAdmissionPort per source operation; home in draft #9171, not on main — hook bound when it lands, not duplicated",
    },
    {
      capability: "SupraObs",
      disposition: "hook-port",
      contract:
        "SliRecorderPort per source/dataset/universe; home in draft #9171, not on main — hook bound when it lands, not duplicated",
    },
    {
      capability: "SupraQue",
      disposition: "hook-port",
      contract:
        "IngestEventPublisherPort publishes ingest/change signals; no generated queue operation on main yet",
    },
    {
      capability: "SupraRec",
      disposition: "hook-port",
      contract:
        "RunLedgerPort records one ledger row per run; no generated ledger operation on main yet",
    },
    {
      capability: "SupraPre",
      disposition: "hook-port",
      contract:
        "PreExecutionPort refusal for spend/rate before source calls; no generated operation on main yet",
    },
    {
      capability: "SupraAud",
      disposition: "hook-port",
      contract:
        "AuditVerdictPort over merged artifacts and completeness claims",
    },
    {
      capability: "SupraIVV",
      disposition: "hook-port",
      contract:
        "generated contract tests plus AuditVerdictPort conformance evidence; independent proof, not a runtime dependency",
    },
    {
      capability: "SupraWho",
      disposition: "not-consumed-boundary",
      contract:
        "identity arrives as validated claims from the entry boundary; SupraTap calls no identity operation per run",
    },
    {
      capability: "SupraExp",
      disposition: "not-consumed-boundary",
      contract:
        "experience shell presents the generated interface and reads artifacts; no data path back into ingestion",
    },
    {
      capability: "SupraOps",
      disposition: "not-consumed-boundary",
      contract:
        "generation pipeline, quality gates and census at build time; not a runtime call",
    },
  ]);
