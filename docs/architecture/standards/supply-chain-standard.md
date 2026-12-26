---
type: standards
hub: platform
owner: COO lane
status: active
version: 1.0.0
standards: [NIST-SP-800-218, SLSA, SPDX]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Supply Chain Standard

**Owner capability:** SupraOps (build and dependency operation), SupraSec (policy), each capability (its dependencies).

## Purpose

Every artifact is built from pinned, verified inputs: dependencies locked, scanned, attributed, and reproducible, with provenance from source to deployment.

## Standards adopted

| Standard | Role here |
|---|---|
| NIST SSDF | Protect the software: verify third-party components, protect code and build |
| SLSA | Build provenance levels: source, build, and artifact integrity |
| SPDX | Software bill of materials format and licence attribution |

## Normative requirements

1. Dependencies are pinned by lockfile; any install that rewrites the lockfile is diffed against main and verified by clean install before push; silent pruning is a defect.
2. Dependency and secret scanning are required checks; findings are named by severity with owner and remediation or accepted-risk expiry. Automated dependency pull requests are reference only; a wanted upgrade is re-implemented as a lane change under the standard gate.
3. A software bill of materials is generated per release with licence attribution; unlicensed or incompatible components block release.
4. Build inputs are pinned and provenance is recorded: source revision, builder identity, artifact digest; deployment verifies digest before promotion.
5. External services sit behind ports and adapters with credentials held only as security-capability references; a compromised dependency can be replaced without rewriting capability logic.
6. Reuse of maintained open-source components precedes custom code; a new dependency states purpose, maintenance health, licence, and exit path in the tracking issue.

## Enforcement

- Required scanning checks on every pull request.
- Lockfile diff and clean-install verification before push.
- Release provenance verification at deployment.

## Evidence

- Bill of materials per release.
- Scan findings with disposition per severity.
- Provenance record linking artifact to source revision.

## Conformance and named gaps

Bill-of-materials generation and provenance verification are named completions under delivery automation, not yet claimed as operating. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
