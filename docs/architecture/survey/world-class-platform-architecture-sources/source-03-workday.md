# Source 03 — Workday (Extend, Prism, Integration Cloud, Security, Tenants)
- URLs:
  - https://doc.workday.com/workday-education/en-us/course-manuals/workday-extend-for-developers/projects-and-pages.html
  - https://www.workday.com/en-us/ai-platform/agent-app-builder.html
  - https://doc.workday.com/workday-education/en-us/course-manuals/workday-extend-model-components-and-orchestrations/orchestrations.html
  - https://doc.workday.com/workday-education/en-us/course-manuals/hcm-core-for-administrators/configurable-security-framework.html
  - https://doc.workday.com/admin-guide/en-us/reporting-and-analytics/prism-analytics/securing-data-in-tables-and-datasets/bwd1502220225338.html
  - https://www.workday.com/content/dam/web/en-us/documents/datasheets/workday-tenants-datasheet.pdf
  - https://forms.workday.com/content/dam/web/en-us/documents/whitepapers/zero-trust-whitepaper-re-enus.pdf
  - https://www.workday.com/content/dam/web/en-us/documents/datasheets/datasheet-workday-cloud-connect-platform.pdf (Integration Cloud)
- Read: 2026-12-02 — index

Facts:
- Single codebase / single codeline for all customers; every customer same version; twice-yearly feature releases (Mar/Sep, 2026R2 19 Sep 2026) + weekly service updates; updates to 3,400+ customers at once in 4-hour window (vendor claim in release guide).
- Tenant = unique instance with own URL, security, config; families: Production (gold copy), Sandbox (weekly refresh from Prod), Sandbox Preview (receives feature release ~5 weeks early, refreshed 2x/yr), Implementation (on-demand refresh, separately purchased), Demo/Customer Central.
- In-memory object data model: complex data/relationships stored as metadata; single object data model across HCM/Finance; user-defined + system-reserved dimensionality follows transaction; persistent stores for recovery/availability; no reliance on queries to static relational tables (vendor whitepaper).
- Extend: framework for custom apps on Workday platform, inside tenant, inheriting data model + security model; App Builder (browser IDE, visual + code/PMD JSON pages), App Hub (stores source, build pipeline to deployable artifact), Development tenants per company, deploy app to 1+ tenants; Orchestrate (Orchestration Builder, drag-drop, event-driven, sync/async, for small transactional data not heavy processing; log files deleted after 30 days); Extend Essentials vs Professional; update-safe commitment; Workday Build umbrella (Extend + Flowise/agents, 2026).
- Prism Analytics: ingest/transform/blend Workday + external data (SFTP, S3, Workday reports) inside tenant boundary, preserving security context; columnar / Apache Spark-based engine on Object Management System (secondary source); Data Catalog tables/datasets/data-change tasks/app sources; security via Workday security domains + table/dataset sharing (owner can grant Viewer/Editor etc.); access to table/dataset is unconstrained once granted — can view all fields/data regardless of origin.
- Configurable security: functional areas > domains (tasks/reports/data/web services, Workday-owned, cannot add/remove items) + business process types (steps/approvals, who can initiate/approve/cancel/rescind); security groups (Workday-assigned, user-based, role-based; constrained vs unconstrained); policies only take effect after Activate Pending Security Policy Changes.
- Identity: native passwords, SAML SSO, OIDC, X.509 for users/web services; ISUs (Integration System Users) per integration, own security group, least-privilege Get/Put domains; OAuth API clients.
- Integration Cloud: embedded ESB iPaaS, EIB (no-code wizard, simple-moderate), Workday Studio (Eclipse-based, complex), packaged/configurable connectors, hundreds of versioned SOAP + REST APIs, RaaS (Reporting as a Service); single security model spans all apps; APIs fully versioned so integrations survive updates.
- Zero Trust whitepaper: in-memory model insulates from relational auditing challenges; audits/records every transaction and even data views; always-on monitoring; microsegmentation/least privilege via configurable security.
- Observability gap: Workday does not publish a Salesforce-Shield-like per-tenant event-log product in public docs found; observability is via audit logs, integration monitoring/scheduling/notifications in Integration Cloud, Orchestrate logs (30-day retention), and release preview testing. Flag as less externally documented.
