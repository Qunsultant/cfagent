"""Named acceptance fixtures for pr-closure mechanism (#8843).

Each case names the real predecessor/successor set whose closure
the mechanism must judge, with a changed-token negative that must
fail closed. Fixtures are synthetic exact-input bundles (no live
GitHub reads); post-merge acceptance replay on exact CI inputs is
the live proof, named owed in the PR body.

Run: python3 tests/ci/pr_closure/pr_closure_8843_acceptance_test.py
Wired into CI via config/full-verification.json ci-planted step.
"""
import os
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts", "ci"))

from pr_closure.bundle_content import BundleContext, Successor  # noqa: E402
from pr_closure.bundle_mechanical import mechanical_evidence  # noqa: E402
from pr_closure.classify_delta import classify_delta  # noqa: E402
from pr_closure.parsers import is_sensitive_path  # noqa: E402
from pr_closure.workflow_watchdog_verdict import (  # noqa: E402
    ClosureVerdict,
    build_alert_body,
)


def successor(pr, files=(), text=""):
    return Successor(
        pr=pr, merged=True, merge_commit=f"merge{pr}",
        files=list(files), renames=[], renames_unknown=False, text=text,
    )


class FakeCtx(BundleContext):
    """BundleContext with in-memory trees/texts (no git/gh)."""

    def __init__(self, successors, trees, texts, old_pr):
        super().__init__(
            repo="Qunsultant/cfagent", old_pr=old_pr,
            old_files=[], old_comments=[],
            old_base_sha="basesha", old_head_sha="headsha",
            successors=successors, main_sha="mainsha",
        )
        self.trees = trees
        self._texts = texts

    def content_text(self, path, ref, tree_name):
        if (tree_name, path) in self._texts:
            return self._texts[(tree_name, path)]
        if tree_name in self.trees and path not in self.trees[tree_name]:
            return ""
        return None

    def blob_sha(self, path, ref, tree_name):
        return self.trees.get(tree_name, {}).get(path, "")


def run_mechanical(ctx, remaining, patches):
    absorption = []
    mechanical_evidence(ctx, remaining, patches, absorption)
    return absorption


def patch_for(lines):
    body = "".join(f"+{line}\n" for line in lines)
    return f"@@ -1,1 +1,{len(lines) + 1} @@\n context line\n{body}"


class Acceptance8307JointTest(unittest.TestCase):
    """#8307 absorbed only by joint #8323+#8339+#8361+#8372 union."""

    LINES = ["alpha token", "beta token", "gamma token", "delta token"]
    PRS = [8323, 8339, 8361, 8372]

    def ctx(self, lines):
        cand = "src/new/a.ts"
        trees = {"old-head": {"src/a.ts": "oldblob"}, "old-base": {},
                 "main": {}}
        texts = {("old-base", "src/a.ts"): "context line\n"}
        for pr, line in zip(self.PRS, lines):
            trees[str(pr)] = {cand: f"b{pr}"}
            texts[(str(pr), cand)] = f"context line\n{line}\n"
        return FakeCtx(
            [successor(pr, [cand]) for pr in self.PRS], trees, texts, 8307)

    def test_joint_union_absorbs_8307(self):
        absorption = run_mechanical(
            self.ctx(self.LINES), ["src/a.ts"],
            {"src/a.ts": patch_for(self.LINES)})
        self.assertEqual(len(absorption), 1, absorption)
        self.assertEqual(absorption[0]["kind"], "moved-evolved")
        self.assertEqual(
            sorted(absorption[0]["successor_prs"]), sorted(self.PRS))

    def test_changed_token_negative_fails_closed(self):
        lines = list(self.LINES)
        lines[3] = "delta changed-token"
        absorption = run_mechanical(
            self.ctx(lines), ["src/a.ts"],
            {"src/a.ts": patch_for(self.LINES)})
        kinds = [e["kind"] for e in absorption]
        self.assertNotIn("moved-evolved", kinds, absorption)
        self.assertNotIn("archived", kinds, absorption)


