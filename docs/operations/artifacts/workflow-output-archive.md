# Workflow output archive registry

Registry of GitHub Actions workflow outputs archived as artifacts for
Qunsultant/cfagent. This registry lives under `docs/operations/artifacts/`
(not the repository root) so operations artifact records stay with the
operations documentation.

## Registered workflow outputs

| Workflow | Workflow file | Artifact name | Archived path | Trigger / verification |
| --- | --- | --- | --- | --- |
| Governance scorecard (COBIT) | `.github/workflows/cobit-scorecard.yml` | `docs/operations/artifacts/workflow-output-archive` | `reports/org/` | `workflow_dispatch` on `main`; scheduled weekly (Mon 06:00 UTC) |
| Workflow Output Archive | `.github/workflows/workflow-output-archive.yml` | dated output record (committed) | `docs/operations/artifacts/workflow-output-archive/` | `workflow_dispatch` on `main`; verify the dated record is in the folder |

## Notes

- The COBIT scorecard workflow uploads `reports/org/` with
  `actions/upload-artifact@v4` as `docs/operations/artifacts/workflow-output-archive` on every run,
  including manual dispatch verification runs.
- No `retention-days` is set in `cobit-scorecard.yml`, so the repository
  default artifact retention applies.
- To verify the archive, dispatch the Governance scorecard workflow
  (`cobit-scorecard`) from `main`, open the completed run, and confirm the
  `docs/operations/artifacts/workflow-output-archive` artifact is listed and downloadable.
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
