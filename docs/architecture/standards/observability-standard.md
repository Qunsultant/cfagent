---
type: standards
hub: sechub
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [OpenTelemetry, W3C-Trace-Context, SLI-SLO]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Observability Standard

**Owner capability:** SupraAud (evidence and audit), each capability (emission), SupraOps (collection operation).

## Purpose

If it cannot be observed, it cannot be operated or audited. Every operation emits structured logs, metrics, traces, and audit records with shared correlation.

## Standards adopted

| Standard | Role here |
|---|---|
| OpenTelemetry conventions | Vendor-neutral logs, metrics, traces, and semantic attributes |
| W3C Trace Context | End-to-end correlation propagation across doors and jobs |
| SLI and SLO practice | Indicators, objectives, and error budgets per capability |

## Normative requirements

1. Logs are structured with mandatory context: correlation identity, tenant, actor, capability, operation, timestamp, severity. Secrets and credential material never appear in telemetry.
2. Traces propagate across API, tool, job, and agent boundaries; a broken trace on a high-integrity path is a defect.
3. Every capability declares service-level indicators and objectives; error-budget exhaustion halts automated change for that capability until reviewed.
4. Audit records are distinct from logs: tamper-evident, retained per classification, and verifiable independently of the emitting capability.
5. Alerts are actionable, owned, and tested; an alert without a runbook and owner is removed or completed, never left as noise.
6. Observability emission is part of operation definition conformance and is tested like behavior.

## Enforcement

- Emission checks in component-integration tests for i2 and i3 operations.
- Audit chain verification scheduled and alerting on tamper.
- Dashboard and alert census reviewed in daily governance.

## Evidence

- Indicator and objective table per capability with current attainment.
- Audit verification records.
- Alert inventory with owner and runbook link.

## Conformance and named gaps

Instrumentation coverage is uneven across legacy surfaces; gaps are censused per capability rather than claimed platform-wide. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
