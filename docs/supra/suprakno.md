# SupraKno — the institutional memory capability

**Status:** Capability document, 2026-12-01. Issue: #7033.
**Capability map:** [`supralab.md`](supralab.md).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraKno owns institutional memory: reports, search, and stored knowledge.
It is the searchable record — what the platform knows, retrievable by content
and by selection, with provenance references that say where a record came
from. Memory serves the human and the agent the same record.

SupraKno does not judge performance. It remembers; SupraAud judges.

## 1. Memory contract

1. **One searchable record.** A report, a document, and a knowledge entry are
   one searchable record each. A second copy that can drift is not memory;
   it is duplication.
2. **Provenance is part of the record.** A stored record carries references
   to where it came from. A record without provenance is not searchable
   evidence; it is hearsay.
3. **Projections are rebuildable.** AI Search and Vectorize views are
   rebuildable projections over the stored content, never the home of the
   knowledge.
4. **Honest status.** Reports and search are live; the unified knowledge
   graph is incomplete. A graph that does not exist is not claimed.

## 2. Memory on main

Reports and search are live: Workers retrieval/document services, D1
metadata and access policy, R2 content, the AI Search namespace `AI_SEARCH`
and Vectorize as rebuildable projections, and the `AiSearchAgent` DO. The
unified knowledge graph is incomplete.

## 3. Boundaries

- **SupraKno vs SupraAud:** SupraKno remembers. SupraAud judges
  performance. A stored verdict is memory; the verdict itself is SupraAud's.
- **SupraKno vs SupraLin:** SupraLin owns lineage — the trace from decision
  to record. SupraKno owns the searchable record. Provenance references are
  SupraKno's; the trace that validates them is SupraLin's.
- **SupraKno vs SupraTap:** SupraTap holds the stored copies of provider
  data. SupraKno holds the searchable institutional record. Data is not
  memory until it is recorded with provenance.
- **SupraKno vs SupraRev:** Revenue content is SupraRev's definition; a
  revenue report is filed in SupraKno's memory. SupraKno does not decide
  what counts as revenue.

## 4. Landed vs open

**Landed on main:**

- Reports + search live (retrieval services, AI Search, `AiSearchAgent`).

**Open:**

- Unified knowledge graph incomplete (supralab.md §4). The gap is a stated
  boundary, not a tracked issue in this record.

## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product | Complete features | Evidence |
|---|---|---|
| Reports + search | Retrieval/document services; searchable record; provenance references | Workers retrieval; D1 metadata/access policy; R2 content |
| AI Search | AI Search namespace and Vectorize as rebuildable projections | `AI_SEARCH`, `AiSearchAgent`, supralab.md §3 |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

## Direct doors (#7793)

The KNOWLEDGE/WEB operations register directly from this capability
home (`@supra/kno`, `src/supra/suprakno/doors/operations.ts`), off
`PlatformCommandRegistry`: `knowledge_search`,
`query_platform_knowledge`, `execute_nlq`, `web_search`, `web_fetch`,
`ai_search_financial_docs`, `ai_search_agent_search` — one registry
generating `api_kno_*` REST (`/api/v2/kno/...`) and `mcp_kno_*` MCP
tools with identical remainders over the same core. Coded refusals
(provider-not-configured, `web_fetch_*`, degraded AI search) are
preserved in-band, never fabricated. Named gap: the NLQ engine
(`src/agents/nlq`) has not moved into this home yet; `execute_nlq`
reaches it through an injected executor port and refuses coded
(`nlq_execution_unavailable`) when no host orm/facade is bound.
