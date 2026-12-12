# One-Way Register

One canonical implementation per slot, machine-checked. Source of truth: `tests/one_way_register.json`; this table is asserted against it by `tests/one_way_census_7048.test.ts` (drift test). Census baselines in the JSON are shrink-only: a duplicate count may fall, never rise, without a recorded disposition in the same PR. Programme: One-Way Building, epic #7048; S2 issue #7610. A new "one way" registers its entry and census rule in the same PR that introduces it.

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
| OW-12 | Table sort (state + header) | SupraExp | `src/client/tableSort.ts` | live-duplicate |
| OW-13 | Table scroll frame | SupraExp | `.ui-scroll-frame` | live-duplicate |
| OW-14 | Session store | SupraSec | `D1 iaaa_sessions via d1SessionAdapter.ts` | clear |
| OW-15 | Run ledger vs outcome audit | SupraRec | `Run records = SupraRec ledger; outcomes = mas_events sink` | candidate |
| OW-16 | PDF report builders | SupraKno | `Shared pdfText.ts / pdfDrawing.ts helpers` | candidate |
| OW-17 | Single-select controls | SupraExp | `PillGroup vs SegmentedControl — ruling owed` | candidate |
| OW-18 | Markdown rendering | SupraExp | `src/client/chat/MarkdownContent.tsx` | clear |
| OW-19 | Card organisms | SupraExp | `Card; DetailCard/SummaryCard/WorkCard (distinct documented jobs)` | clear |
| OW-20 | Feature-flag evaluation | SupraSet | `Flagship` | clear |
