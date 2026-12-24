---
type: survey
status: snapshot
domains: [agentic, platform, quality]
capabilities: [SupraRSI]
issue: "#7048"
adr: []
---

# Framework Process Taxonomy — Grounding an "Agentic <Family>" Taxonomy

## Summary

**Answer in one paragraph.** No major framework uses "Agentic DevOps", "Agentic FinOps", "Agentic SecOps" or "Agentic BizOps" as a standard term, and none prescribes a "<Qualifier> <Family>" naming pattern. Those four phrases do appear — since ~2025–2026 — in vendor and practitioner blogs as *emerging industry usage*, not in ISO, NIST, ITIL, COBIT, TOGAF, CMMI or CSA documents. The underlying unqualified families **are** established: DevOps, FinOps (FinOps Foundation, 2026 framework), SecOps and BizOps/DataOps are each defined by a distinct *asset / outcome* (code delivery, technology spend, security operations, business operations / data pipelines), and that domain-by-asset distinction is exactly how the frameworks classify work. The frameworks classify by **(a) lifecycle phase** (TOGAF ADM, ITIL value chain, ISO 42001 A.6 life cycle, NIST AI RMF), **(b) governance vs management vs operation** (COBIT EDM vs APO/BAI/DSS/MEA; ISO Harmonized Structure clauses 4–10; ITIL SVS governance vs practices), and **(c) subject/theme** (ISO 27001's 4 themes, CSA CCM's 17 domains, NIST CSF's 6 Functions, APQC PCF's 13 categories). A qualified "Agentic <Family>" taxonomy is therefore **consistent in structure** (qualifier = mode of execution, family = domain of work — the same two-axis logic as "Managed budget and costs" or "Service financial management"), **provided** "Agentic" is defined strictly as *agents act within guardrails, humans own strategy/policy/approval* and each family is scoped to the domain's established processes, not re-invented. The synthesis (§16) gives a proposed contents list per family, mapped to the frameworks.

**Confidence / basis:** `index` only (web-index searches, 1 Dec 2026). No paywalled standard text was read — ISO/PeopleCert/ISACA full texts are licensed — so clause-level claims are taken from official summaries and reputable secondary guides, and are flagged where they rest on secondary sources. No live-browser verification was performed; URLs below are verbatim from search results.

**Caveat on currency:** ISO 9001:2026 was published 16 Sep 2026, replacing 9001:2015; PeopleCert announced ITIL (Version 5) in Feb 2026, with ITIL 4 certifications to retire end-2027; CSA CCM v4.1 (early 2026) has 207 controls vs v4.0's 197. The groupings quoted are the current ones cited, but check the edition in force when adopting.

---

## 1. ISO 9001 — process approach

**How it groups processes: it does not prescribe a taxonomy.** ISO 9001:2015 (and 2026, same Harmonized Structure) requires the organisation to determine the processes needed for its QMS, their sequence and interaction, inputs/outputs, owners, risks and measurement (clause 4.4), under the "process approach": a process is "a set of interrelated or interacting activities that use inputs to deliver an intended result", managed as an integrated system with PDCA and risk-based thinking.
- Source: https://www.iso.org/files/live/sites/isoorg/files/archive/pdf/en/iso9001_2015_process_approach.pdf

**Structure it does impose:** clauses 4–10 on the Harmonized Structure shared by all modern ISO management-system standards: 4 Context of the organization, 5 Leadership, 6 Planning, 7 Support, 8 Operation, 9 Performance evaluation, 10 Improvement.
- Source: https://www.schellman.com/blog/iso-certifications/what-are-iso-9001-requirements
- 2026 edition note: https://www.nibusinessinfo.co.uk/content/iso-9001-quality-management-standard — "ISO 9001:2026 … published … 16 September 2026 and replaces ISO 9001:2015"; clauses 4–10 as above.

**Practitioner convention (not in the standard):** three macro-families — **Core / customer-oriented processes (COP)** (directly create customer-perceived value, order to delivery), **Management / steering processes (MP)** (strategy, planning, monitoring, improvement), **Support processes (SP)** (resources — HR, finance, IS, procurement — without directly creating value).
- Source: https://www.symalean.com/en/resources/blog/cartographie-processus-iso-9001 — "Support processes … provide the resources (human, material, or financial) necessary … human resources, financial management, information systems, and procurement."
- Also: https://iso9001expert.com/blog/process-approach-iso-9001-map-measure-processes/ — "ISO 9001 does not prescribe a specific taxonomy, but the most auditable … approach uses three tiers: Core / Support / Management."

**Financial processes:** sit in **Support** in this convention (financial management as a resource provider). The standard itself has no billing/budgeting process.
**AI/agents:** silent. No mention of AI-driven, agent-driven or automated processes in the process approach.

## 2. ISO/IEC 20000 — service management

**Grouping:** a management-system standard on the same Harmonized Structure (clauses 4 Context, 5 Leadership, 6 Planning, 7 Support, 8 Operation, 9 Performance evaluation, 10 Improvement), whose operational core is clause 8, organised as one general requirement plus six practice areas:
- 8.1 Operational planning and control
- 8.2 Service portfolio — service planning, control of parties involved, service catalogue, asset management
- 8.3 Relationship and agreement — business relationship management, service level management, supplier management
- 8.4 Supply and demand — **budgeting and accounting, demand management, capacity management**
- 8.5 Service design, build and transition — change, service design/build, transition
- 8.6 Resolution and fulfilment — incident, service request, problem management
- 8.7 Service assurance — availability, continuity, information security management
- Source: https://governancedocs.com/iso-20000-mandatory-documents/ ; overview: https://blog.pacificcert.com/iso-iec-20000-1-2018-standardize-it-operations-with-a-globally-recognized-framework/ (2018 edition current; Amd 1 Feb 2024 added climate-action updates)

**Governance vs management vs operational:** the split is by clause level, not by named process type — leadership/planning (5–6) govern and plan, clause 8 operates, clause 9–10 monitor/improve. It does not use COBIT-style EDM/APO language.
**Financial processes:** explicitly **8.4 Supply and demand — budgeting and accounting**. That is the ISO 20000 home for budgeting, accounting and (by extension) chargeback/showback for services; there is no separate "FinOps" or billing process. Note the 2011 edition grouped the same work differently (cl. 6 service delivery, 7 relationship, 8 resolution, 9 control processes) — use the 2018 grouping.
- Older grouping source: https://pecb.com/en/whitepaper/isoiec-200002011-service-management-system-requirements
**AI/agents:** silent in the standard as summarised; no AI/agent process is defined.

## 3. ISO/IEC 27001 — information security management

