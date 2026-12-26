---
type: standards
hub: sechub
owner: CISO-bhdm
status: active
version: 1.0.0
standards: [ISO-27001, NIST-CSF, NIST-SP-800-53, NIST-SP-800-218, OWASP-ASVS, OWASP-WSTG, OWASP-SAMM]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Identity and Security Standard

**Owner capability:** SupraSec (identity, authorization, credentials policy), SupraWho (identity context), SupraAud (audit evidence).

## Purpose

Zero-trust identity and authorization: every caller authenticated, every operation authorized default-deny, every high-consequence act audited and attributable.

## Standards adopted

| Standard | Role here |
|---|---|
| ISO/IEC 27001 | Information security management system and control objectives |
| NIST Cybersecurity Framework | Govern, identify, protect, detect, respond, recover |
| NIST SP 800-53 | Control catalogue; developer testing, flaw remediation, monitoring, input validation |
| NIST SP 800-218 (SSDF) | Secure software development practices: prepare, protect, produce, respond |
| OWASP ASVS | Application security requirements: level 2 platform floor, level 3 for identity, authorization, audit, payments, execution, signing |
| OWASP WSTG | Security testing procedures mapped to requirements |
| OWASP SAMM | Security program maturity: governance, design, implementation, verification, operations |

## Normative requirements

1. Authentication is federated with strict state validation and proof-key exchange; all identity-provider attributes are stored at sign-in, access-controlled, never widened by callers.
2. Authorization is default-deny, evaluated centrally from tenant, membership, role, and entitlement context; a caller never disables its own enforcement; configuration switches default fail-closed.
3. Credentials are short-lived, audience-scoped, and caller-bound: subject derives from the authenticated credential, claims are allow-listed, delegation requires an explicit grant with proposer not equal to approver, and minting and use are audited. Credentials beyond references never leave the security capability.
4. Every privilege change, financial act, configuration update, and high-consequence automated decision writes a tamper-evident audit record.
5. Agents are untrusted callers: thin think wrappers over deterministic doors, owning no data, logic, configuration, or doors; deterministic work never runs in an agent runtime.
6. Security requirements are mapped per operation to ASVS level, test procedure, mechanism, evidence, and exception with owner and expiry; unmapped high-integrity operations do not merge.

## Enforcement

- Policy Gate auth and permission shape in operation definitions; generation never widens scope or drops human approval.
- Negative and abuse tests mandatory for high-integrity operations.
- Secret and dependency scanning as required checks; findings named by severity.

## Evidence

- ASVS requirement map with evidence links per capability.
- Audit chain verification and tamper-alert records.
- Threat model per hub architecture document, traced to controls.

## Conformance and named gaps

Detection and response automation and caller-bound signing completion are open programs; this standard names the target state and does not claim closure. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
