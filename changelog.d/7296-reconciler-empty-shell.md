### Fixed

- **migrationReconciler converges the empty-shell 0109 state (Qunsultant/cfagent#7296):** a live table in a pre-0109 shape with its `<table>_legacy` table present and zero rows is now dropped before its 0109 re-create, so the verbatim copy restores the rows from legacy and the legacy drop completes the table — unblocking the Schedules panel, every lazy 0109 ensure, the 0109 late indexes, the 0109 marker, and migrations 0110–0113. A non-empty live table still fails closed ("refusing to guess which copy is the truth"): the guard never weakens.
