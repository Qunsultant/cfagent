// Replay tests for scripts/ci/reporting/ (#8758 slice 3).
// Run: node tests/ci/reporting/reporting_replay_test.mjs
import assert from "node:assert/strict";
import {
  buildReleaseNotes,
  extractSection,
  normalizeVersion,
  renderFragments,
} from "../../../scripts/ci/reporting/release-notes.mjs";
import { formatVitestSummary } from "../../../scripts/ci/reporting/vitest-summary.mjs";

assert.equal(normalizeVersion("v0.1.4"), "0.1.4");
const changelog = "# C\n\n## [Unreleased]\n\n### Fixed\n- a\n\n## [0.1.3]\n\n### Fixed\n- b\n";
assert.match(extractSection(changelog, "v0.1.3").body, /- b/);
assert.match(renderFragments([{ name: "1.md", content: "### Fixed\n- x\n" }]), /- x/);
assert.match(buildReleaseNotes({ changelog, tag: "v0.1.4" }).body, /- a/);
assert.equal(typeof formatVitestSummary, "function");
console.log("reporting replay: ok");
