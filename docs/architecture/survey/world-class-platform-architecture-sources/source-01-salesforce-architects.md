# Source 01 — Salesforce Architects: Platform Multitenant Architecture
- URL: https://architect.salesforce.com/docs/architect/fundamentals/guide/platform-multitenant-architecture.html
- Read: 2026-12-02 (index + browser_open, page crawled 2026-12-02 23:18 UTC) — verified live via browser_open
- Type: primary vendor architecture brief

Facts:
- Heart is multitenant, metadata-driven design. Single shared multitenant DB with single schema stores tenant metadata + data; multitenant kernel reads metadata/data to dynamically provide tenant-specific apps, logic, APIs at runtime.
- Clear separation: Salesforce-managed kernel vs tenant-managed metadata; Salesforce, tenants, ISVs evolve independently.
- Tenant = org, every org-specific record has OrgID; all data/metadata/pivot tables physically partitioned by OrgID (partition pruning).
- UDD: MT_Objects (ObjID, OrgID, ObjName), MT_Fields (FieldID, OrgID, ObjID, FieldName, type, IsIndexed, FieldNum), MT_Data with flex columns Value0..ValueN (variable-length string, canonical format), MT_Indexes / MT_Unique_Indexes pivot tables, MT_Clob, MT_Fallback_Indexes, MT_Name_Denorm, MT_Relationships.
- No real DDL/compile on custom object/code creation — metadata stored, virtual components materialised at runtime; metadata caches (MRU) avoid recompilation/disk I/O.
- Online schema maintenance without locking/downtime for other orgs; changing picklist->text allocates new slot, bulk-copies, repoints metadata.
- Query optimizer uses tenant-, group-, user-level statistics + security tables (Groups, Members, GroupBlowout, CustomShare); pre-queries then optimal SQL.
- Separate search engine, per-org indexes, MRU cache for recently updated rows; fallback search via MT_Fallback_Indexes.
- Bulk processing baked into APIs; partial-save mode isolates faults, rolls back offending rows, continues.
- Governors/limits: CPU, memory, SOQL/DML counts, callouts etc. to prevent monopolisation. Deployment to prod requires >=75% Apex unit-test coverage; deployment is single transaction copying metadata + rerunning tests, rollback on failure; tests rerun on every platform release.
- Recycle Bin: soft delete via IsDeleted, 15 days restore, cascade for master-detail, null for lookup.
- Hyperforce: public-cloud infra (AWS, later GCP), multi-AZ, end-to-end encryption at rest/in transit, Zero Trust, least privilege, blue/green releases ~1 min/yr maintenance, data residency by country, EU Operating Zone.
- APIs: REST + SOAP, Metadata API, Bulk API, SOQL/SOSL, Platform Events/streaming. Apex (Java-like) stored as metadata, compiled, MRU-cached; Flow declarative, LWC client-side.
- Releases: 3x/year Spring/Summer/Winter (from other sources in same brief + Well-Architected).
