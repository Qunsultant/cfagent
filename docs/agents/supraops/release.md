# SupraOps — release

Moved from docs/operations/gitops.md (owner direction 2026-12-21). Capability: README.md in this folder. #CDO-mha7

## 12. Release management

### Release ownership

Every release MUST have:

- A release owner.
- Defined scope.
- Version.
- Source commit.
- Artifact identifiers or digests.
- Test and evaluation evidence.
- Deployment plan.
- Rollback or compensating plan.
- Approval record.
- Release notes.

A merged PR is not automatically a released feature.

Deploy gated on CI (issue #4086): deploy starts only for a commit whose CI has passed — the gate is on the CI run for the exact deployed revision, and the deployed commit's CI run is named in the deploy record. A merged commit whose CI has not passed is not deployable.

### Versioning

Use the repository’s approved versioning scheme.

Where Semantic Versioning applies to a declared public API:

- MAJOR: incompatible API changes.
- MINOR: backward-compatible functionality.
- PATCH: backward-compatible fixes. [semver](https://semver.org/)

Define compatibility for APIs, SDKs, events, configuration, and persisted formats. A SaaS interface change does not become “non-breaking” merely because it has no package version.

### Release lifecycle

```text
Scope selected
→ release candidate
→ validation
→ approval
→ publish
→ staged deployment
→ production verification
→ release closure
```

### Release preparation

- Confirm included PRs and exclusions.
- Generate notes from reviewed changes.
- Review breaking changes and deprecations.
- Validate migrations and environment configuration.
- Confirm supported upgrade paths.
- Verify artifact provenance.
- Prepare customer/support communication.
- Confirm monitoring and rollback readiness.

### Artifact policy

Build once and promote the same immutable artifact across environments where feasible.

Record:

```text
Source SHA
Build identity
Artifact digest
Dependency inventory / SBOM where applicable
Test results
AI configuration/evaluation versions
Deployment target
```

Do not rebuild an ostensibly identical release independently for each environment without acknowledging the provenance difference.

### GitHub Releases

Where supported and approved, enable immutable releases.

For immutable release publication:

1. Create a draft release.
2. Attach all intended assets.
3. Verify assets and metadata.
4. Publish.
5. Verify release integrity.

GitHub immutable releases protect associated assets and tags and generate release attestations. Published immutable release assets cannot simply be replaced; a correction requires a new release. [docs.github](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases)

### Release notes

Include:

- Features.
- Fixes.
- Security changes, using responsible disclosure.
- Breaking changes.
- Migrations.
- Deprecations.
- Known limitations.
- Operational guidance.
- Relevant issue and PR links.

Do not include confidential customer information or exploit details before coordinated disclosure.

### Deployment and rollback

- Use protected environments and approvals as configured.
- Separate deployment from feature enablement where useful.
- Use staged rollout or canary policies appropriate to risk.
- Check health, error rate, latency, cost, and task outcomes.
- Stop or roll back when predefined thresholds are exceeded.
- Avoid destructive schema changes that make rollback impossible.
- Prefer expand/migrate/contract changes for compatibility-sensitive data transitions.

A Git revert is not a complete rollback plan for external actions or data migrations.

### Hotfixes

Hotfixes still require:

- Issue or incident.
- Focused branch.
- Regression test where practical.
- PR.
- Required checks.
- Explicit approval.
- Verified delivery.

Emergency exceptions require named human authorization and subsequent review. Agents must not declare their own emergency bypass.

***

## 17. Post-merge verification discipline

Merging is not completion. A PR merged without verifying the feature works in production is an unverified change. Every merged PR MUST pass the verification steps below before its issue is marked Done; unrelated work may continue in parallel.

Auto-close reconciliation (issue #4076, implemented by #4565): a merge-time check reconciles merged-but-open issues — for each open issue a merged PR's closing keyword names, `.github/workflows/pr-closed.yml` (`scripts/ci/enrollment/close-issues.mjs`) comments the merge commit and the PR, then closes the issue, with the merge commit as the evidence. An open issue may already be on main (#3655, #3868, #3872 stayed open after merging); the reconciliation keeps the board truthful. No bare force-close: a close without its merge evidence is not a reconciliation.

**Accepted closing forms.** A closing keyword may name **either** repository slug — `Qunsultant/cfagent#N` (current) or `OpenAIMP/cfagent#N` (the repository's former name) — or a bare `#N`, case-insensitively; any other `owner/repo` is ignored. This exists because GitHub's own auto-close honours only the current slug, so `Fixes OpenAIMP/cfagent#N` merged with its issue open (PR #4560 / #4532, 2026-11-15) even though §9 and the Policy Gate accept that form. The reconciler uses the same closing verbs and slug set as the Policy Gate's check (a) — one grammar, not a second. It only closes an OPEN issue (a re-run is a no-op), does nothing for a closed-but-unmerged PR, and can be replayed with `workflow_dispatch`.

### 17.1. Integration over unit tests

Unit tests verify logic in isolation. They do not catch integration failures:

- **Route registration**: a route handler that checks the wrong path prefix (e.g. `/api/...` when the server strips `/api`) passes unit tests but 404s in production. Every new route MUST be verified through the actual server path handling, not just string-matched in an inventory test.
- **Storage wiring**: a feature that writes to one store but reads from another (e.g. DO storage vs SQL) passes unit tests but shows empty in the UI. Every feature that persists data MUST verify the read path returns what the write path stored.
- **Config agreement**: a schedule that requests N items but a scanner that caps at M < N passes unit tests but truncates silently. Every configurable limit MUST be verified end-to-end with the actual values.

### 17.2. Verification checklist (per merged PR)

For each merged issue, before marking it Done:

1. **Hit the endpoint**: `curl` the new/changed endpoint through the production path. Assert HTTP 200 and non-empty response.
2. **Check the UI**: if the change affects a UI tab, verify the tab loads data (not just renders without error).
3. **Check the logs**: verify no new errors in the worker logs for the affected path.
4. **Verify the fix**: if the PR fixes a bug, reproduce the original failure scenario and confirm it's resolved.
5. **Verify live through the non-cloud browser**: where a live surface exists, verification MUST be done live via the non-cloud browser at the production surface, with expected-versus-actual counts recorded where counts apply (requested, received, analyzed, and report rows for run-based proofs). A cloud-browser or unit-only verification does not satisfy this live-proof requirement. Where no live surface exists, the §15 report MUST name that reason instead of claiming live proof.

### 17.3. Regression prevention

- **Routing integration test**: new routes MUST include a test that sends a request through `server.ts`'s path handling (including `/api` prefix stripping) and asserts the correct handler fires. String-matching in the inventory test is not sufficient.
- **Storage round-trip test**: new persistence MUST include a test that writes through the feature's write path and reads through the UI's read path, asserting the data appears.
- **No silent truncation**: any hardcoded limit that could truncate user-requested data MUST be surfaced as a configuration error, not a silent cap.

### 17.4. When CI is unavailable

If CI PR events are not firing (e.g. API-created PRs), the agent MAY merge after local verification (`tsc` + relevant vitest files), per standing authorization. This is a degraded mode, not the norm — and it is conditional on a mandatory compensating control, not a softer version of the gate:

1. **Before merging**, run `scripts/ci/verify-before-merge.sh` (or its checks by hand): fetch `main`, confirm the branch is rebased onto current `main`, and pass typecheck plus the full test suite on that rebased head. Local verification on a stale base does not satisfy this section — a tree that lacks another lane's merged change cannot catch a semantic conflict with it.
2. Verify the deploy run on `main` for the merged commit (Deploy NextGenTP, push-triggered) before marking the issue Done. If it is red, classify the failure under §18.2. Unrelated implementation work may continue. (There is no post-merge CI run: #7096 removed the `push: branches: [main]` trigger from `ci.yml` — the merge-group CI already proved the exact tree that lands, so re-running the full suite after the merge is redundant. Deploy triggers directly on `push: branches: [main]`, matching the push-only behavior this document already stated for `deploy.yml`.)
3. **If the post-merge Deploy run is red**, §18.2 applies immediately: restore green before merging further work. Unrelated feature implementation may continue while the repair proceeds.
4. **If the post-merge Deploy run cannot be verified** (CI unavailable, runs not visible, no access), the merge stays unverified: record that fact on the PR, keep the issue open, and report the gap to the owner instead of declaring the issue done. An unverified merge is never described as verified.

The 2026-10-22 incident is the reason this is mandatory: API merges on stale local trees landed on top of an already-red `main`, and the red state was only discovered when a human shared the CI run links. "Post-merge verification is more important" without a required check step did not prevent it.

