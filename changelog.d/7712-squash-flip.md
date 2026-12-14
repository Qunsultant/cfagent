### Changed

- Merge method flipped to squash (#7712): `config/auto-merge.json` mergeMethod SQUASH + branchUpdateMode queue; gitops §11 records squash-only strategy. Queue merges PR trees as one commit — no rebase replay computation.
