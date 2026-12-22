---
type: standards
hub: platform
owner: CAIO lane
status: active
version: 1.0.0
standards: [NIST-AI-RMF, NIST-AI-600-1, OWASP-LLM, OWASP-Agentic]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Agentic AI Standard

**Owner capability:** SupraRSI and SupraSyn (agent capability), SupraSec (enforcement), SupraIVV (evaluation).

## Purpose

Agents think; deterministic capabilities act. Every agent is bounded, evaluated, and auditable, and no model output bypasses authorization, approval, or audit.

## Standards adopted

| Standard | Role here |
|---|---|
| NIST AI Risk Management Framework | Govern, map, measure, manage across the lifecycle |
| NIST AI 600-1 | Generative AI risks: confabulation, leakage, injection, provenance |
| OWASP LLM and agentic guidance | Prompt injection, insecure output handling, excessive agency, tool misuse |

## Normative requirements

1. An agent is a thin think wrapper delegating to deterministic doors; it owns no data, logic, configuration, or doors, and deterministic work never runs in an agent runtime.
2. Tool scope is least-privilege per task; high-impact actions pause for explicit human approval with proposer not equal to approver.
3. Inputs are boundary-tagged and treated as untrusted; outputs are schema-validated before any tool execution; tool output is data, never instruction.
4. Step, time, and cost budgets are enforced by the deterministic layer, refused by name when exceeded, never by prompt request alone.
5. Evaluation is continuous: pre-deployment and in-operation testing for injection, leakage, abstention, and provenance; agents are tested as untrusted callers.
6. Every consequential agent decision records provenance: inputs, model identity, tool calls, approvals, and outcome, retained as audit evidence.

## Enforcement

- Deterministic doors enforce auth, approval, quota, and audit regardless of model behavior.
- Policy Gate rejects agent code in deterministic capability homes.
- Evaluation suites classified under the quality assurance standard.

## Evidence

- Agent inventory with owner, tool scope, budget, and evaluation result.
- Approval and audit records for high-impact actions.
- Incident and abstention metrics per agent.

## Conformance and named gaps

Agent identity and evaluation coverage are maturing programs; unregistered agent surfaces are named gaps, not assumed conformant. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
