# OpsHub — Operations Platform

**Status:** Hub document, 2026-12-17 (hub reallocation, owner ruling
2026-12-17). Program: Composable Platform Program #7665; SupraExe
#7673, SupraTik #7675, SupraPub #7678, SupraDoc #7679, SupraSrv #7779
(SupraDoc and SupraPub transferred from TekHub 2026-12-17; TekHub
keeps runtime stewardship, the SupraTik pattern). Platform
definition: [`suprahub.md`](../suprahub.md) §1/§3.

OpsHub is the operations platform of SupraHub: run and deliver. It
schedules (SupraTik), executes orders (SupraExe), generates reports
(SupraDoc), delivers them (SupraPub), and serves stored artifacts
(SupraSrv). OpsHub owns the operational outcomes; TekHub stewards
the runtimes those outcomes run on. Every other hub consumes OpsHub
through doors.

## 1. Capabilities owned

| Capability | Doc | Role in this hub |
|---|---|---|
| SupraExe | [`../supraexe.md`](../supraexe.md) | Broker order execution through the approvals door, inside SupraPre's limits. The execution half of run-and-deliver. |
| SupraTik | [`../supratik.md`](../supratik.md) | Scheduling only — a dispatcher/door for timed and recurring triggers; executes nothing. TekHub stewards its runtime. |
| SupraSrv | [`../suprasrv.md`](../suprasrv.md) | The one serve (pull) path for stored artifacts — signed-URL serving of generated content. |
| SupraDoc | [`../supradoc.md`](../supradoc.md) | Report generation: the one generate path for documents and artifacts. TekHub stewards its runtime. |
| SupraPub | [`../suprapub.md`](../suprapub.md) | Delivery and publishing: the one delivery seam for generated content. TekHub stewards its runtime. |

## 2. Doors (public API / MCP surface)

- **Schedule doors** — `/api/v2/tik/*`: schedule register, trigger,
  pause/resume, and schedule reads (SupraTik). Scheduling dispatches;
  SupraFlo executes.
- **Delivery doors** — `/api/v2/pub/*`: publish, deliver, and
  delivery-status reads (SupraPub), including the internal
  `/api/v2/pub/door` seam.
- **Generate doors** — report generation requests and artifact reads
  (SupraDoc); generated artifacts are delivered by SupraPub and
  served by SupraSrv, never by a second path.
- **Execution doors** — order placement through the approvals door
  (SupraExe), gated by SupraPre risk-guard refusals and SupraSec
  authorization.
- **Serve doors** — signed-URL pull serving of stored artifacts
  (SupraSrv), authorized through SupraSec/SupraWho context.
- **MCP tools** — the same doors exposed as MCP tools with the same
  schemas; no second surface.

## 3. Deployment

In-process in the SupraHub composition today (Docker
Compose/Miniflare), with TekHub runtime stewardship of the
SupraTik/SupraDoc/SupraPub runtimes. Target: OpsHub as its own hub
worker in the hub-composition model (`docs/supra/suprapod.md` §7),
running on the TekHub-stewarded shared runtime.

## 4. Ownership

Owner: COO-spr9 (operations). Daily governance: OpsHub capability
programs (#7673, #7675, #7678, #7679, #7779) report through the fleet
daily-products mechanism. Allocation is stated in
[`suprahub.md`](../suprahub.md) §1 and here; capability documents do
not restate it.

## 5. Boundaries

- Within OpsHub: SupraTik schedules, SupraFlo executes (TekHub),
  SupraDoc generates, SupraPub delivers, SupraSrv serves, SupraExe
  places orders — one operational boundary, no duplicate paths.
- GRCHub gates (SupraPre limits, SupraAud verdicts, SupraIVV proof);
  OpsHub executes only inside those limits — the separation of
  duties: GRC gates, Ops executes.
- InvHub mandates investment policy (SupraCap); SupraExe executes
  its decisions, never sets them.
- TekHub owns the shared runtime core (SupraFlo, SupraQue, SupraVia)
  and stewards the OpsHub runtimes; OpsHub owns the operational
  outcomes those runtimes produce.

## 6. Status

- **Building:** SupraSrv serve doors (first implementation slice
  under #7779); SupraPub delivery consolidation behind the one seam;
  SupraExe approvals-door hardening inside SupraPre limits.
- **Retiring:** second serve/delivery paths fold into SupraSrv/
  SupraPub doors; scheduling logic outside SupraTik folds into its
  dispatcher.

## 7. Gaps and prioritized plan

| # | Gap | Close it | Enables |
|---|-----|----------|---------|
| 1 | SupraSrv has no implementation home yet | Land the first serve slice (#7779) | One serve path, no second pull implementation |
| 2 | SupraExe approvals door not yet uniformly gated by SupraPre refusals | Wire risk-guard doors into the execution path | No order outside limits |
| 3 | Delivery status reads split across callers | Consolidate behind SupraPub doors | One delivery record |

## 8. References

- Platform definition: [`suprahub.md`](../suprahub.md) §1/§3/§6
- Base/extension partition: [`suprapod.md`](../suprapod.md) §3/§5/§7
- Fleet operating plan: `docs/agentic-org/operating-plan.md`
- Programs: SupraExe #7673, SupraTik #7675, SupraPub #7678,
  SupraDoc #7679, SupraSrv #7779 (parent #7665)
