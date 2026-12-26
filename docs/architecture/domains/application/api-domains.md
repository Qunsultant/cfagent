# API domains — SupraHub platform

**Status:** living document, 2026-12-04. **Owner:** CTO lane (#CTO-mbshr).
**Programme:** #6439 (all APIs on Scalar). **Source:** `API_ENDPOINT_CATALOG`
(`src/client/iaaaEndpointCatalog.ts`, 183 entries) on main `76f838c2b`,
grouped by path prefix + what the routes do. **Priority order:** set by Venus
2026-12-04 (see §2). **Conceptual-model matchup:** §3.

## 1. Domains

"Schemed" counts catalog entries whose spec path already has a real zod
schema (pilot 4 paths, stock 10 spec paths, hunt 3 routes). The CBO
commercial (~50 ops under `/api/payments/agentic/commercial`) + platform
(~15 ops) are schemed but expand from prefix entries, so they do not show in
catalog-entry counts. Stock spec paths (`/api/screener/*`, `/api/reports/*`)
are extra spec paths beyond the catalog.

| # | Domain | Entries | Schemed | To do | Routes |
|---|--------|---------|---------|-------|--------|
| 1 | Market data & screens | 16 | 3 | 13 | `/api/market-data/*`, `/api/market/*`, `/api/reports*`, `/api/opportunity-hunt/*`, `/api/retrieval/*` |
| 2 | Schedules, jobs & runs | 16 | 0 | 16 | `/api/schedule/*`, `/api/schedules*`, `/api/jobs/*`, `/api/chains/*`, `/api/traces`, `/api/retention/purge` |
| 3 | Access & identity (IAAA) | 33 | 1 | 32 | `/api/iaaa/*`, `/api/governance/*` |
| 4 | Auth & public | 12 | 0 | 12 | `/auth/*`, `/login`, `/api/public/*`, `/.well-known/*` |
| 5 | Commercial, billing & payments | 21 | 0* | 21 | `/api/payments/*`, `/api/premium/*`, `/api/revenue`, `/api/referrals*`, `/api/ads*`, `/api/external-ads*`, `/api/categories` |
| 6 | Trading & brokerage | 23 | 0 | 23 | `/api/etrade/*`, `/api/trading/*`, `/api/options/*`, `/trade/approve`, `/voice/trade` |
| 7 | MCP, agents & chat | 10 | 0 | 10 | `/mcp*`, `/api/mcp*`, `/a2a/*`, `/agents/*`, `/api/agents/*`, `/api/nlq`, `/api/chat`, `/nlq/webhook` |
| 8 | Saga (paid screener-to-trade) | 5 | 0 | 5 | `/api/saga/*`, `/api/meter/*` |
| 9 | Messaging & social | 11 | 0 | 11 | `/api/social/*`, `/slack*` |
| 10 | Privacy, user & personal | 12 | 1 | 11 | `/api/privacy/*`, `/api/user/*`, `/api/me`, `/api/features`, `/api/memory/*`, `/api/qa/*` |
| 11 | Observability & ops | 16 | 0 | 16 | `/api/telemetry/*`, `/api/audit/*`, `/api/admin/*`, `/api/products/*`, `/api/schema/*`, `/api/browser/*`, `/api/api-keys*` |
| — | Meta & docs (not a migration family) | 8 | 1 | 7 | `/health`, `/openapi.json`, `/api/docs`, `/`, `/clear`, `/checkout/sandbox`, `/api/*` (forwarder), static assets |

\* CBO subset of Commercial is schemed; the 21 are the non-CBO entries
(payments, premium, revenue, referrals, ads, categories).

Total: 183 catalog entries, 6 schemed by catalog entry (plus the CBO
expansion and the 10 stock spec paths, schemed outside the catalog count).
The served spec carries ~265 paths / ~260 operations; the catalog is the
route inventory the spec is generated from.

## 2. Priority order (Venus, 2026-12-04)

1. Market data & screens
2. Schedules, jobs & runs
3. Access & identity (IAAA)
4. Auth & public
5. Commercial, billing & payments
6. Trading & brokerage
7. MCP, agents & chat
8. Saga (paid screener-to-trade)
9. Messaging & social
10. Privacy, user & personal
11. Observability & ops — last

Precedence: the P2 contract slice first (lanes build against it), Scalar
re-homing (#6801) early with it, then the 11 family lanes in the order
above (parallel, merges sequenced by one merge coordinator), G3 pin (#7059)
last. The old router retires when the last family moves.

## 3. Matchup with the conceptual data model

Reference: `docs/architecture/domains/data/conceptual-data-model.md` (CDO lane,
#CDO-mha7, v1 2026-12-02, issue #6422, programme #6113) — 10 subject
areas, target state, business language. The model is a DATA model (what the
data is); these domains group ROUTES by what they do (current state). The
two line up where routes are data, and diverge where routes are actions.

**Clean matches** — one domain, one subject area:

- Access & identity → Identity & context (User, Tenant, Session, Identity
  Binding). Quota usage inside it belongs to Products & billing; policy and
  bootstrap proposals belong to Settings & configuration.
- Auth & public → Identity & context (Session, Identity Binding — broker
  login, IdP).
- Commercial, billing & payments → Products & billing (Product, Price,
  Subscription Plan, Billing Policy, Product Bundle, Tier, Quota).

**Split** — one domain across several subject areas:

- Market data & screens → Screening & discovery (screens, universes) +
  Providers & feeds (quotes, chains, feeds) + Reports & knowledge
  (screener reports).
- Schedules, jobs & runs → Runs & ledger (Job, Run, Stage, Shard Job) +
  Providers & feeds (the Schedule entity itself).
- Observability & ops → Events & audit + Resources & telemetry + Settings
  & configuration.
- Saga → Runs & ledger (a saga is a run) + Resources & telemetry (billable
  meter events).
- Privacy, user & personal → Identity & context (User) + Reports &
  knowledge (Memory).

**Gaps — API domains with no subject area:**

- Trading & brokerage (23 routes): the model has no Order, Position, or
  Trade entity anywhere. It covers the data *around* trading (assets,
  quotes, chains, the broker as a provider) but not the trade itself.
  Closest touches: Identity Binding (broker login), Data Provider (broker),
  Option Chain. Also missing: Broker Account — the account orders and
  positions hang off. (Full gap list, with anchor relationships, prepared
  for CDO at `~/workspace/proactivity/cdo-conceptual-model-gaps.md`.)
- MCP, agents & chat (10 routes): no MCP/agent/chat entities. Missing:
  Agent, MCP Tool. Closest: Configuration (step registry) for the agents
  registry.
- Messaging & social (11 routes): no Message/Post/Social entities.
  Missing: Message, Social Account.
- Inside otherwise-mapped domains: ads and referrals (Commercial — missing
  Ad, Referral), privacy export/erasure (Privacy & user — missing Privacy
  Request).

**Gaps — model areas with no API domain:**

- Research: no research routes exist in the catalogue, so there is nothing
  to map it to.
- Events & audit is covered only through Observability & ops.

**Shared anchor:** the capabilities, not the subject areas. §4 of the
conceptual model maps every entity to a SupraStack capability, and the API
domains hang off the same ones — so the mismatch is at the area level, not
the capability level.

**Open question (CDO call, not decided here):** is trade execution
deliberately out of the data model, or is it a hole the model needs Order,
Position, and Trade entities for? The Trading lane will hit this when its
turn comes.

## 4. Programme links

- #6439 — the programme (all APIs on Scalar; approved shape).
- #7059 — G3, the API↔MCP sync pin (last).
- #6801 — Scalar re-homing of `/api/docs` (early).
- #1024 — router migration, CEO lane (Phases 2/3 are the vehicle).
- #6422 / #6113 — the conceptual data model programme (CDO lane).
- #7048 — one-way register (machine-readable home for ways; unbuilt).
- Brief (approved shape):
  `~/workspace/proactivity/6439-rescope-all-apis-scalar-brief.md`.
