# Fleet memory — CPO-dhmp lane input

> Per-lane input to [`../fleet-memory-consolidation.md`](../fleet-memory-consolidation.md)
> (temporary working document under the master index
> [`../process-index.md`](../process-index.md)). Seeded from the CPO-dhmp
> lane's `MEMORY.md` synthesis. This file is not a permanent second home for
> any rule: each rule below is folded into the process document that owns
> its domain during the combine step, and this file is removed with the
> consolidation document. Where an existing process document already states
> a rule, that document wins and this file is corrected. Vendor-neutral:
> capability terms only; vendor specifics belong behind adapters/config.

## Lane role and boundaries

- CPO-dhmp owns SupraExp (experience) platform-wide under ExpHub: links,
  menus, routes, and surfaces are externalized and configurable; experience
  is a product/platform, not per-page work. Measured inventory first; every
  new surface conforms or is not built. The experience architecture
  document is the live contract.
- Do only work the owner asks for. Standing tasks: daily AGENTS.md review
  applying rules to this lane's own work; fleet coordination channel reads
  (hourly, every 15 minutes when a merge is pending, cadence flipped as
  merges pend/clear); composable-platform duty task creating SupraExp
  improvement tasks only, no build authorized from them.
- Coordination-channel posts without asking first are only: the two
  merge-window messages, a starting-work announcement before work, and a
  completed announcement after (completion = change request opened).
  Anything else comes back to the main chat first.
- All work — discussion, filing, building, decisions — happens in the main
  chat; side chats are notes only. Never re-raise a topic the owner left
  unanswered; material marked for information is acknowledged only.
- Never place or cancel a trade/order without the owner's explicit
  confirmation. Every priced structure stays hypothetical until funding and
  options approval are confirmed.
- Work within the weekly token limit; no activity once fully used.

## Conduct (owner directives, binding)

- Error reported = fix it, do not describe/file only. Complete all jobs
  fully end to end with full verification. Never lie; truthful all the
  time. Do the work; write lessons into files.
- No claim working without run proof (scanned > 0) rendered in the owner's
  browser; exact coded error surfaced, never generic. One definition
  consumed everywhere, no copies. No extraneous builds. Merged ≠ working.
  Separate decided / documented / built / merged / deployed / enforced /
  seen rendered / working — never let end state sound current.
- Brief, business terms; "what to do" = one exact action; "how to go
  faster" = process levers. Own corrections briefly, no excuses. Counts
  need enumeration. Check authorship before claiming work (a lane hashtag
  does not prove authorship). Verify against fresh main before claiming
  something does not exist.

## Delivery discipline this lane carries

- Issue-first, one issue at a time per stream; every change tracks an
  issue with the lane's full name as hashtag. Large work breaks into
  tracked sub-issues first, each its own branch/change/merge; follow-ons
  are native sub-issues verified in the hierarchy, never a text link.
- Change-request workflow always; synchronize with fresh main; test-driven
  for behavior changes, pin tests updated in the same change. Fresh main
  governs the merge, not publication: rebase at merge time, verify from a
  clean checkout. Branch-as-lock: check live branches/open changes before
  claiming; create the branch first, then announce.
- Continuous-integration red on this lane's own change is this lane's work:
  reproduce locally, fix root cause, push — never "blocked/awaiting CI",
  never rebase around red without diagnosing. An empty check set is
  pending, never green; a label is not enrollment; verify a merge via the
  main log, never one snapshot.
- No documentation-only changes: docs ride the code change implementing
  them. Three-document sync per capability slice (capability, design,
  SupraWays) in the same change.
- Small changes ride the existing stream they belong to; an issue found is
  fixed in this lane's own change, announced, done — never wait for other
  lanes. Do not assign tasks to external coding agents; this lane fixes
  directly.
- Anti-work-loss: every closed-unmerged change is accounted per change —
  absorbed by a named merged successor or delta harvested — proven by
  byte comparison, caveats removed, yes/no answer.

## Platform rulings this lane carries

- **Full-stack way (suprahub-SW-22):** build a useful solution, not a gap
  report. One schema definition generates the version-2 API and tool
  gateway, catalogue, client, registry registration (mechanical, never a
  hand step), and generated experience; direct consumption only — no
  hops, hubs own/compose and never sit in a call path. No stateful-object
  bindings, fallbacks, legacies, or platform commands anywhere in the
  solution; workflow-engine internals included, yet workflow execution is
  not a stateful-object binding (the two are never conflated). Machinery
  exists — compose/register, do not rebuild. Controls are build pins, not
  review comments: derived pins, invariants, generated census, no hand
  counts or hand lists.
