---
type: standards
hub: platform
owner: COO lane
status: active
version: 1.0.0
standards: [ITIL-4, COBIT-2019, DORA]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Operations and Release Standard

**Owner capability:** SupraOps (delivery automation), SupraExe (execution), SupraTik (scheduling), each capability (operability).

## Purpose

Change is routine, reversible, and measured: trunk-based delivery, gated promotion, tested rollback, and blameless learning from failure.

## Standards adopted

| Standard | Role here |
|---|---|
| ITIL 4 | Service value system: incident, problem, change enablement, release, service levels |
| COBIT 2019 | Governance objectives: evaluate, direct, monitor; align, plan, organize; build, acquire, implement; deliver, service, support; monitor, evaluate, assess |
| DORA | Deployment frequency, lead time, change failure, recovery time, rework measured together |

## Normative requirements

1. Source control main is the single source of truth; declarative configuration defines infrastructure and bindings; manual production configuration through consoles is prohibited.
2. Every change lands by branch and pull request, rebased on fresh main, draft first, ready only when checks are green on the pushed head and merge is proven; one commit in flight per lane, serialized merges.
3. A red check blocks merge until the failing test is named and proven pre-existing on pristine main or fixed; unnamed-flake merges are prohibited.
4. Promotion is gated by quality, security, and telemetry signals with phased rollout, bake, and tested rollback including schema and catalogue; merged is not live until deployment verification passes.
5. Incidents get root-cause analysis on the tracking issue, blameless review, and a mechanism fix so the failure class cannot recur silently; self-healing follows the same gates as human change.
6. Delivery metrics are reported measured per capability, never mechanism-as-outcome: selection mode, full-mode rate, failure names, recovery time.

## Enforcement

- Policy Gate, required checks, and merge queue re-verification before merge.
- Deployment verification and smoke evidence per release.
- Daily governance names failures, root causes, and mechanism fixes same day.

## Evidence

- Release record: change, gates, rollout, rollback proof, verification.
- Incident records with root cause and follow-up sub-issues.
- Delivery metrics per capability in duty reporting.

## Conformance and named gaps

Selective execution and deployment verification are still being completed platform-wide; measured rates are reported until conformance is proven. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
