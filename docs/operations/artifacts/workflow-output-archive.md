# Workflow output archive registry

Registry of GitHub Actions workflow outputs archived as artifacts for
Qunsultant/cfagent. This registry lives under `docs/operations/artifacts/`
(not the repository root) so operations artifact records stay with the
operations documentation.

## Registered workflow outputs

| Workflow | Workflow file | Artifact name | Archived path | Trigger / verification |
| --- | --- | --- | --- | --- |
| Governance scorecard (COBIT) | `.github/workflows/cobit-scorecard.yml` | `workflow-output-archive` | `docs/operations/artifacts/workflow-output-archive/org-dashboard-YYYY-MM-DD.html`/`.json` (committed via pull request) | daily 13:00 UTC, monthly 1st 14:00 UTC, `workflow_dispatch` on `main`; verify the dated snapshot files in the folder after the snapshot pull request merges |
| Workflow Output Archive | `.github/workflows/workflow-output-archive.yml` | dated output record (committed) | `docs/operations/artifacts/workflow-output-archive/` | `workflow_dispatch` on `main`; verify the dated record is in the folder |

## Notes

- The Governance scorecard workflow uploads the archive folder as the
  `workflow-output-archive` artifact (90-day retention) and lands the dated
  `org-dashboard-YYYY-MM-DD.html`/`.json` snapshot in
  `docs/operations/artifacts/workflow-output-archive/` through a branch
  pull request with auto-merge, because direct pushes to `main` are
  rejected by the protectmain ruleset (GH013).
- To verify the archive, dispatch the Governance scorecard workflow
  (`cobit-scorecard`) from `main`, confirm the run opens the snapshot pull
  request, and after it merges confirm the dated HTML/JSON files are present
  in `docs/operations/artifacts/workflow-output-archive/` on `main`.
- Add a row to this registry whenever a workflow starts archiving output
  with `actions/upload-artifact`, recording the workflow file, artifact
  name, archived path, and how the archive is triggered and verified.
- Verification dispatch: `cobit-scorecard` on `main`.
- The Workflow Output Archive workflow commits a dated output record
  (`YYYY-MM-DD-workflow-output-archive-<run-id>.md`) directly into
  `docs/operations/artifacts/workflow-output-archive/` on `main` on manual
  dispatch. To verify, dispatch it from `main` and confirm the dated record
  is present in that folder.
- Delivery note: the Workflow Output Archive record lands via a pull request with auto-merge (direct pushes to `main` are rejected); verify after that PR merges.

- The workflow also regenerates the docs index in its pull request.
- Docs index regeneration uses the runner preinstalled Node.
