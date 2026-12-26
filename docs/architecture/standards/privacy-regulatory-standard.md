---
type: standards
hub: platform
owner: CLO lane
status: active
version: 1.0.0
standards: [GDPR, CCPA-CPRA, EU-AI-Act, ISO-27701]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Privacy and Regulatory Standard

**Owner capability:** SupraPre (privacy and regulatory), SupraSec (enforcement), owning capability (its data).

## Purpose

Personal and regulated data is minimized, consented, exportable, deletable, and classified by risk before processing begins.

## Standards adopted

| Standard | Role here |
|---|---|
| GDPR and CCPA/CPRA | Lawful basis, minimization, consent, portability, deletion, breach duties |
| EU AI Act | Risk classification, transparency, and human oversight for AI systems |
| ISO/IEC 27701 | Privacy information management extending the security management system |

## Normative requirements

1. Collect and process only data necessary for the stated purpose; purpose is recorded per dataset in the data standard inventory.
2. Consent and transparency cover telemetry, external sharing, and automated decision-making; export and deletion endpoints cascade across relational, object, and vector stores with proof.
3. Personal data never appears unencrypted in derived indexes or telemetry; classification drives encryption, access, and retention.
4. AI systems carry a recorded risk classification with required transparency and human oversight before deployment.
5. Regulated activity (financial, market data, payments) conforms to the governing rules of its domain; the owning capability names the rule set and evidence in its document.
6. Privacy and regulatory exceptions require owner, legal basis, compensating control, and expiry; expired exceptions block release of the affected capability.

## Enforcement

- Data classification and retention checks in capability review.
- Deletion and export journeys tested as system-integration tests.
- Regulatory mapping reviewed when rules or scope change.

## Evidence

- Processing inventory: purpose, basis, classification, retention per dataset.
- Deletion and export proof records.
- AI risk classification register.

## Conformance and named gaps

Processing inventory completeness is a named gap until every capability states its datasets under the data standard. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
