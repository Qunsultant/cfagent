# Source 02 — Salesforce Well-Architected: Reliability, Operational Excellence, DevOps Patterns
- URLs:
  - https://architect.salesforce.com/docs/architect/well-architected/guide/reliability.html
  - https://architect.salesforce.com/docs/architect/well-architected/guide/operational-excellence.html
  - https://architect.salesforce.com/docs/architect/well-architected/guide/operational-excellence-devops-patterns
- Read: 2026-12-02 — index (search results)
- Also: https://resources.docs.salesforce.com/240/latest/en-us/sfdc/pdf/salesforce_app_limits_cheatsheet.pdf (governor limits: 100 SOQL sync / 200 async, 50k records retrieved, 150 DML, 10k DML records, 10k ms CPU sync / 60k async, 6MB heap sync / 12MB async, 10 min txn)

Facts:
- Shared responsibility: Salesforce operates infra/servers/DB/runtime/network; customer owns reliability of everything above infra — data models within governor limits, transactions, monitoring, DR.
- Observability: Event Monitoring (Shield add-on) — Event Log Files for API calls, logins, Apex, SOQL, Visualforce/Lightning, report runs with user/timestamp/duration/outcome; platform status at trust.salesforce.com; SLIs include platform uptime, page load, API response time, txn success rate.
- Design observability from v1, not retrofit; logs/metrics/traces adapted to multitenant model.
- DevOps good patterns: all metadata in Git in Salesforce DX source format, scratch orgs ephemeral per feature, PR review for declarative config as for code, GitFlow/GitHub Flow/trunk-based, Developer/Dev Pro/Partial Copy/Full Copy sandboxes tiered by purpose, env-specific config via Custom Metadata Types/Settings, post-refresh automation via CLI.
- Anti-patterns: org as source of truth, shared dev sandbox, direct-in-prod changes.
- Releases: 3 major/year, test in sandbox during preview; governor limits are the noisy-neighbour control.
- Security: profiles = mandatory baseline, permission sets = additive only (cannot remove), Connected Apps OAuth 2.0 / SAML / OIDC, admin-approved users pre-authorised recommended; Einstein Trust Layer for AI (masking, zero retention, audit).
