# Workflow output archive registry

Registry of GitHub Actions workflow outputs archived as artifacts for
Qunsultant/cfagent. This registry lives under `docs/operations/artifacts/`
(not the repository root) so operations artifact records stay with the
operations documentation.

## Registered workflow outputs

| Workflow | Workflow file | Artifact name | Archived path | Trigger / verification |
| --- | --- | --- | --- | --- |
| Governance scorecard (COBIT) | `.github/workflows/cobit-scorecard.yml` | `org-dashboard-archive` | `reports/org/` | `workflow_dispatch` on `main`; scheduled weekly (Mon 06:00 UTC) |

## Notes

- The COBIT scorecard workflow uploads `reports/org/` with
  `actions/upload-artifact@v4` as `org-dashboard-archive` on every run,
  including manual dispatch verification runs.
- No `retention-days` is set in `cobit-scorecard.yml`, so the repository
  default artifact retention applies.
- To verify the archive, dispatch the Governance scorecard workflow
  (`cobit-scorecard`) from `main`, open the completed run, and confirm the
  `org-dashboard-archive` artifact is listed and downloadable.
- Add a row to this registry whenever a workflow starts archiving output
  with `actions/upload-artifact`, recording the workflow file, artifact
  name, archived path, and how the archive is triggered and verified.
- Verification dispatch: `cobit-scorecard` on `main`.