**Grouping:** Harmonized Structure clauses 4–10 (same as 9001/42001/20000) plus a normative reference catalogue, **Annex A: 93 controls in 4 themes** (2022 edition; 2013 had 114 controls in 14 domains):
- **A.5 Organizational — 37 controls** (policies, roles, suppliers, threat intelligence, incident response, governance)
- **A.6 People — 8 controls** (screening, employment terms, awareness, discipline)
- **A.7 Physical — 14 controls** (secure areas, equipment, media)
- **A.8 Technological — 34 controls** (access control, cryptography, secure development, logging/monitoring)
- Source: https://www.isto.ch/insights/iso27001-annex-a-themes ; also https://secureframe.com/hub/iso-27001/controls

This is a **control catalogue grouped by what the control operates on** (organisation / people / physical / technology), not a process taxonomy. The ISMS processes themselves (risk assessment/treatment, internal audit, management review) live in clauses 6, 9, 10. ISO/IEC 27002:2022 adds optional attribute tags (control type, CIA, NIST CSF concept, operational capability, security domain).
**Governance vs management vs operational:** implicit — A.5 is governance/policy, A.8 is largely operational/technical; the standard does not label processes that way.
**Financial processes:** none. No budgeting, billing or chargeback control; finance appears only indirectly (supplier relationships A.5.19ff, ICT readiness for business continuity A.5.30).
**AI/agents:** silent in 27001:2022 itself (AI-specific governance is delegated to 42001; cloud-specific control A.5.23 is the closest). Secure coding A.8.28 and monitoring A.8.16 are relevant to agent code, but the standard does not name agents.

## 4. ISO/IEC 42001 — AI management systems (AIMS)

**Grouping:** the only framework in scope whose *subject is AI itself*. Published Dec 2023, "the world's first AI management system standard", Harmonized Structure clauses 4–10 + PDCA, for organisations that develop, provide or use AI systems.
- Source: https://www.iso.org/standard/42001 — "specifies requirements for establishing, implementing, maintaining, and continually improving an Artificial Intelligence Management System (AIMS)"; "using the Plan-Do-Check-Act methodology."
- Clause detail: https://casrai.org/guides/iso-42001 — Cl. 4 Context (incl. the organisation's role: developer / producer / provider / user), Cl. 5 Leadership & AI policy, Cl. 6 Planning (three assessments: **AI risk assessment 6.1.2, AI risk treatment + Statement of Applicability 6.1.3, AI system impact assessment 6.1.4**), Cl. 7 Support, Cl. 8 Operation, Cl. 9 Performance evaluation, Cl. 10 Improvement.

**Annex A — 38 reference controls in 9 control objectives (A.2–A.10):**
| Ref | Objective | Controls |
|---|---|---|
| A.2 | Policies related to AI | 3 |
| A.3 | Internal organization | 2 (AI roles/responsibilities; reporting concerns) |
| A.4 | Resources for AI systems | 5 (data, tooling, computing, human resources) |
| A.5 | Assessing impacts of AI systems | 4 |
| A.6 | AI system life cycle | 9 (responsible development, requirements, design, verification & validation, deployment, operation & monitoring, technical documentation, event logs) |
| A.7 | Data for AI systems | 5 (acquisition, quality, provenance, preparation) |
| A.8 | Information for interested parties | 4 |
| A.9 | Use of AI systems | 3 (responsible use, use per intended purpose) |
| A.10 | Third-party and customer relationships | 3 |
- Source: https://drel.ai/blog/iso-42001-annex-a-controls ; https://www.ogtechnologies.co/insights/iso-42001-annex-a-controls/

**What it says about AI-driven / agent-driven processes:** it governs the *AI system life cycle* (A.6) and *use* (A.9) — including operation, monitoring, human oversight, incident communication and logging — but it **does not use the word "agent" or "agentic"** and does not define an "agent-driven process" as a process type. Its unit is the *AI system*, not the agent; an agentic workflow is therefore, in 42001 terms, an AI system in the Use phase (A.9) whose life cycle (A.6.2), data (A.7), impact assessment (A.5) and third-party allocation (A.10) must be governed. It is the natural governance home for "Agentic" as a qualifier: any Agentic family must satisfy A.5/A.6/A.9 (impact, life-cycle, responsible use) and A.8 (transparency to users).
**Financial processes:** none — no cost/billing control. Resources (A.4) covers computing resources, not budgets.

## 5. ITIL 4

