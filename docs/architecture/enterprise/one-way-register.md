# One-Way Register

One canonical implementation per slot, machine-checked, platform-wide.
Source of truth: `tests/one_way_register.json`; this doc's tables are asserted against it
by `tests/one_way_census_7048.test.ts` (drift test). Programme: One-Way Building, epic
#7048; S2 issue #7610. Measured on main `e77b3963`.

## Spine

Capabilities derive from `docs/supra/suprahub.md` §3B, classified by
`docs/supra/suprapod.md` (base/extensions). Every ownable capability has its
`src/supra/<capability>/` home with barrel + `@supra/<short>` alias; doors (v2 API, MCP,
service) are claimed per capability in the register, missing doors explicit. A new
capability, folder, route, primitive, or door file that exists unregistered fails the census.

| Capability | Classification | Owner hub | Home |
|---|---|---|---|
| SupraFlo | base | TekHub | src/supra/supraflo |
| SupraTik | base | OpsHub | src/supra/supratik |
| SupraQue | base | TekHub | src/supra/supraque |
| SupraTap | base | WisHub | src/supra/supratap |
| SupraBox | extension | InvHub | src/supra/suprabox |
| SupraSim | extension | InvHub | src/supra/suprasim |
| SupraKno | extension | WisHub | src/supra/suprakno |
| SupraAud | extension | GRCHub | src/supra/supraaud |
| SupraSyn | extension | RSIHub | src/supra/suprasyn |
| SupraIVV | extension | GRCHub | src/supra/supraivv |
| SupraSrv | unclassified | OpsHub | src/supra/suprasrv |
| SupraOps | unclassified | TekHub | src/supra/supraops |
| SupraKit | unclassified | TekHub | not-yet-homed |
| SupraRSI | extension | RSIHub | src/supra/suprarsi |
| SupraExe | extension | OpsHub | src/supra/supraexe |
| SupraCap | extension | InvHub | src/supra/supracap |
| SupraPre | extension | GRCHub | src/supra/suprapre |
| SupraRec | base | WisHub | src/supra/suprarec |
| SupraSet | base | TekHub | src/supra/supraset |
| SupraReg | base | TekHub | src/supra/suprareg |
| SupraPub | base | OpsHub | src/supra/suprapub |
| SupraDoc | base | OpsHub | src/supra/supradoc |
| SupraWho | base | SecHub | src/supra/suprawho |
| SupraPay | base | FinHub | src/supra/suprapay |
| SupraVia | base | TekHub | src/supra/supravia |
| SupraLin | extension | WisHub | src/supra/supralin |
| SupraSec | base | SecHub | src/supra/suprasec |
| SupraExp | base | ExpHub | src/supra/supraexp |
| SupraSku | base | BizHub | src/supra/suprasku |
| SupraRes | base | InvHub | src/supra/suprares |
| SupraRev | extension | FinHub | src/supra/suprarev |
| SupraSoc | extension | BizHub | src/supra/suprasoc |
| SupraSub | base | FinHub | src/supra/suprasub |
| SupraMkt | extension | BizHub | src/supra/supramkt |

Unclassified in suprapod.md (recorded, not hidden): SupraRSI.

## Canonical slots

Census baselines in the JSON are shrink-only: a duplicate count may fall, never rise,
without a recorded disposition in the same PR. Clear entries are zero-tolerance.

| ID | Slot | Capability | Canonical | Status |
|---|---|---|---|---|
| OW-01 | Tab system | SupraExp | `src/client/components/ui/Tabs.tsx (+TabPanel)` | live-duplicate |
| OW-02 | HTTP error shape | SupraLin | `src/outcomes/outcomeAspects.ts + outcomeCatalog.json (codedMessage)` | live-duplicate |
| OW-03 | Internal result-type errors | SupraLin | `BusinessError from src/outcomes/outcomeAspects.ts` | candidate |
| OW-04 | Header forwarding | SupraVia | `Clone-then-set: new Request(url, request)` | live-duplicate |
| OW-05 | Platform context resolution | SupraWho | `resolvePlatformContext (src/security/platformContext.ts)` | clear |
| OW-06 | Scheduler | SupraTik | `src/server.ts scheduled() -> handleScheduledEvent` | clear |
| OW-07 | Workflow engine | SupraFlo | `Cloudflare Workflows + cfWorkflowAdapter.ts` | clear |
| OW-08 | Queues | SupraQue | `server.ts queue() -> handleQueueBatch; cfQueueMessagingAdapter.ts` | clear |
| OW-09 | Toast (transient feedback) | SupraExp | `src/client/components/ui/Toast.tsx (ToastProvider + useToast)` | clear |
| OW-10 | Notice (persistent feedback) | SupraExp | `src/client/components/ui/Notice.tsx` | live-duplicate |
| OW-11 | Modal / dialog | SupraExp | `src/client/components/ui/Modal.tsx (ConfirmModal built on it)` | clear |
| OW-12 | Table sort (state + header) | SupraExp | `src/supra/supraexp/core/tableSort.ts` | live-duplicate |
| OW-13 | Table scroll frame | SupraExp | `.ui-scroll-frame` | live-duplicate |
| OW-14 | Session store | SupraSec | `D1 iaaa_sessions via d1SessionAdapter.ts` | clear |
| OW-15 | Run ledger vs outcome audit | SupraRec | `Run records = SupraRec ledger; outcomes = mas_events sink` | candidate |
| OW-16 | PDF report builders | SupraKno | `Shared pdfText.ts / pdfDrawing.ts helpers` | candidate |
| OW-17 | Single-select controls | SupraExp | `PillGroup vs SegmentedControl — ruling owed` | candidate |
| OW-18 | Markdown rendering | SupraExp | `src/client/chat/MarkdownContent.tsx` | clear |
| OW-19 | Card organisms | SupraExp | `Card; DetailCard/SummaryCard/WorkCard (distinct documented jobs)` | clear |
| OW-20 | Feature-flag evaluation | SupraSet | `Flagship` | clear |

## Surfaces

Routes: 48 registered from the navigation registry
(`src/supra/supraexp/config/nav-config.json`), each with surface class and surface file.
Primitives: 39 files registered from
`src/client/components/ui/` with their barrel exports. Full lists live in the JSON;
the census re-derives both denominators from the registries.