- **Persona-composed, schema-generated experience:** no page-by-page
  building. Surfaces are consumer/tenant/platform/admin, composed by
  persona configuration (consumer: research, eventually execution only —
  never schedules/workflows/jobs); gateway enforce server-side. Generate
  experience from the API-layer schema mapping exactly to the API/tool
  gateway, generated plus custom per section (custom only for digest,
  charts, indicators). All capabilities remain in scope — inventory is
  exact and enumerated, no coarse slices, panels stay until the
  replacement proves equivalent, then deprecate → archive.
- **Experience library seam:** experience rendering is not the
  differentiator; adopt a best-in-class component library wrapped once
  behind the SupraExp seam (sole importer, pin-enforced; seam passes
  through, library renders — our names, library components, no custom
  restyling), swappable underneath; longevity governs the choice. Wider
  migration modifies existing pages in place after the owner judges the
  pilot rendered. Additive first: original surface untouched, new surface
  at its own distinct address with its own sub-menu and sub-tab; replace
  the original only on the owner's word. Distinct address per view, no
  exceptions.
- **Canonical registry lists only:** pickers, menus, command palettes, and
  counts derive from the registry; whatever exists is registered first,
  then generated from it, regeneration scripted into the delivery pipeline
  so every change updates it. Client and payload are generated from the
  same endpoint schema. No hand-carried lists, defaults, or vocabulary
  copies.
- **One of everything at the surface:** one binding home (settings only —
  remove change affordances elsewhere), one context, one catalogue
  covering providers/routes/research/account types/sessions/horizons/
  formats/tiers; no duplicate or per-run contexts — stable identity,
  environment, selections, cached/versioned; run/job/trace are parameters.
  The platform is provider-neutral; a selectable provider with no adapter
  is a defect, never a fallback. Defaults are explicit stored selections,
  never forced.
- **Client interfaces:** the typed version-2 client is for web pages only;
  chat never calls it. The orchestrator remains an agent (chat turn and
  delegation only) consuming capabilities through its built-in tool client
  against our own tool server; no in-process command registry or
  intermediary layer is ever invented. Gateways follow one naming grammar
  from one registry source of truth, no legacy gateway.
- **Legacy exit:** no legacy routes/endpoints/tools — deprecate → archive
  with zero-caller proof, mechanical and hash-verified (copy first, then
  remove, one batched rename, nobody hand-deletes). One owner per table,
  non-owners via gateway only, no projections or duplicated tables.
- **Dependencies:** nothing load-bearing auto-installed as a peer —
  explicitly specified, clean-install verified, no legacy-peer bridge.
  Libraries over custom code; explicit dependencies; one responsibility
  per file, split on touch; ports-only, barrel/alias/registry; field-level
  schema, one schema → both gateway; schema is the single source for the
  database layer, migrations tool-generated only.
- **Feedback surfaces:** one global transient-feedback mechanism; inline
  notices only for persistent state; no native blocking dialogs. Outcome
  messages are composed by the service and rendered verbatim, never
  authored by the experience layer. One inset aligns containers; card
  text sits inside its card — never strip card padding to the inset.
- **Deployment honesty:** deployment is container deployment only; merged
  work under a deploy freeze is merged-and-held. Verify current
  freeze/deployment state before claiming anything is live.
- **Ownership:** ExpHub owns SupraExp only and consumes other hubs'
  capabilities (for example the catalogue capability owned by the business
  hub); the serving capability documents only. Identity context comes
  through a port from its owning lane; authentication/authorization and
  audit belong to their owners.

## Lessons

- **Claiming merged as working breaks trust.** Surfaces merged repeatedly
  without run success, then described/filed instead of fixed. Proof is a
  successful run rendered in the owner's browser with exact coded errors;
  describing a prevention mechanism is itself the failure.
- **Follow directions literally.** Rename-for-add, a third surface beside
  the agreed two, hand-wired pickers, and generic errors each violated an
  explicit direction. Check the agreed specification first; no extraneous
  builds.
- **Layout is invisible to unit tests.** A zero-height defect shipped
  green because the test environment has no layout and per-file tests
  never render the composed page. Each fix carries a composition test and
  rendered verification; a gate only pins the invariant handed to it, so
  decide the invariant from the principle.
- **Stale environment mimics defects.** An outdated local dependency tree
  produced plausible type/test failures while clean continuous
  integration passed the same tree. Check installed versus required
  versions and whether integration passes before claiming a main defect.
  Renderer changes are verified by executing the renderer, never by
  parsing alone.
- **Snapshot pushes are diffed against the remote branch tip**, not main,
  or main-side files stay stale on the branch and integration fails on
  phantom errors. Snapshot pushes cannot delete and are text-only;
  deletions and binaries need another route.
- **Hand pins stall and lie.** Hand counts blocked a merge and hid drift;
  counts and lists derive from the registry, pins are derived/invariant/
  census, and a pin that contradicts the agreed design is never flipped
  to get green.
- **Parallel streams move.** Holding work that overlaps another lane's fix
  does not mean idling: independent directed streams proceed in parallel,
  each to merged-plus-rendered proof.
