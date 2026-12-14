### Fixed

- **Deletion watchdog no longer fires on branch pushes (Qunsultant/cfagent#6578):** the issue-body string in `.github/workflows/deletion-watchdog.yml` contained unindented lines that broke the YAML block scalar, making the whole workflow file invalid; GitHub then ignored the `push: branches: [main]` filter and ran (and failed) the workflow on every branch push. The body is now built with a single-line `printf`, the file parses as valid YAML, and the job carries a `github.ref == 'refs/heads/main'` guard as defense in depth.
