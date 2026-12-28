---
title: Workflow output archive
status: active
updated: 2026-12-28
---

# Workflow output archive

This folder (`docs/operations/artifacts/workflow-output-archive/`) is the archive home for workflow outputs that are kept as operations artifacts.

## What goes here

- Workflow output records: dated Markdown summaries of workflow runs worth keeping, including the workflow name, run ID or URL, commit or ref, dispatch mode, and verification result.
- Workflow output artifacts: small, reviewable output files produced or captured from a workflow run, referenced from its output record.

Do not place secrets, credentials, tokens, raw environment dumps, or unreviewed bulk logs here. Link to the GitHub Actions run instead of copying sensitive or oversized output.

## Layout

| Path | Purpose |
| --- | --- |
| `index.md` | This folder index: what belongs here and how outputs are recorded. |
| `YYYY-MM-DD-<workflow-slug>-<run-id>.md` | One workflow output record per archived run. |

## Recording a workflow output

1. Add the output record in this folder using the naming pattern above.
2. Include the workflow name, run ID or URL, commit or ref, dispatch mode, outcome, and any verification performed.
3. Add or update the corresponding row in the [workflow output archive registry](../workflow-output-archive.md).
4. Keep the parent [artifacts index](../index.md) pointing at both the registry and this folder.

## Related

- [Workflow output archive registry](../workflow-output-archive.md)
- [Artifacts index](../index.md)

<!-- BEGIN GENERATED: document-index -->

### Documents

_No documents in this folder yet._

<!-- END GENERATED: document-index -->