**Grouping — two axes:**
1. **Service Value System (SVS)** — 5 components: Guiding Principles, Governance, Service Value Chain, Management Practices, Continual Improvement.
2. **Service Value Chain** — 6 activities, combined into value streams: **Plan, Improve, Engage, Design and Transition, Obtain/Build, Deliver and Support**.
3. **34 management practices in 3 categories** (replacing v3's 26 processes + 4 functions):
   - **General management (14):** architecture, continual improvement, information security, knowledge, measurement & reporting, organizational change, portfolio, project, relationship, risk, **service financial management**, strategy, supplier, workforce & talent.
   - **Service management (17):** availability, business analysis, capacity & performance, change enablement, incident, IT asset, monitoring & event, problem, release, service catalogue, service configuration, service continuity, service design, service desk, service level, service request, service validation & testing.
   - **Technical management (3):** deployment, infrastructure & platform, **software development and management**.
   - Source: https://itsm.tools/34-itil-4-management-practices/ ; SVS/value chain: https://www.manageengine.com/ca/products/service-desk/itsm/what-is-itil-4.html
   - 7 guiding principles incl. **"Optimize and automate"** — "fix a workflow before automating it, since automating a process that creates no value just moves the waste faster": https://alloysoftware.com/blog/itil-svs/

**Governance vs management vs operational:** Governance is a named SVS component (directs/controls); practices are management capabilities; the value chain's Deliver & Support is the operational end. ITIL does not label individual practices "governance" vs "operational" — the general/service/technical split is by *origin* (adapted from general business management / developed in ITSM / adapted from technology management), not by governance level.

**Financial processes:** **Service financial management** (general management practice) — budgeting, accounting and charging for IT services. That is ITIL's home for billing/chargeback. Portfolio management covers investment prioritisation.
**AI / automation:** ITIL 4 itself has **no AI practice and no "agentic" practice**; automation is a guiding principle ("Optimize and automate") and is embedded in practices (e.g. monitoring & event, deployment). Secondary guidance treats AI as an *enhancement inside existing practices*, not a new practice: "AI enhances ITIL without replacing it … Emerging capabilities such as context-aware and agentic AI can go beyond intent detection to reason … plan, and execute multi-step workflows … with guardrails" (https://www.moveworks.com/us/en/resources/blog/itil-ai-transforming-it-service-management). Practitioner advice is to start in suggestion-only mode, keep human review, and use change enablement / information security / knowledge management to govern AI actions (https://www.prepaway.com/certification/itil-itilfnd-v4-service-management-in-ai-driven-teams/). PeopleCert's **ITIL (Version 5)**, announced Feb 2026, is positioned with explicit AI attention; ITIL 4 certifications retire end-2027 (ibid.).

## 6. TOGAF (ADM)

**Grouping: a cycle, not a process catalogue.** The Architecture Development Method is Preliminary + Phases A–H, with Requirements Management at the centre:
- **Preliminary** — establish architecture capability, principles, tailoring
- **A Architecture Vision** — scope, stakeholders, Statement of Architecture Work
- **B Business Architecture** — baseline/target business architecture: capabilities, value streams, organisation and processes
- **C Information Systems Architectures** — Data + Application architectures
- **D Technology Architecture** — platforms/infrastructure
- **E Opportunities & Solutions** — work packages, transition architectures
- **F Migration Planning** — Implementation & Migration Plan (prioritised by business value, cost, risk)
- **G Implementation Governance** — architecture contracts, compliance reviews
- **H Architecture Change Management** — monitor change, trigger new cycle
- Source: https://www.visual-paradigm.com/guide/the-complete-guide-to-the-togaf-architecture-development-method-adm/ ; https://togafarchitects.com/togaf-adm-phases-explained/

TOGAF also has four architecture domains (Business, Data, Application, Technology) and an Enterprise Continuum / Architecture Repository for classifying artefacts. It is a *method for producing architectures*, not a taxonomy of operational processes — it classifies **work by phase in a change cycle**, and business processes appear only as content of Phase B.
**Governance vs management vs operational:** Phase G is governance (oversight/conformance); Phases A–F are planning/design; operation itself is out of scope (TOGAF hands over to ITSM/operations).
**Financial processes:** none as a process family. Cost appears only as a **decision criterion in Phase F** (cost/risk/value prioritisation) and in business-case content.
**AI/agents:** silent in the ADM as summarised; no AI phase or agent concept. (TOGAF 10th ed., 2022.)

## 7. COBIT 2019

**Grouping: 40 governance & management objectives in 5 domains — the clearest governance-vs-management split in scope:**
- **EDM — Evaluate, Direct and Monitor (5, governance):** EDM01 governance framework, EDM02 benefits delivery, EDM03 risk optimization, EDM04 resource optimization, EDM05 stakeholder engagement.
- **APO — Align, Plan and Organize (14, management):** APO01 I&T management framework, APO02 strategy, APO03 enterprise architecture, APO04 innovation, APO05 portfolio, **APO06 managed budget and costs**, APO07 human resources, APO08 relationships, APO09 service agreements, APO10 vendors, APO11 quality, APO12 risk, APO13 security, APO14 data.
- **BAI — Build, Acquire and Implement (11, management):** programmes, requirements, solutions identification/build, availability & capacity, organisational change, IT changes, change acceptance, knowledge, assets, configuration, projects.
- **DSS — Deliver, Service and Support (6, management):** DSS01 operations, DSS02 service requests & incidents, DSS03 problems, DSS04 continuity, **DSS05 managed security services**, DSS06 business process controls.
- **MEA — Monitor, Evaluate and Assess (4, management):** MEA01 performance & conformance, MEA02 system of internal control, MEA03 compliance with external requirements, MEA04 assurance.
- 5 + 14 + 11 + 6 + 4 = 40 (5 governance + 35 management). Source: https://www.cyberarrow.io/blog/cobit-objectives-a-guide-to-the-40-cobit-2019/ ; https://exampreprise.com/study-guides/cobit-2019/forty-objectives-core-model

Each objective is described by 7 components (processes; organisational structures; principles/policies; information; culture/ethics/behaviour; people/skills; services/infrastructure/applications). COBIT also has 11 design factors for tailoring and capability levels 0–5.

**Financial processes:** **APO06 Managed budget and costs** — "planning, allocating, and monitoring I&T budgets and costs" (evidence: budgets, forecasts, chargeback model, cost dashboards — https://cybersigmacs.com/knowledge-center/cobit/). EDM04 (resource optimization, incl. IT costs) governs it from above; APO05 (portfolio) prioritises the spend. This is the COBIT home for FinOps-type work. There is no billing process per se.
**AI / automation:** COBIT 2019 core has **no AI objective and no agent concept**. ISACA's Jan 2025 white paper *Leveraging COBIT for Effective AI System Governance* applies the existing 40 objectives across the AI life cycle (e.g. BAI in deployment) *without adding a new objective*: "COBIT is uniquely positioned to address the distinct challenges AI systems introduce, including … ethics, accountability, transparency, and compliance" (https://www.isaca.org/resources/white-papers/2025/leveraging-cobit-for-effective-ai-system-governance). DSS06 (business process controls, incl. automated controls embedded in business processes) is the natural home for controls over automated/agent-executed steps. See also https://www.isaca.org/resources/news-and-trends/isaca-now-blog/2025/cobit-a-practical-guide-for-ai-governance.

## 8. CMMI (v2.0, 2018)

**Grouping: 4 Category Areas → 12 Capability Areas → 25 Practice Areas** (v1.3's "process areas" renamed "practice areas" in v2.0), plus maturity levels 0–5 (v2.0 has 6 levels incl. 0 Incomplete) and capability levels per practice area.
- **Doing** — producing/delivering quality solutions. Capability Areas: Ensuring Quality; Engineering & Developing Products; Delivering & Managing Services; Selecting & Managing Suppliers.
- **Managing** — planning/managing work & workforce. Capability Areas: Planning & Managing Work; Managing Business Resilience; Managing the Workforce.
- **Enabling** — supporting implementation. Capability Areas: Supporting Implementation; Managing Safety; Managing Security.
- **Improving** — sustaining/improving performance. Capability Areas: Sustaining Habit & Persistence (incl. Governance GOV, Implementation Infrastructure II); Improving Performance (incl. Process Management PCM, Managing Performance & Measurement MPM).
- Source: https://stage.spyro-soft.com/blog/automotive/process-areas-in-cmmi-2-0-model ; https://blog.e-zest.com/cmmi-v2.0-explained

Practice areas include (Development/Services views differ slightly): Requirements Development & Management (RDM), Technical Solution (TS), Product Integration (PI), Verification & Validation (VV), Peer Reviews (PR), Planning (PLAN), Estimating (EST), Monitor & Control (MC), Risk & Opportunity Management (RSK), Supplier Agreement Management (SAM), Configuration Management (CM), Decision Analysis & Resolution (DAR), Causal Analysis & Resolution (CAR), Process Quality Assurance (PQA), Organizational Training (OT), Governance (GOV), Process Management (PCM), Managing Performance & Measurement (MPM), Service Delivery Management (SDM), Incident Resolution & Prevention (IRP), Continuity (CONT), Strategic Service Management (STSM).
- Source for Services list: https://www.coursesidekick.com/management/16239290 (condensed CMMI V2.0 Services practices)

**Governance vs management vs operational:** the Doing/Managing/Enabling/Improving split is the closest analogue — Governance (GOV) sits under *Improving / Sustaining Habit & Persistence*, i.e. governance is treated as the mechanism that makes practices stick, not as a separate top-level domain as in COBIT.
**Financial processes:** none as a family. Cost appears only inside **Estimating (EST)** and **Planning (PLAN)** (scope/schedule/resource estimates) and performance measurement (MPM). No budgeting, billing or chargeback practice area.
**AI/agents:** silent. No AI or agent practice area in v2.0.

## 9. NIST Cybersecurity Framework 2.0 (CSWP 29, Feb 2024)

**Grouping: a taxonomy of *outcomes*, not processes — Core = 6 Functions → 22 Categories → 106 Subcategories**, plus Profiles and Implementation Tiers 1–4 (Partial → Adaptive).
- **Govern (GV, new in 2.0, 6 categories):** Organizational Context (GV.OC), Risk Management Strategy (GV.RM), Roles/Responsibilities/Authorities (GV.RR), Policy (GV.PO), Oversight (GV.OV), Cybersecurity Supply Chain Risk Management (GV.SC)
- **Identify (ID, 3):** Asset Management (ID.AM), Risk Assessment (ID.RA), Improvement (ID.IM)
- **Protect (PR, 5):** Identity Management, Authentication & Access Control (PR.AA), Awareness & Training (PR.AT), Data Security (PR.DS), Platform Security (PR.PS), Technology Infrastructure Resilience (PR.IR)
- **Detect (DE, 2):** Continuous Monitoring (DE.CM), Adverse Event Analysis (DE.AE)
- **Respond (RS, 4):** Incident Management (RS.MA), Incident Analysis (RS.AN), Incident Response Reporting & Communication (RS.CO), Incident Mitigation (RS.MI)
- **Recover (RC, 2):** Incident Recovery Plan Execution (RC.RP), Incident Recovery Communication (RC.CO)
- Source (official): https://www.nist.gov/system/files/documents/2024/03/25/The_NIST_CSF_2-0_Core_With_Withdrawn_CSF_1-1_Elements.pdf?8a5b45c9_page=1&d0137b40_page=2 ; summary: https://brandefense.io/blog/nist-csf-2-0-six-functions-explained/ ; counts: https://hardenedreview.com/compliance/nist-csf

NIST stresses the Core "is not a checklist" and function order/size "does not imply sequence or importance". Govern sits at the centre and informs the other five.
**Governance vs management vs operational:** the Govern function *is* the governance layer (strategy, policy, oversight, supply chain); Identify/Protect are largely management/planning; Detect/Respond/Recover are operational. This mirrors COBIT's EDM-vs-rest split in outcome language.
**Financial processes:** none. Cost is not a Function/Category; GV.RM (risk strategy/tolerance) is the closest place a cost/risk trade-off would be recorded.
**AI/agents:** silent in CSF 2.0 itself. AI risk is delegated to the AI RMF (§10); note ISO 27002's attribute system tags controls by CSF concept, showing the frameworks are designed to cross-map.

## 10. NIST AI Risk Management Framework 1.0 (NIST.AI.100-1, 26 Jan 2023)

**Grouping: 4 Functions → 19 Categories → 72 Subcategories**, voluntary, sector-agnostic, organised around the AI life cycle and trustworthiness characteristics (valid & reliable, safe, secure & resilient, accountable & transparent, explainable & interpretable, privacy-enhanced, fair with harmful bias managed):
- **Govern (6 categories, 19 subcategories)** — cross-cutting: policies/processes (GOVERN-1), accountability structures (2), workforce diversity/equity/inclusion/accessibility (3), culture (4), engagement with AI actors (5), third-party risk (6).
- **Map (5, 18)** — context (MAP-1), categorisation (2), capabilities/benefits/costs vs benchmarks (3), component-level risk incl. third-party software/data (4), impacts on individuals/groups/society (5).
- **Measure (4, 22)** — methods & metrics (1), evaluation for trustworthy characteristics incl. TEVV (2), tracking risks over time (3), feedback on measurement efficacy (4).
- **Manage (4, 13)** — prioritise & respond (1), benefit–risk balance / resourcing (2), monitoring & incident response incl. decommissioning/kill-switches (3), … (4).
- Source: https://casrai.org/guides/nist-govern-map-measure-manage-framework ; counts: https://www.fortinet.com/uk/resources/cyberglossary/nist-ai-risk-management-framework ; official category wording: https://airc.nist.gov/docs/NIST_AI_RMF_to_AI_Verify_Crosswalk.pdf

**Governance vs management vs operational:** Govern is explicitly cross-cutting and organisation-wide; Map/Measure/Manage are applied per AI system/use case, iteratively through the life cycle. This is the cleanest model in scope for the "Agentic" qualifier: **Govern = the guardrails that apply to every agent; Map/Measure/Manage = per-agent-system work**.
**What it says about AI-driven / agent-driven processes:** it is the framework *about* AI-driven processes, but it speaks of "AI systems" and "AI actors", **never "agents" or "agentic"**. It requires human oversight configurations (GOVERN-3 / MAP-2 context), TEVV, monitoring, incident response and decommissioning — all directly applicable to agentic workflows — and MAP-3 explicitly requires expected **benefits and costs** to be understood against benchmarks, which is the AI RMF's only cost/finance hook.
**Financial processes:** only MAP-3 (benefits/costs). No budgeting/billing.

## 11. CSA Cloud Controls Matrix (CCM)

**Grouping: a control catalogue for cloud, 17 domains.** v4.0: 197 control objectives; **v4.1 (early 2026): 207 controls, 17 domains** (adds mainly logging/monitoring, incident, supply-chain, vulnerability controls).
- A&A Audit & Assurance · AIS Application & Interface Security · BCR Business Continuity & Operational Resilience · CCC Change Control & Configuration Management · CEK Cryptography, Encryption & Key Management · DCS Datacenter Security · DSP Data Security & Privacy Lifecycle Management · **GRC Governance, Risk Management & Compliance** · HRS Human Resources Security · IAM Identity & Access Management · IPY Interoperability & Portability · IVS Infrastructure & Virtualization Security · LOG Logging & Monitoring · SEF Security Incident Management, E-Discovery & Cloud Forensics · STA Supply Chain Management, Transparency & Accountability · TVM Threat & Vulnerability Management · UEM Universal Endpoint Management
- Source: https://www.auditxyz.com/frameworks/cloud-infrastructure/csa-ccm ; v4.1: https://znexoratech.com/posts/module-2-the-cloud-controls-matrix-explained/ ; https://www.product-security.expert/11-compliance-and-assurance/csa-cloud-controls-matrix-ccm-practical-guide.html

Each control states who is responsible — cloud provider, customer, or both (shared responsibility model) — and CCM maps to ISO 27001, NIST CSF and others. It is a **domain-by-subject control matrix**, like ISO 27001 Annex A but cloud-specific; it is not a process taxonomy and has no lifecycle or governance-vs-management axis beyond the GRC domain.
**Financial processes:** none. No cost/billing domain.
**AI/agents:** silent in CCM v4/v4.1 as summarised (AIS covers secure SDLC, which would cover agent code; LOG/SEF cover the telemetry an agentic SOC needs).

## 12. The missing taxonomy the frameworks point to: APQC PCF (for reference)

Not in the mission list, but the established *process* taxonomy the frameworks presuppose. APQC Process Classification Framework (cross-industry v7.4, Aug 2024; v8.0 Feb 2026), a taxonomy of cross-functional business processes in 5 levels (Category → Process Group → Process → Activity → Task), **13 enterprise categories: 1.0–6.0 Operating, 7.0–13.0 Management & Support**:
1.0 Develop Vision and Strategy · 2.0 Develop and Manage Products and Services · 3.0 Market and Sell Products and Services · 4.0 Manage Supply Chain for Physical Products · 5.0 Deliver Services · 6.0 Manage Customer Service · 7.0 Develop and Manage Human Capital · 8.0 Manage Information Technology (IT) · **9.0 Manage Financial Resources** · 10.0 Acquire, Construct, and Manage Assets · 11.0 Manage Enterprise Risk, Compliance, Remediation, and Resiliency · 12.0 Manage External Relationships · 13.0 Develop and Manage Business Capabilities.
- Source: https://resources.rework.com/libraries/process-management/apqc-process-classification-framework ; PDF v7.3: https://ospco.net/wp-content/uploads/2022/07/APQC_7_3_ver_1653811220.pdf

APQC is the closest thing to an established answer to Q5: families are named **verb + object** ("Manage Financial Resources", "Deliver Services"), are mutually exclusive at each level, and are split Operating vs Management & Support. A platform catalogue that mirrors APQC's 9.0 for finance, 8.0 for IT and 5.0/6.0 for service delivery would be immediately recognisable to anyone who has used a PCF.

---

## 13. Distinguishing process types; where financial/cost processes sit

| Framework | Governance | Management | Operational | Financial / cost home |
|---|---|---|---|---|
| ISO 9001 (+ all ISO MSS) | Cl. 5 Leadership; Cl. 4 Context | Cl. 6 Planning; Cl. 9–10 evaluation/improvement | Cl. 8 Operation | **Support process** (practitioner convention); no clause |
| ISO/IEC 20000 | Cl. 5 Leadership | Cl. 6 Planning | Cl. 8 (8.1–8.7) | **8.4 Supply & demand — budgeting & accounting** |
| ISO/IEC 27001 | A.5 Organisational (policy) | Cl. 6 risk treatment; Cl. 9–10 | A.8 Technological (operated controls) | None |
| ISO/IEC 42001 | Cl. 5 Leadership; A.2 AI policy; A.3 organisation | Cl. 6 planning (risk/impact); A.5–A.7 | A.6 life cycle (operation & monitoring); A.9 Use | None (A.4 resources = compute/people, not money) |
| ITIL 4 | SVS Governance component | 14 general + 17 service practices | Value chain Deliver & Support; 17 service practices | **Service financial management** (general practice): budgeting, accounting, charging |
| TOGAF ADM | Phase G Implementation Governance | Phases A–F (vision → migration planning) | Out of scope (handover to operations) | Phase F criterion only (cost in prioritisation) |
| COBIT 2019 | **EDM (5)** | **APO/BAI/DSS/MEA (35)** | DSS (esp. DSS01/02/05) | **APO06 Managed budget & costs** (governed by EDM04) |
| CMMI 2.0 | GOV under Improving / Sustaining Habit & Persistence | Managing category | Doing category | EST/PLAN estimates only |
| NIST CSF 2.0 | **Govern (GV)** | Identify / Protect | Detect / Respond / Recover | None (GV.RM risk tolerance only) |
| NIST AI RMF | **Govern** (cross-cutting) | Map / Measure / Manage (per system) | Manage (response/monitoring) | MAP-3 benefits & costs only |
| CSA CCM | GRC domain | GRC / A&A / CCC | LOG / SEF / TVM / IVS | None |
| APQC PCF | 1.0 Develop Vision & Strategy | 7.0–13.0 Management & Support | 2.0–6.0 Operating | **9.0 Manage Financial Resources** |

**Pattern:** every framework separates *direction* (governance) from *planning/management* from *execution* (operations), but each draws the line in a different place — COBIT and NIST make it a top-level domain/function; ISO makes it a clause level; ITIL makes it an SVS component; CMMI buries governance inside "Improving". Financial work is **never a top-level family of its own** in these frameworks: it is a *management* process (APO06, service financial management, 8.4, PCF 9.0) or a *support* process (ISO 9001 convention). Billing/chargeback specifically appears only in ITIL (charging), COBIT APO06 evidence (chargeback model), ISO 20000 8.4 (accounting) and FinOps (Invoicing & Chargeback capability, §14).

## 14. AI-driven, agent-driven, heavily automated processes — what each framework says

- **ISO/IEC 42001 & NIST AI RMF: the most, and the only ones that govern AI as such.** See §§4, 10. Both require: inventory of AI systems, roles/accountability, risk + impact assessment *before* deployment, TEVV / verification & validation, operation & monitoring, human oversight, incident handling, transparency to users, third-party allocation, decommissioning. Neither uses "agent/agentic". An agent is, in their language, an AI system (42001) / AI actor-system pair (AI RMF) — so an "Agentic" process family is governed by *applying* 42001 A.6/A.9 and AI RMF Govern/Map/Measure/Manage to it, not by a dedicated agent clause.
- **ITIL 4:** automation is a guiding principle ("Optimize and automate" — fix first, then automate) and is embedded in practices; no AI/agent practice. Vendor/practitioner guidance (not the framework) maps agentic AI *into* incident, problem, change enablement, service request and knowledge management, with human approval and audit trails (§5).
- **COBIT 2019:** no AI objective in the core; ISACA 2025 white paper maps the existing 40 objectives across the AI life cycle; DSS06 covers automated controls in business processes (§7).
- **ISO 9001 / 20000 / 27001, TOGAF, CMMI, NIST CSF, CSA CCM:** **silent** on AI-driven/agent-driven processes as a process type (27001's A.8.28 secure coding and A.8.16 monitoring, and CCM's AIS/LOG, are adjacent but do not name agents). Heavily automated processes are treated by all of them as ordinary processes with controls — automation changes the *control* (DSS06, A.8.9 configuration management), not the process classification.

## 15. "Agentic DevOps / FinOps / SecOps / BizOps" — attested? And what the unqualified families mean

### Attestation verdict
- **In a standard/framework: none of the four terms appears** in ISO 9001/20000/27001/42001, ITIL 4, TOGAF, COBIT 2019, CMMI, NIST CSF 2.0, NIST AI RMF or CSA CCM (searched via the sources above; the AI frameworks do not use "agent/agentic" at all).
- **In reputable industry literature: "Agentic FinOps", "Agentic DevOps" and "Agentic SecOps" are attested since 2025–2026 as vendor/practitioner terms; "Agentic BizOps" as that exact phrase is not attested** — the near-equivalents are "Agentic AI for BizOps" (a training programme) and "Agentic Business Operations" (a vendor platform category). All are *emerging, inconsistently defined* — e.g. "Agentic FinOps is showing up in announcements, product launches, and analyst reports with enough frequency that the term is losing precision" (Security Boulevard).
- **"Agentic FinOps"** — governed AI agents observe cloud/financial signals, reason over policy, execute approved FinOps actions and verify the outcome; the test is whether the agent *acts* (e.g. buys a commitment, rightsizes, suspends idle resources), not whether it chats about cost. Sources: https://securityboulevard.com/2026/07/agentic-finops-what-it-actually-means-where-it-already-exists-and-what-the-definition-usually-misses/ ; https://www.pointfive.co/blog/what-is-agentic-finops (Ask / Inform / Fix / Build delegated to agents) ; https://piercloud.com/blog/agentic-finops/ (Observe–Understand–Reason–Decide–Execute–Verify loop).
- **"Agentic DevOps"** — autonomous AI agents plan, execute and verify work across the software delivery/operations life cycle (CI/CD, incident response, root-cause, self-healing), with human approval for material changes. Sources: https://www.gsdcouncil.org/blogs/agentic-devops-autonomous-cloud-app-modernization ; https://www.neurealm.com/blogs/agentic-devops-the-next-evolution-of-platform-engineering-with-ai-agents/
- **"Agentic SecOps"** — a coordinated system of AI agents carrying work from signal → alert → triage → investigation → response → documentation under human supervision; "the market is still progressing toward this model" and capabilities today appear *within* parts of the workflow (detection, triage, investigation, response), distinct from SOAR's fixed playbooks. Sources: https://live-sangfor.pantheonsite.io/blog/cybersecurity/advancing-secops-maturity-agentic-security-operations ; https://fourcore.io/glossary/agentic-secops
- **"Agentic BizOps"** — no exact-phrase source found. Closest: "Agentic AI for BizOps" programme covering case management, renewals, pricing approvals, shared-services requests, SLA monitoring (https://www.optimistikinfo.com/why-bizops-teams-need-agentic-ai-now-a-hands-on-learning-program-built-for-real-work/) and "Agentic Business Operations" as agents doing routine business-process work end-to-end across service, sales, finance, HR and legal (https://www.roundinfinity.com/blog/what-are-agentic-operations/). Treat "Agentic BizOps" as a *proposed* label, not an attested one.

### The unqualified families (established)
| Family | Established meaning | Distinguishing asset / outcome | Source |
|---|---|---|---|
| **DevOps** | Culture + practices shortening the software delivery life cycle, combining development and IT operations (agile/lean, CI/CD, automation, shared ownership) | **Application code**, build → deploy → run | Gartner via https://ceeview.com/glossary-of-operations-teams/ ; https://www.xenonstack.com/insights/xops-components |
| **FinOps** | "An operational framework and cultural practice which maximizes the business value of technology, enables timely data-driven decision making, and creates financial accountability through collaboration between engineering, finance, and business teams." Phases Inform–Optimize–Operate; 4 domains / 22 capabilities (2026); maturity Crawl–Walk–Run; scopes by technology category (cloud, SaaS, AI, data platforms…) | **Technology spend** (variable cost), value not just saving | FinOps Foundation: https://www.finops.org/insights/2026-finops-framework/ ; shorthand "Cloud Financial Operations": https://www.cloudzero.com/blog/finops/ |
| **SecOps** | Seamless collaboration of IT security and IT operations to mitigate risk; processes/tools to monitor, detect, investigate and respond to threats | **Security events / risk**, detection → response | BMC / MiscOps via https://ceeview.com/glossary-of-operations-teams/ ; https://www.miscops.com/ |
| **BizOps** | Decision-making framework connecting business operations and technology functions; optimising/streamlining business processes (planning cadence, process design, analysis) | **Business operations / decisions** (cross-functional) | Broadcom via https://ceeview.com/glossary-of-operations-teams/ ; https://www.miscops.com/ |
| **DataOps** | Applying DevOps principles to data management: quality, speed and reliability of data analytics / pipelines | **Data pipelines** | Gartner via https://ceeview.com/glossary-of-operations-teams/ ; https://www.xenonstack.com/insights/xops-components |

**How they are distinguished:** not by technique (all use automation, CI, feedback loops) but by **what is operated on** — code (DevOps), spend (FinOps), threats (SecOps), business processes (BizOps), data pipelines (DataOps). This is the "XOps" umbrella pattern: "The 'x' … can stand for Dev / Sec / Data / ML / AI / Fin / Cloud / Platform / Biz" and each applies the same DevOps-derived operating principles to a different asset (https://www.xenonstack.com/insights/xops-components ; https://www.xopsschool.com/tutorials/https-www-xopsschool-com-tutorials-understanding-modern-operations-a-beginner-guide-to-the-xops-landscape/). XOps is explicitly "shorthand, not a standard".

## 16. Naming / qualifying process families — is there guidance for "<Qualifier> <Family>"?

**No established guidance prescribes a "<Qualifier> <Family>" pattern.** What exists is weaker, general naming/taxonomy hygiene, from three independent directions that converge:

1. **Taxonomy structure (APQC PCF):** families are **verb + object** ("Manage Financial Resources", "Deliver Services", "Develop Vision and Strategy"), mutually exclusive at each level, in a 5-level hierarchy (Category → Process Group → Process → Activity → Task), split Operating vs Management & Support (§12). The qualifier, if any, is the *verb* (Manage/Deliver/Develop), not a mode of execution.
2. **Process-catalogue naming (Microsoft Dynamics 365 Business Process Catalog):** 6 levels, each with a naming convention — end-to-end processes named *"This to That"* (trigger to outcome), business process areas and processes named with a **verb–noun pair**, consistent across siblings, system-independent. Source: https://learn.microsoft.com/en-us/dynamics365/guidance/business-processes/about-catalog-levels
3. **Taxonomy hygiene (Within.ai; MasterInSoft):** hierarchy Value Stream → Stage → Process → Activity → Task → Step; each level mutually exclusive — "a given piece of work belongs in exactly one place"; **name by the work, not the team or tool**; be consistent across siblings; **distinguish similar processes clearly** (e.g. Customer Service Requests vs Purchase Requests vs Access Requests, not "Requests 2"); group by business area. Sources: https://docs.within.ai/user-docs/discover/naming-conventions-and-taxonomy-hygiene ; https://masterinsoft.com/2026/09/19/process-naming-conventions-masterinsoft/ ; https://masterinsoft.com/2026/09/19/organising-processes-for-clear-and-scalable-navigation/

**Implication for "Agentic <Family>":** the pattern violates the "name by the work, not the tool" rule if read literally — "Agentic" names the *means* (agents), not the work. The frameworks' own qualified names do the opposite: the qualifier names the *object* ("Service financial management", "Managed budget and costs", "Security incident management") or the *phase* ("Architecture Change Management"). A defensible reading, consistent with the frameworks, is to treat "Agentic" as a **second axis (execution mode)** orthogonal to the family axis (domain), i.e. a tag/facet on a process, not part of its canonical name — exactly how COBIT treats "managed" (a mode) vs the domain noun, and how ITIL treats "Optimize and automate" (a principle applied to any practice). If the catalogue nevertheless uses "Agentic <Family>" as display names, the definitions must state the mode explicitly and keep the family noun as the primary key, so that "Agentic FinOps" and "FinOps" do not become two unrelated families.

---

## Synthesis: Is "Agentic <Family>" consistent with how these frameworks classify processes?

**Yes — as a two-axis taxonomy (Domain × Execution mode), with conditions. No — as a claim that the terms are standard.**

1. **The family axis is well-grounded.** DevOps / FinOps / SecOps / BizOps / DataOps are distinguished by asset/outcome, and every framework in §1–11 classifies work by domain/subject in the same way (ITIL practice categories, COBIT domains, CCM domains, ISO 27001 themes, APQC categories). A family should therefore be defined by **what it operates on and what outcome it produces**, and its contents should be the established processes of that domain (see table below), not a new invention.
2. **The qualifier axis is new but structurally familiar.** Frameworks already qualify processes by mode: COBIT "Managed …" (management mode), ITIL "Optimize and automate" (principle), ISO "Operation / Monitoring" (life-cycle stage), NIST AI RMF Govern (cross-cutting guardrails). "Agentic" fits as a mode qualifier *if* it is defined operationally — agents perceive, reason, plan multi-step work, act through tools within guardrails, and verify; humans own policy, strategy, approval of material/irreversible actions, and accountability — the definition on which the Agentic FinOps/SecOps/DevOps sources converge, and which maps directly onto ISO 42001 A.9 (responsible use, human oversight) and AI RMF Govern.
3. **Governance must be separate from the families.** In every framework, governance (COBIT EDM, NIST Govern, ITIL SVS Governance, ISO Cl. 5) sits *above* the operational families. Do not create an "Agentic Governance" family that duplicates it; instead, every Agentic family must inherit the same governance layer (42001 AIMS + AI RMF Govern + COBIT EDM/APO13/DSS05 as applicable). This is also why "Agentic" should be a facet, not a family: the governance is common.
4. **Financial work must not be split across families.** The frameworks all put budgeting/accounting/chargeback in *one* place (APO06 / service financial management / 20000 8.4 / PCF 9.0 / FinOps Invoicing & Chargeback). If Agentic DevOps also "optimises cost", that is FinOps work performed *inside* a delivery value stream — record it as a FinOps capability invoked by DevOps, not as a second cost family.
5. **"Agentic BizOps" needs a definition before use**, since the exact phrase is unattested; "Agentic Business Operations" (agents completing routine cross-functional business processes end-to-end) is the closest attested concept.

### Proposed contents per family (grounded, not invented — each item traces to a framework process above)

| Agentic family | Domain home (framework anchor) | Should contain (agentic execution of the established processes) | Must NOT contain / boundary |
|---|---|---|---|
| **Agentic DevOps** | ITIL technical practices (deployment; software development & management) + service management (release, change enablement) + CMMI Doing (TS/PI/VV/RDM) + TOGAF BAI-equivalent build | Agent-planned/executed CI/CD, build/test, deployment, release, change-risk assessment, incident triage & remediation proposals, root-cause analysis, self-healing within guardrails; human approval for production changes | Cost optimisation as a goal (→ FinOps); security sign-off as a goal (→ SecOps); architecture decisions (→ TOGAF Phase B–D) |
| **Agentic FinOps** | FinOps Foundation framework (Inform–Optimize–Operate; domains Understand Usage & Cost / Quantify Business Value / Optimize Usage & Cost / Manage the FinOps Practice) + COBIT APO06 + ITIL service financial management + ISO 20000 8.4 | Agent ingestion/allocation of cost & usage data, anomaly detection, forecasting/budgeting, rightsizing & idle removal, commitment (RI/Savings Plan) sizing & purchase, showback/chargeback & invoicing, policy enforcement, unit-economics reporting; human approval for commitment purchases above threshold | Software delivery itself (→ DevOps); general accounting/ERP (outside FinOps scope — FinOps is *technology* spend) |
| **Agentic SecOps** | NIST CSF Detect/Respond/Recover + ISO 27001 A.5/A.8 + COBIT DSS05/APO13 + CSA CCM LOG/SEF/TVM/IAM | Agent alert triage, enrichment, threat hunting, investigation (context retention across stages), containment proposals/execution within approval, incident documentation, vulnerability prioritisation, detection engineering | Security *governance/policy* setting (→ EDM/Govern/A.5); secure development gates (→ DevSecOps/DevOps) |
| **Agentic BizOps** *(proposed label — define first)* | APQC 1.0/5.0/6.0/13.0 (vision, deliver services, customer service, business capabilities) + COBIT APO/DSS06 + ITIL Engage/Plan | Agent execution of routine cross-functional business processes: case/request triage & routing, renewals & pricing-approval preparation, SLA monitoring, reporting follow-ups, vendor/partner coordination, status chase-downs — with human approval for customer-facing, financial or irreversible steps | Any single domain's core work (delivery, finance, security) — BizOps orchestrates *across* them; it is not a catch-all |
| **Agentic DataOps** *(if added)* | COBIT APO14 (managed data) + ISO 42001 A.7 (data for AI) + CCM DSP | Agent pipeline monitoring, data-quality checks, lineage/allocation, preparation & provenance for AI systems | Model training/deployment itself (→ MLOps) |

**Naming recommendation for the catalogue:** use the family noun as the primary key and "Agentic" as an explicit execution-mode facet (e.g. `Family: FinOps | Execution: Agentic`), with display name "Agentic FinOps" only where the mode is the point. Give every family a one-sentence definition in the form *"[Agents do X] to [domain outcome], within [guardrails], humans own [Y]"*, a named owner, and a mapping to its framework anchors (above). Do not invent a new top-level "Agentic" family that sits alongside DevOps/FinOps — that would duplicate the governance layer and break the mutual-exclusivity rule (§16).

---

## Could not verify / open questions

- **Full licensed texts not read:** ISO 9001:2026, ISO/IEC 20000-1:2018, 27001:2022, 42001:2023, ITIL 4, COBIT 2019 and TOGAF 10th ed. are paywalled/licensed; clause-level detail above is from official summaries and reputable secondary guides. A licensed copy should be checked before citing clause numbers in a formal catalogue.
- **"Agentic BizOps" exact phrase:** no attested source found (only "Agentic AI for BizOps" and "Agentic Business Operations"). Confirm whether the platform wants to coin it or use "Agentic Business Operations".
- **ITIL 5:** announced Feb 2026; its practice list may change the 34-practice grouping. Check PeopleCert's current ITIL 5 guidance before locking ITIL mappings.
- **CSA CCM v4.1 vs v4.0 counts:** 207 vs 197 controls — both figures are in circulation; v4.1 is the newer artifact.
- **No framework prescribes "<Qualifier> <Family>":** the absence is established by search, not by exhaustive reading of every framework document; a dedicated naming standard for process catalogues was not found.
- **CMMI practice-area lists differ by model view** (Development vs Services vs Supplier Management); the 25-area count is for the Development view as commonly cited — verify against the licensed CMMI V2.0 model for the view in use.

## Sources

All URLs verbatim from search results, read 2026-12-01 (index):

- ISO 9001 process approach: https://www.iso.org/files/live/sites/isoorg/files/archive/pdf/en/iso9001_2015_process_approach.pdf
- ISO 9001 clauses / 2026 edition: https://www.schellman.com/blog/iso-certifications/what-are-iso-9001-requirements ; https://www.nibusinessinfo.co.uk/content/iso-9001-quality-management-standard
- ISO 9001 three families: https://www.symalean.com/en/resources/blog/cartographie-processus-iso-9001 ; https://iso9001expert.com/blog/process-approach-iso-9001-map-measure-processes/
- ISO/IEC 20000: https://governancedocs.com/iso-20000-mandatory-documents/ ; https://blog.pacificcert.com/iso-iec-20000-1-2018-standardize-it-operations-with-a-globally-recognized-framework/ ; https://pecb.com/en/whitepaper/isoiec-200002011-service-management-system-requirements
- ISO/IEC 27001 Annex A: https://www.isto.ch/insights/iso27001-annex-a-themes ; https://secureframe.com/hub/iso-27001/controls
- ISO/IEC 42001: https://www.iso.org/standard/42001 ; https://drel.ai/blog/iso-42001-annex-a-controls ; https://casrai.org/guides/iso-42001 ; https://www.ogtechnologies.co/insights/iso-42001-annex-a-controls/
- ITIL 4: https://itsm.tools/34-itil-4-management-practices/ ; https://www.manageengine.com/ca/products/service-desk/itsm/what-is-itil-4.html ; https://alloysoftware.com/blog/itil-svs/
- TOGAF ADM: https://www.visual-paradigm.com/guide/the-complete-guide-to-the-togaf-architecture-development-method-adm/ ; https://togafarchitects.com/togaf-adm-phases-explained/
- COBIT 2019: https://www.cyberarrow.io/blog/cobit-objectives-a-guide-to-the-40-cobit-2019/ ; https://exampreprise.com/study-guides/cobit-2019/forty-objectives-core-model ; https://cybersigmacs.com/knowledge-center/cobit/
- COBIT + AI: https://www.isaca.org/resources/white-papers/2025/leveraging-cobit-for-effective-ai-system-governance ; https://www.isaca.org/resources/news-and-trends/isaca-now-blog/2025/cobit-a-practical-guide-for-ai-governance
- CMMI 2.0: https://stage.spyro-soft.com/blog/automotive/process-areas-in-cmmi-2-0-model ; https://blog.e-zest.com/cmmi-v2.0-explained ; https://www.coursesidekick.com/management/16239290
- NIST CSF 2.0: https://www.nist.gov/system/files/documents/2024/03/25/The_NIST_CSF_2-0_Core_With_Withdrawn_CSF_1-1_Elements.pdf?8a5b45c9_page=1&d0137b40_page=2 ; https://brandefense.io/blog/nist-csf-2-0-six-functions-explained/ ; https://hardenedreview.com/compliance/nist-csf
- NIST AI RMF: https://casrai.org/guides/nist-govern-map-measure-manage-framework ; https://www.fortinet.com/uk/resources/cyberglossary/nist-ai-risk-management-framework ; https://airc.nist.gov/docs/NIST_AI_RMF_to_AI_Verify_Crosswalk.pdf
- CSA CCM: https://www.auditxyz.com/frameworks/cloud-infrastructure/csa-ccm ; https://znexoratech.com/posts/module-2-the-cloud-controls-matrix-explained/ ; https://www.product-security.expert/11-compliance-and-assurance/csa-cloud-controls-matrix-ccm-practical-guide.html
- APQC PCF: https://resources.rework.com/libraries/process-management/apqc-process-classification-framework ; https://ospco.net/wp-content/uploads/2022/07/APQC_7_3_ver_1653811220.pdf
- FinOps Foundation: https://www.finops.org/insights/2026-finops-framework/ ; https://www.cloudzero.com/blog/finops/
- XOps / DevOps / SecOps / BizOps / DataOps: https://ceeview.com/glossary-of-operations-teams/ ; https://www.xenonstack.com/insights/xops-components ; https://www.miscops.com/ ; https://www.xopsschool.com/tutorials/https-www-xopsschool-com-tutorials-understanding-modern-operations-a-beginner-guide-to-the-xops-landscape/
- Agentic FinOps: https://securityboulevard.com/2026/07/agentic-finops-what-it-actually-means-where-it-already-exists-and-what-the-definition-usually-misses/ ; https://www.pointfive.co/blog/what-is-agentic-finops ; https://piercloud.com/blog/agentic-finops/
- Agentic DevOps: https://www.gsdcouncil.org/blogs/agentic-devops-autonomous-cloud-app-modernization ; https://www.neurealm.com/blogs/agentic-devops-the-next-evolution-of-platform-engineering-with-ai-agents/
- Agentic SecOps: https://live-sangfor.pantheonsite.io/blog/cybersecurity/advancing-secops-maturity-agentic-security-operations ; https://fourcore.io/glossary/agentic-secops
- Agentic BizOps / business operations: https://www.optimistikinfo.com/why-bizops-teams-need-agentic-ai-now-a-hands-on-learning-program-built-for-real-work/ ; https://www.roundinfinity.com/blog/what-are-agentic-operations/
- ITIL + AI: https://www.moveworks.com/us/en/resources/blog/itil-ai-transforming-it-service-management ; https://www.prepaway.com/certification/itil-itilfnd-v4-service-management-in-ai-driven-teams/
- Naming guidance: https://learn.microsoft.com/en-us/dynamics365/guidance/business-processes/about-catalog-levels ; https://docs.within.ai/user-docs/discover/naming-conventions-and-taxonomy-hygiene ; https://masterinsoft.com/2026/09/19/process-naming-conventions-masterinsoft/