class Acceptance8549StagedTest(unittest.TestCase):
    """#8549 joint #9023+#9007 staged installation; sensitive target."""

    STAGED = "tmp/ci-8548-docker-build.yml"
    TARGET = ".github/workflows/ci.yml"
    LINES = ["alpha token", "beta token"]

    def ctx(self, lines):
        decl = f"Installed: {self.STAGED} -> {self.TARGET}"
        trees = {"old-head": {self.STAGED: "oldblob"}, "old-base": {},
                 "main": {self.TARGET: "t-main"}}
        texts = {("old-base", self.STAGED): "context line\n"}
        for pr, line in zip([9023, 9007], lines):
            trees[str(pr)] = {self.TARGET: f"t{pr}"}
            texts[(str(pr), self.TARGET)] = f"context line\n{line}\n"
        return FakeCtx(
            [successor(9023, [self.TARGET], text=decl),
             successor(9007, [self.TARGET], text=decl)],
            trees, texts, 8549)

    def test_joint_staged_installation_absorbs_8549(self):
        absorption = run_mechanical(
            self.ctx(self.LINES), [self.STAGED],
            {self.STAGED: patch_for(self.LINES)})
        self.assertEqual(len(absorption), 1, absorption)
        entry = absorption[0]
        self.assertEqual(entry["kind"], "absorbed-by-installation")
        self.assertEqual(entry["moved_to"], self.TARGET)
        self.assertEqual(sorted(entry["successor_prs"]), [9007, 9023])

    def test_sensitive_target_changed_token_fails_closed(self):
        self.assertTrue(is_sensitive_path(self.TARGET))
        absorption = run_mechanical(
            self.ctx(["alpha token", "beta changed-token"]),
            [self.STAGED], {self.STAGED: patch_for(self.LINES)})
        kinds = [e["kind"] for e in absorption]
        self.assertNotIn("absorbed-by-installation", kinds, absorption)


class Acceptance8964EvolvedTest(unittest.TestCase):
    """#8964 evolved delta judged against successor #8985 tree."""

    def test_evolved_absorbed_by_8985(self):
        outcome = classify_delta(
            "src/a.ts", patch_for(["alpha token"]),
            ["context line\nalpha token\nevolved extra line\n"],
            "context line\n")
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["hunks_covered"], outcome["hunks_total"])

    def test_changed_token_negative_fails_closed(self):
        outcome = classify_delta(
            "src/a.ts", patch_for(["alpha token"]),
            ["context line\nalpha changed-token\nevolved extra line\n"],
            "context line\n")
        self.assertIsNone(outcome)


class Acceptance9086AlertHoldTest(unittest.TestCase):
    """#9086 alert/hold: exact reason named, never a bare reopen."""

    REASON = ("successor proof: src/a.ts unabsorbed by joint "
              "successors [9023, 9007] (#9086)")

    def test_alert_names_exact_reason_and_file(self):
        verdict = ClosureVerdict(
            safe=False,
            changes=[{"status": "modified", "path": "src/a.ts"}],
            reasons=[self.REASON], mode="watchdog")
        self.assertFalse(verdict.safe)
        body = build_alert_body(verdict.changes, verdict.reasons)
        self.assertIn(self.REASON, body)
        self.assertIn("src/a.ts", body)
        self.assertIn("Closure proof verdict", body)

    def test_empty_reasons_named_mechanism_defect(self):
        body = build_alert_body([], [])
        self.assertIn("no proof verdict recorded", body)


class Acceptance8948EvolvedTest(unittest.TestCase):
    """CBO #8948 evolved package.json/generator/archive-census."""

    CASES = [
        ("package.json",
         '"gen:check": "node scripts/ci/gen-check.mjs",',
         '"gen:check": "node scripts/ci/gen-check-changed.mjs",'),
        ("scripts/generate/generate-example.mjs",
         "export const generatedOutput = true;",
         "export const generatedOutput = false;"),
        ("config/archive-census-baseline.json",
         '"manualTest": 2557,',
         '"manualTestChanged": 2557,'),
    ]

    def test_evolved_cases_absorbed(self):
        for path, line, _changed in self.CASES:
            outcome = classify_delta(
                path, patch_for([line]),
                [f"context line\n{line}\nevolved extra line\n"],
                "context line\n")
            self.assertIsNotNone(outcome, path)
            self.assertEqual(
                outcome["delta_lines_covered"],
                outcome["delta_lines_total"], path)

    def test_changed_token_negatives_fail_closed(self):
        for path, line, changed in self.CASES:
            outcome = classify_delta(
                path, patch_for([line]),
                [f"context line\n{changed}\nevolved extra line\n"],
                "context line\n")
            self.assertIsNone(outcome, path)


if __name__ == "__main__":
    unittest.main()
