# Source 04 — SAP BTP / CAP
- URLs:
  - https://cap.cloud.sap/docs/guides/multitenancy/ (Deploy Multitenant SaaS Applications)
  - https://cap.cloud.sap/docs/guides/multitenancy/mtxs (MTX Services Reference)
  - https://community.sap.com/t5/sap-cap-blog-posts/building-a-saas-multitenant-application-using-sap-cap-framework-without-a/ba-p/14388822
  - https://community.sap.com:443/t5/technology-blog-posts-by-sap/multitenant-application-using-cloud-application-programming-model-cap/bc-p/13501647
  - https://architecture.learning.sap.com/docs/ref-arch/29b7c8 (Multitenant SaaS Reference Architecture — ARCHIVED, retired/obsolete, reference only)
  - https://community.sap.com:443/t5/technology-blog-posts-by-members/part-2-architecting-saas-resilience-against-s-4hana-variance/ba-p/14248778
  - https://www.spadoom.com/en/blog/s4hana-public-cloud-side-by-side-extensions-sap-baip/ ; https://erpfde.com/topics/cap-and-side-by-side-extensions/
  - https://blogs.sap.com/t5/technology-blogs-by-sap/kyma-integration-with-sap-cloud-logging-part-1-introduction-and-shipping/ba-p/13648649
  - https://www.sueel.de/docs/sap-btp ; https://www.infovers.com/tools/btp-service-explorer
- Read: 2026-12-02 — index

Facts:
- BTP = unified PaaS to integrate/extend/build around SAP + third-party without modifying core; 5 pillars (app dev/automation, integration, data-to-value, AI, security/governance/ops). Runtimes: Cloud Foundry, Kyma (managed K8s + Istio + serverless), ABAP Environment. Since May 2026 BTP folded into SAP Business AI Platform (BAIP) per secondary source — verify before relying.
- CAP: framework of languages/libraries/tools for enterprise services; CDS (Core Data Services) model-first: define entities/services in CDS, CAP generates OData v4 (also v2 via adapter), REST, DB schema, auth checks. Java (Spring Boot) + Node.js/TypeScript.
- Multitenancy: @sap/cds-mtxs package = multitenancy + feature toggles + extensibility (MTX). Enable via cds add multitenancy / flags multitenancy/extensibility/toggles true. MTX services (SaaS Provisioning, Deployment, Model Provider, Extensibility) consumable via REST, embedded or sidecar (Java requires sidecar).
- Tenant lifecycle: provider vs subscriber subaccounts; SaaS Registry (saas-registry) manages subscribe/unsubscribe callbacks; Service Manager creates per-tenant SAP HANA HDI container and tenant-specific DB connections (database-per-tenant isolation, in CAP Java + mtx-sidecar pattern); Approuter is single entry point, TENANT_HOST_PATTERN regex extracts tenant subdomain, forwards to tenant UAA/identity zone; XSUAA shared-tenant mode mandatory, creates OAuth2 client per app per tenant; scopes mtcallback (onboarding) + mtdeployment (redeploy DB artifacts).
- Alternative lightweight pattern: no-DB SaaS app — Approuter + CAP srv + XSUAA + SaaS Registry only, tenant isolation via routing/auth, no per-tenant DB.
- Extensibility: CDS extension mechanism — base model protected (Core Model Protection), per-tenant extension CDS deployed only to that tenant's container, merged into schema + OData/REST only for that tenant; feature toggles per tenant. Clean Core: Level A = only publicly released/stable interfaces; side-by-side on BTP = Level A; on-stack = key-user (low/no-code) + developer (ABAP Cloud/RAP via released extension points); classic modification = Level D / not clean.
- Security: xs-security.json defines scopes + role templates; CDS @requires (service/entity/action) + @restrict [{grant, to, where}] declarative, evaluated before handlers; instance-based auth via where: createdBy=$user / country=$user.Country; single-entity forbidden READ returns 404 not 403; mocked auth local only, production jwt/xsuaa or ias (SAP Cloud Identity Services); Approuter xs-app.json; role collections in BTP cockpit; Destination + Connectivity (Cloud Connector) for on-prem S/4, mTLS/OAuth2 JWT, never static Basic Auth to ERP APIs (secondary guidance).
- Integration: Integration Suite (Cloud Integration iFlows, API Management, Event Mesh / Advanced Event Mesh, Open Connectors, Integration Advisor); events e.g. BusinessPartner.Changed via Event Mesh; Destination service for outbound config.
- Account model: Global Account (contract) > directories (optional, up to 5 levels) > subaccount (region-specific) > Cloud Foundry org/space or Kyma namespace; entitlements (right to use) + quotas (amount) assigned global->subaccount; services as subscriptions vs instances/service keys.
- Deployment/ops: MTA (mta.yaml) multi-target app for CF, Helm for Kyma; Cloud Transport Management (cTMS) + SAP Cloud ALM for change/deployment, monitoring, exception/real-user monitoring; SAP Cloud Logging (OpenSearch-based, OpenTelemetry, logs/metrics/traces for CF/Kyma) succeeded Application Logging; Alert Notification service; CI/CD via SAP Continuous Integration and Delivery service or bring-your-own.
- Note: SAP multitenant SaaS reference architecture page is archived/retired — do not rely on it as current guidance.
