"""Planted discovery tests for #8843 (J1/J2/C1/G4/G5/R2).

One shared successor-set resolution (close/watchdog/preview/sweep),
joint-only trigger discovery, declaration author filtering,
watchdog allowance leg, bundle evidence-leg isolation with named
bundle_errors, and proof-marker parsing (successors=csv head=sha,
backward compatible with successor=/joint=).

Run: python3 tests/ci/pr_closure/pr_closure_8843_discovery_test.py
"""
import json
import os
import sys
import unittest
from unittest import mock

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts", "ci"))

from pr_closure import bundle as bundle_module  # noqa: E402
from pr_closure import diff as diff_module  # noqa: E402
from pr_closure import workflow_close as close_module  # noqa: E402
from pr_closure import workflow_common as common  # noqa: E402
from pr_closure import workflow_preview as preview_module  # noqa: E402
from pr_closure import workflow_sweep as sweep_module  # noqa: E402
from pr_closure import workflow_watchdog as watchdog  # noqa: E402
from pr_closure.bundle_content import BundleContext, Successor  # noqa: E402
from pr_closure.bundle_mechanical import mechanical_evidence  # noqa: E402
from pr_closure.proof_markdown import proof_markdown  # noqa: E402


def pr(body="", author="alice", merged=False, state="open", title="T"):
    return {
        "title": title,
        "body": body,
        "merged": merged,
        "state": state,
        "user": {"login": author},
        "labels": [],
        "head": {"ref": "feature", "sha": "headsha",
                 "repo": {"fork": False}},
        "base": {"sha": "basesha"},
    }


def comment(body, author="alice", association="MEMBER"):
    return {"author": author, "author_association": association,
            "body": body}


class FakeGitHub:
    """Patch workflow_common pr_json/pr_comments from dict fixtures."""

    def __init__(self, prs, comments=None):
        self.prs = prs
        self.comments = comments or {}

    def __enter__(self):
        self._patches = [
            mock.patch.object(
                common, "pr_json",
                side_effect=lambda repo, n: dict(self.prs.get(n) or {})),
            mock.patch.object(
                common, "pr_comments",
                side_effect=lambda repo, n: list(self.comments.get(n) or [])),
        ]
        for patch in self._patches:
            patch.start()
        return self

    def __exit__(self, *exc):
        for patch in self._patches:
            patch.stop()
        return False


class ResolveSuccessorSetTest(unittest.TestCase):
    def test_fixed_point_transitive_joint_and_trigger(self):
        prs = {
            100: pr("Successor: #201", author="alice"),
            201: pr("Supersedes #100\nJoint-Successors: #201 #202",
                    author="bob", merged=True),
            202: pr("no declaration", author="carol", merged=True),
            203: pr("Supersedes #100 jointly with #201",
                    author="dan", merged=True),
            204: pr("Supersedes #100", author="erin", merged=True),
            205: pr("Supersedes #100\nJoint-Successors: #205 #206",
                    author="fred", merged=True),
            206: pr("Supersedes #100", author="gina", merged=True),
        }
        comments = {
            100: [
                comment("Joint-Successors: #201 #202 #100",
                        author="alice", association="NONE"),
                comment("Joint-Successors: #999", author="mallory",
                        association="NONE"),
                comment("Successor: #204", author="github-actions[bot]",
                        association="NONE"),
            ],
            202: [comment("Joint-Successors: #202 #203",
                          author="bob", association="MEMBER")],
            203: [comment("Joint-Successors: #999", author="mallory",
                          association="CONTRIBUTOR")],
        }
        with FakeGitHub(prs, comments):
            resolved = common.resolve_successor_set("o/r", 100)
            self.assertEqual(set(resolved), {201, 202, 203, 204})
            self.assertNotIn(100, resolved)
            self.assertNotIn(999, resolved)
            with_trigger = common.resolve_successor_set(
                "o/r", 100, trigger_pr=205)
            self.assertEqual(
                set(with_trigger), {201, 202, 203, 204, 205, 206})

    def test_author_filtering_bot_candidate_only_outsider_ignored(self):
        prs = {
            100: pr("", author="alice"),
            301: pr("Supersedes #100", author="bob", merged=True),
            302: pr("Supersedes #100", author="carol", merged=True),
            303: pr("Supersedes #100", author="dan", merged=True),
            304: pr("Supersedes #100", author="erin", merged=True),
            305: pr("Supersedes #100", author="fred", merged=True),
        }
        comments = {100: [
            # Outsider: neither authoritative nor a candidate seed.
            comment("Successor: #301\nJoint-Successors: #301 #302",
                    author="mallory", association="NONE"),
            # Bot/alert: candidate seed only; its joint list does
            # not define the set (304 must not be pulled in).
            comment("Successor: #303\nJoint-Successors: #303 #304",
                    author="github-actions[bot]", association="NONE"),
            # Trusted association counts.
            comment("Successor: #305", author="reviewer",
                    association="COLLABORATOR"),
        ]}
        with FakeGitHub(prs, comments):
            self.assertEqual(
                set(common.resolve_successor_set("o/r", 100)), {303, 305})

    def test_candidate_comment_filtering(self):
        prs = {
            100: pr("Successor: #401", author="alice"),
            401: pr("Supersedes #100", author="bob", merged=True),
            402: pr("Supersedes #100", author="x", merged=True),
            403: pr("Supersedes #100", author="y", merged=True),
            404: pr("Supersedes #100", author="z", merged=True),
            405: pr("Supersedes #100", author="w", merged=True),
            406: pr("Supersedes #100", author="v", merged=True),
        }
        comments = {401: [
            comment("Joint-Successors: #401 #402", author="mallory",
                    association="NONE"),
            # Successor's own comment counts.
            comment("Joint-Successors: #401 #403", author="bob",
                    association="NONE"),
            comment("Joint-Successors: #401 #404", author="reviewer",
                    association="OWNER"),
            comment("Successor: #405\nJoint-Successors: #405 #406",
                    author="dependabot[bot]", association="NONE"),
        ]}
        with FakeGitHub(prs, comments):
            self.assertEqual(
                set(common.resolve_successor_set("o/r", 100)),
                {401, 403, 404, 405})

    def test_marker_seeds_full_successor_set(self):
        prs = {
            100: pr("", author="alice"),
            201: pr("Supersedes #100", author="bob", merged=True),
            202: pr("Supersedes #100", author="carol", merged=True),
        }
        comments = {100: [comment(
            "<!-- superseded-proof: old=100 successors=201,202 "
            "verdict=PASS head=abc123 -->",
            author="github-actions[bot]", association="NONE")]}
        with FakeGitHub(prs, comments):
            self.assertEqual(
                set(common.resolve_successor_set("o/r", 100)), {201, 202})


class ProofMarkerParseTest(unittest.TestCase):
    def test_new_and_legacy_formats(self):
        markers = common.parse_proof_markers(
            "<!-- superseded-proof: old=100 successors=201,202 "
            "verdict=PASS head=abc123 -->\n"
            "<!-- closure-proof-bound: old=100 successor=201 "
            "verdict=PASS head=def456 main=999aaa -->\n"
            "<!-- superseded-proof: old=100 successor=201 "
            "verdict=PASS joint=201,203 -->\n"
            "<!-- superseded-proof: old=777 successors=888 "
            "verdict=PASS head=abc123 -->\n",
            old_pr=100,
        )
        self.assertEqual(
            [m["successors"] for m in markers],
            [[201, 202], [201], [201, 203]])
        self.assertEqual(
            [m["head"] for m in markers], ["abc123", "def456", ""])


class CloseDiscoveryTest(unittest.TestCase):
    def run_close(self, prs, comments, verdicts):
        """verdicts: dict tuple(successors) -> safe bool."""
        bundles = []
        gh_calls = []

        def fake_bundle(repo, old, successors):
            bundles.append((old, list(successors)))
            return {"old_pr": old, "successors": list(successors)}

        def fake_verify(bundle):
            safe = verdicts.get(tuple(bundle["successors"]), False)
            return {"safe_to_close": safe, "bundle_hash": "h",
                    "reasons": [] if safe else ["proof failed"]}

        with FakeGitHub(prs, comments), \
                mock.patch.object(close_module, "pr_json",
                                  side_effect=lambda r, n: dict(
                                      prs.get(n) or {})), \
                mock.patch.object(close_module, "build_bundle",
                                  side_effect=fake_bundle), \
                mock.patch.object(close_module, "verify_successor_proof",
                                  side_effect=fake_verify), \
                mock.patch.object(close_module, "proof_markdown",
                                  return_value="proof"), \
                mock.patch.object(close_module, "write_temp",
                                  side_effect=lambda p, c: p), \
                mock.patch.object(close_module, "comment_pr",
                                  return_value=(0, "", "")), \
                mock.patch.object(close_module, "ensure_superseded_label"), \
                mock.patch.object(close_module, "delete_stale_branch"), \
                mock.patch.object(
                    close_module, "run_gh",
                    side_effect=lambda args: gh_calls.append(args)
                    or (prs.__getitem__(int(args[2])).__setitem__(
                        "state", "closed")
                        if args[:2] == ["pr", "close"] else None)
                    or (0, "", "")):
            result = close_module.run_close_superseded(
                close_module.CloseArgs(repo="o/r", successor_pr=501))
        return result, bundles, gh_calls

    def test_joint_only_merged_trigger_discovers_old_via_member(self):
        prs = {
            100: pr("", author="alice"),
            501: pr("Joint-Successors: #501 #502", author="bob",
                    merged=True, state="closed"),
            502: pr("Supersedes #100\nJoint-Successors: #501 #502",
                    author="carol", merged=True, state="closed"),
        }
        result, bundles, gh_calls = self.run_close(
            prs, {}, {(501, 502): True, (502, 501): True})
        self.assertEqual(result, 0)
        self.assertEqual(len(bundles), 1)
        self.assertEqual(bundles[0][0], 100)
        self.assertEqual(set(bundles[0][1]), {501, 502})
        self.assertTrue(any(
            call[:3] == ["pr", "close", "100"] for call in gh_calls),
            gh_calls)

    def test_union_first_singleton_trigger_fallback(self):
        prs = {
            100: pr("Successor: #501\nJoint-Successors: #501 #502",
                    author="alice"),
            501: pr("Supersedes #100", author="bob", merged=True,
                    state="closed"),
            502: pr("unmerged extra", author="carol"),
        }
        result, bundles, gh_calls = self.run_close(
            prs, {}, {(501,): True})
        self.assertEqual(result, 0)
        self.assertEqual(set(bundles[0][1]), {501, 502})
        self.assertEqual(bundles[1][1], [501])
        self.assertTrue(any(
            call[:3] == ["pr", "close", "100"] for call in gh_calls),
            gh_calls)

    def test_strip_label_joint_only_successor(self):
        raw = pr("Joint-Successors: #501 #502", author="bob")
        raw["labels"] = [{"name": "superseded"}]
        with mock.patch.object(close_module, "pr_json", return_value=raw), \
                mock.patch.object(close_module, "run_gh",
                                  return_value=(0, "", "")) as run_gh:
            self.assertTrue(close_module.strip_superseded_from_successor(
                "o/r", 501, raw["body"]))
            self.assertIn("--remove-label", run_gh.call_args[0][0])


class WatchdogDiscoveryTest(unittest.TestCase):
    def args(self):
        return watchdog.WatchdogArgs(
            repo="o/r", pr_number=100, head_sha="newhead",
            head_ref="feature", is_fork="false", pr_title="T",
            pr_url="https://example.invalid/100")

    def test_allowance_only_leg(self):
        self.assertTrue(watchdog.allowance_only_changes([
            {"status": "M", "path": "docs/guide.md"},
            {"status": "A", "path": "changelog.d/100-x.md"},
            {"status": "M", "path": "src/generated/foo.ts"},
            {"status": "M", "path": "README.md"},
        ]))
        self.assertFalse(watchdog.allowance_only_changes([
            {"status": "M", "path": "docs/guide.md"},
            {"status": "M", "path": "src/a.ts"},
        ]))
        self.assertFalse(watchdog.allowance_only_changes([]))

    def test_evaluate_allowance_leg_skips_successor_proof(self):
        changes = [{"status": "M", "path": "docs/guide.md"}]
        with mock.patch("subprocess.run",
                        return_value=mock.Mock(returncode=0)), \
                mock.patch.object(
                    watchdog, "check_unmerged_diff",
                    return_value=(False, changes, "docs only")), \
                mock.patch.object(
                    watchdog, "_successor_proof",
                    side_effect=AssertionError("must not run")):
            verdict = watchdog.evaluate_closure(self.args(), mode="watchdog")
        self.assertTrue(verdict.safe)

    def marker_fixture(self):
        prs = {
            100: pr("", author="alice"),
            201: pr("Supersedes #100", author="bob", merged=True),
            202: pr("Supersedes #100", author="carol", merged=True),
        }
        comments = {100: [comment(
            "<!-- superseded-proof: old=100 successors=201,202 "
            "verdict=PASS head=oldhead -->",
            author="github-actions[bot]", association="NONE")]}
        return prs, comments

    def test_union_first_singleton_fallback(self):
        prs, comments = self.marker_fixture()
        attempts = []

        def fake_bundle(repo, old, successors):
            attempts.append(list(successors))
            return {"successors": list(successors)}

        def fake_verify(bundle):
            safe = bundle["successors"] == [202]
            return {"safe_to_close": safe,
                    "reasons": [] if safe else ["nope"]}

        with FakeGitHub(prs, comments), \
                mock.patch.object(watchdog, "build_bundle",
                                  side_effect=fake_bundle), \
                mock.patch.object(watchdog, "verify_successor_proof",
                                  side_effect=fake_verify), \
                mock.patch.object(watchdog, "proof_markdown",
                                  return_value="proof"), \
                mock.patch.object(watchdog, "write_temp",
                                  side_effect=lambda p, c: p), \
                mock.patch.object(watchdog, "comment_pr",
                                  return_value=(0, "", "")), \
                mock.patch.object(watchdog, "delete_stale_branch"):
            ok, reasons = watchdog._successor_proof(self.args())
        self.assertTrue(ok, reasons)
        self.assertEqual(set(attempts[0]), {201, 202})
        self.assertEqual(attempts[1:], [[201], [202]])

    def test_stale_marker_head_named_in_reasons(self):
        prs, comments = self.marker_fixture()
        with FakeGitHub(prs, comments), \
                mock.patch.object(
                    watchdog, "build_bundle",
                    side_effect=lambda r, o, s: {"successors": list(s)}), \
                mock.patch.object(
                    watchdog, "verify_successor_proof",
                    return_value={"safe_to_close": False,
                                  "reasons": ["nope"]}), \
                mock.patch.object(watchdog, "write_temp",
                                  side_effect=lambda p, c: p):
            ok, reasons = watchdog._successor_proof(self.args())
        self.assertFalse(ok)
        self.assertTrue(any(
            "stale" in r and "201" in r and "202" in r
            and "oldhead" in r and "newhead" in r for r in reasons),
            reasons)

    def test_disposition_bundle_carries_merged_successors_and_head(self):
        prs, comments = self.marker_fixture()
        seen = {}

        def fake_disposition(bundle):
            seen.update(bundle)
            return {"safe_to_close": True, "message": "ok"}

        with FakeGitHub(prs, comments), \
                mock.patch.object(watchdog, "pr_json",
                                  side_effect=lambda r, n: dict(
                                      prs.get(n) or {})), \
                mock.patch.object(watchdog, "pr_comments",
                                  side_effect=lambda r, n: list(
                                      comments.get(n) or [])), \
                mock.patch.object(watchdog, "verify_closure_disposition",
                                  side_effect=fake_disposition), \
                mock.patch.object(watchdog, "write_temp",
                                  side_effect=lambda p, c: p), \
                mock.patch.object(watchdog, "delete_stale_branch"):
            resolution = common.resolve_successor_resolution("o/r", 100)
            resolution.proof_result = {
                "safe_to_close": True, "successor_prs": [201, 202],
                "bundle_hash": "hashv2abc",
            }
            ok, _ = watchdog._disposition(self.args(), resolution)
        self.assertTrue(ok)
        self.assertEqual(seen["old_head_sha"], "newhead")
        self.assertEqual(set(seen["merged_successors"]), {201, 202})
        self.assertEqual(seen["successor_proof"]["verdict"], "PASS")
        self.assertEqual(
            seen["successor_proof"]["bundle_hash"], "hashv2abc")
        self.assertEqual(seen["bundle_hash"], "hashv2abc")
        self.assertEqual(
            set(seen["proof_pass_successors"]), {201, 202})


class PreviewSweepDiscoveryTest(unittest.TestCase):
    def test_preview_resolves_transitive_joint_set(self):
        prs = {
            100: pr("Successor: #601", author="alice"),
            601: pr("Supersedes #100\nJoint-Successors: #601 #602",
                    author="bob", merged=True),
            602: pr("Supersedes #100", author="carol", merged=True),
        }
        bundles = []
        with FakeGitHub(prs, {}), \
                mock.patch.object(
                    preview_module, "build_bundle",
                    side_effect=lambda r, o, s: bundles.append(list(s))
                    or {"successors": list(s)}), \
                mock.patch.object(
                    preview_module, "verify_successor_proof",
                    return_value={"safe_to_close": True}), \
                mock.patch.object(preview_module, "proof_markdown",
                                  return_value="proof"), \
                mock.patch.object(preview_module, "write_temp",
                                  side_effect=lambda p, c: p), \
                mock.patch.object(preview_module, "comment_pr",
                                  return_value=(0, "", "")):
            result = preview_module.run_preview(
                preview_module.PreviewArgs(repo="o/r", old_pr=100))
        self.assertEqual(result, 0)
        self.assertEqual(set(bundles[0]), {601, 602})

    def test_sweep_mislabelled_joint_only_successor_dry_run(self):
        payload = json.dumps([{
            "number": 501,
            "body": "Joint-Successors: #501 #502",
            "pull_request": {},
        }])
        with mock.patch.object(sweep_module, "gh_api",
                               return_value=(0, payload, "")):
            found = sweep_module._mislabelled_successors(
                sweep_module.SweepArgs(repo="o/r", dry_run=True))
        self.assertEqual(found, [501])


class BundleIsolationTest(unittest.TestCase):
    def test_evolved_failure_does_not_kill_mechanical(self):
        def boom_evolved(ctx, remaining):
            raise RuntimeError("evolved exploded")

        def mechanical(ctx, remaining, patches, absorption):
            absorption.append({"path": "src/a.ts", "kind": "moved"})
            return [{"path": "src/b.ts"}]

        with mock.patch.object(bundle_module, "evolved_evidence",
                               side_effect=boom_evolved), \
                mock.patch.object(bundle_module, "mechanical_evidence",
                                  side_effect=mechanical):
            evolved, old_delta, generated, errors = \
                bundle_module._evidence_legs(object(), ["src/a.ts"])
        self.assertEqual([e["kind"] for e in evolved], ["moved"])
        self.assertEqual(old_delta, [])
        self.assertEqual(generated, [{"path": "src/b.ts"}])
        self.assertTrue(any(
            "evolved" in e and "evolved exploded" in e for e in errors),
            errors)

    def test_mechanical_failure_keeps_evolved_discards_partial(self):
        def evolved(ctx, remaining):
            return ([{"path": "src/a.ts", "kind": "successor-evolved"}],
                    [{"path": "src/a.ts"}], {"src/a.ts": "patch"})

        def boom_mechanical(ctx, remaining, patches, absorption):
            absorption.append({"path": "src/partial.ts", "kind": "moved"})
            raise ValueError("mechanical exploded")

        with mock.patch.object(bundle_module, "evolved_evidence",
                               side_effect=evolved), \
                mock.patch.object(bundle_module, "mechanical_evidence",
                                  side_effect=boom_mechanical):
            kept, old_delta, generated, errors = \
                bundle_module._evidence_legs(object(), ["src/a.ts"])
        self.assertEqual(
            [e["path"] for e in kept], ["src/a.ts"])
        self.assertEqual(old_delta, [{"path": "src/a.ts"}])
        self.assertEqual(generated, [])
        self.assertTrue(any(
            "mechanical" in e and "mechanical exploded" in e
            for e in errors), errors)

    def test_bundle_filters_comments_and_enriches_successor_text(self):
        old_raw = pr("Refs #8843", author="alice")
        succ_raw = pr("Fixes #8843\nSupersedes #100", author="bob",
                      merged=True)
        succ_raw["merge_commit_sha"] = "mergesha"
        raws = {100: old_raw, 201: succ_raw}
        old_comments = [
            comment("Successor: #999", author="mallory",
                    association="NONE"),
            comment("Successor: #201", author="github-actions[bot]",
                    association="NONE"),
            comment("Successor: #201", author="reviewer",
                    association="MEMBER"),
            comment("note", author="alice", association="NONE"),
        ]
        succ_comments = [
            comment("Joint-Successors: #201 #999", author="mallory",
                    association="NONE"),
            comment("Joint-Successors: #201", author="bob",
                    association="NONE"),
        ]

        def fake_gh_api(endpoint, jq=None, paginate=False):
            if "/compare/" in endpoint:
                return 0, "base123\n", ""
            if endpoint.endswith("/issues/100/comments?per_page=100"):
                return 0, "\n".join(json.dumps(c) for c in old_comments), ""
            if endpoint.endswith("/issues/201/comments?per_page=100"):
                return 0, "\n".join(json.dumps(c) for c in succ_comments), ""
            if "/pulls/201/files" in endpoint:
                return 0, "", ""
            if "/pulls/100/files" in endpoint:
                return 0, "", ""
            return 1, "", "not found"

        def fake_fetch_tree(self, ref, name):
            self.trees[name] = {"src/a.ts": "blob1"}

        with mock.patch.object(
                    bundle_module, "gh_api_json",
                    side_effect=lambda endpoint, timeout=None: dict(
                        raws[int(endpoint.rsplit("/", 1)[1])])), \
                mock.patch.object(bundle_module, "gh_api",
                                  side_effect=fake_gh_api), \
                mock.patch.object(bundle_module, "_pr_files",
                                  return_value=["src/a.ts"]), \
                mock.patch.object(bundle_module.BundleContext, "fetch_tree",
                                  fake_fetch_tree):
            bundle = bundle_module.build_bundle("o/r", 100, [201])
        self.assertEqual(
            [c["author"] for c in bundle["old_comments"]],
            ["reviewer", "alice"])
        self.assertIn("Joint-Successors: #201",
                      bundle["successors"][0]["text"])
        self.assertNotIn("#999", bundle["successors"][0]["text"])
        self.assertEqual(bundle["bundle_errors"], [])
        self.assertEqual(bundle["old_author"], "alice")
        self.assertEqual(bundle["successors"][0]["author"], "bob")
        self.assertEqual(bundle["successor_author"], "bob")
        # Author data engages proof-side declaration filtering.
        self.assertTrue(all(
            c.get("author") and "author_association" in c
            for c in bundle["old_comments"]))


class DiffRenameTest(unittest.TestCase):
    def test_rename_name_status_uses_new_path(self):
        def fake_git(args):
            if args[0] == "rev-parse":
                return 0, "sha-" + args[2], ""
            if args[0] == "merge-base":
                return 0, "mergesha", ""
            if args[0] == "cherry":
                return 0, "+ abc", ""
            if args[0] == "diff" and "--name-status" in args:
                return 0, ("R100\tdocs/old.md\tdocs/new.md\n"
                           "M\tsrc/a.ts\n"), ""
            if args[0] == "diff":
                return 0, "diff", ""
            return 1, "", "unexpected"

        with mock.patch.object(diff_module, "run_git",
                               side_effect=fake_git):
            safe, changes, _ = diff_module.check_unmerged_diff(
                "headsha", ignore_changelog=True)
        self.assertFalse(safe)
        self.assertEqual(
            [c["path"] for c in changes], ["docs/new.md", "src/a.ts"])


UNMAPPED_GENERATED = "src/generated/unmapped-thing.ts"
MAPPED_GENERATED = "src/generated/supraone-proof.generated.json"
GENERATOR = "scripts/generate/gen-thing.mjs"


def _successor(pr, files=()):
    return Successor(
        pr=pr, merged=True, merge_commit=f"merge{pr}",
        files=list(files), renames=[], renames_unknown=False, text="")


class _FakeCtx(BundleContext):
    def __init__(self, successors, trees, texts=None, old_files=(),
                 main_sha="mainsha"):
        super().__init__(
            repo="o/r", old_pr=100, old_files=list(old_files),
            old_comments=[], old_base_sha="basesha",
            old_head_sha="headsha", successors=successors,
            main_sha=main_sha)
        self.trees = trees
        self._texts = texts or {}

    def content_text(self, path, ref, tree_name):
        if (tree_name, path) in self._texts:
            return self._texts[(tree_name, path)]
        if tree_name in self.trees and path not in self.trees[tree_name]:
            return ""
        return None

    def blob_sha(self, path, ref, tree_name):
        return self.trees.get(tree_name, {}).get(path, "")


class BaseAbsorptionGeneratedDeletedTest(unittest.TestCase):
    def test_unmapped_generated_not_allowance_skipped(self):
        ctx = _FakeCtx(
            [_successor(201, ["src/a.ts"])],
            {"old-head": {"docs/guide.md": "d", UNMAPPED_GENERATED: "g",
                          MAPPED_GENERATED: "m", "src/a.ts": "a"},
             "old-base": {},
             "201": {"src/a.ts": "a"},
             "main": {}},
            old_files=["docs/guide.md", UNMAPPED_GENERATED,
                       MAPPED_GENERATED, "src/a.ts"],
        )
        absorption, remaining = bundle_module._base_absorption(ctx, True)
        self.assertNotIn("docs/guide.md", remaining)
        self.assertIn(UNMAPPED_GENERATED, remaining)
        self.assertIn(MAPPED_GENERATED, remaining)
        self.assertEqual([e["path"] for e in absorption], ["src/a.ts"])

    def test_header_proof_end_to_end_from_remaining(self):
        ctx = _FakeCtx(
            [_successor(201, [GENERATOR])],
            {"old-head": {UNMAPPED_GENERATED: "g", GENERATOR: "genblob"},
             "old-base": {GENERATOR: "baseblob"},
             "201": {GENERATOR: "genblob"},
             "main": {}},
            texts={("old-head", UNMAPPED_GENERATED):
                   f"// GENERATED by {GENERATOR}\nexport const x = 1;\n"},
            old_files=[UNMAPPED_GENERATED],
        )
        absorption, remaining = bundle_module._base_absorption(ctx, True)
        self.assertEqual(remaining, [UNMAPPED_GENERATED])
        patch = "@@ -1 +1 @@\n-export const x = 0;\n+export const x = 1;\n"
        mechanical_evidence(ctx, remaining, {UNMAPPED_GENERATED: patch},
                            absorption)
        self.assertEqual(len(absorption), 1, absorption)
        self.assertEqual(absorption[0]["kind"], "generated-evolved")
        self.assertEqual(absorption[0]["generator"], GENERATOR)

    def deleted_ctx(self, touched, main_tree):
        return _FakeCtx(
            [_successor(201, []),
             _successor(202, ["src/gone.ts"] if touched else [])],
            {"old-head": {"src/gone.ts": "oldblob"},
             "old-base": {"src/gone.ts": "baseblob"},
             "201": {}, "202": {}, "main": main_tree},
            old_files=["src/gone.ts"],
        )

    def test_deleted_contributing_touched_only(self):
        ctx = self.deleted_ctx(True, {"src/gone.ts": "mainblob"})
        absorption, remaining = bundle_module._base_absorption(ctx, True)
        self.assertEqual(remaining, [])
        self.assertEqual(absorption[0]["kind"], "deleted")
        self.assertEqual(absorption[0]["successor_prs"], [202])
        self.assertEqual(absorption[0]["successor_pr"], 202)

    def test_deleted_untouched_present_on_main_fails_to_remaining(self):
        ctx = self.deleted_ctx(False, {"src/gone.ts": "mainblob"})
        absorption, remaining = bundle_module._base_absorption(ctx, True)
        self.assertEqual(absorption, [])
        self.assertEqual(remaining, ["src/gone.ts"])

    def test_deleted_main_absorbed_no_successor_credit(self):
        ctx = self.deleted_ctx(False, {})
        absorption, remaining = bundle_module._base_absorption(ctx, True)
        self.assertEqual(remaining, [])
        self.assertEqual(absorption[0]["kind"], "deleted")
        self.assertEqual(absorption[0]["successor_prs"], [])
        self.assertIn("main-absorbed", absorption[0]["evidence"])

    def test_generated_obsolete_caller_context(self):
        old_raw = pr("Refs #8843", author="alice")
        succ_raw = pr("Fixes #8843\nSupersedes #100", author="bob",
                      merged=True)
        succ_raw["merge_commit_sha"] = "mergesha"
        raws = {100: old_raw, 201: succ_raw}

        def fake_gh_api(endpoint, jq=None, paginate=False):
            if "/compare/" in endpoint:
                return 0, "base123\n", ""
            if "/comments" in endpoint or "/files" in endpoint:
                return 0, "", ""
            return 1, "", "not found"

        def fake_fetch_tree(self, ref, name):
            self.trees[name] = {"src/a.ts": "blob1"}

        record = {"path": "src/x.generated.ts", "record_id": "r1",
                  "facts": {}}
        with mock.patch.object(
                    bundle_module, "gh_api_json",
                    side_effect=lambda endpoint, timeout=None: dict(
                        raws[int(endpoint.rsplit("/", 1)[1])])), \
                mock.patch.object(bundle_module, "gh_api",
                                  side_effect=fake_gh_api), \
                mock.patch.object(bundle_module, "_pr_files",
                                  return_value=["src/a.ts"]), \
                mock.patch.object(bundle_module.BundleContext, "fetch_tree",
                                  fake_fetch_tree), \
                mock.patch.object(bundle_module, "evolved_evidence",
                                  return_value=([], [], {})), \
                mock.patch.object(bundle_module, "mechanical_evidence",
                                  return_value=[dict(record)]):
            bundle = bundle_module.build_bundle("o/r", 100, [201])
        enriched = bundle["generated_obsolete"][0]
        self.assertEqual(enriched["old_pr"], 100)
        self.assertEqual(enriched["successor_prs"], [201])
        self.assertEqual(enriched["old_head_sha"], "headsha")
        self.assertIn("main_sha", enriched)


class ProofSliceIntegrationTest(unittest.TestCase):
    def test_proof_markdown_marker_consumed_full_set_and_head(self):
        result = {
            "safe_to_close": True, "old_pr": 100, "successor_pr": 201,
            "successor_prs": [201, 202], "joint_successors": True,
            "successors": [
                {"pr": 201, "merged": True, "merge_commit": "m1",
                 "declaration_source": "successor-declaration"},
                {"pr": 202, "merged": True, "merge_commit": "m2",
                 "declaration_source": "joint-successors-declaration"},
            ],
            "old_head_sha": "headsha123", "main_sha": "mainsha",
            "successor_merge_commit": "m1", "shared_issues": [8843],
            "old_issues": [8843], "successor_issues": [8843],
            "message": "ok", "bundle_hash": "hashv2abc",
            "old_files": [], "successor_files": [],
            "old_only_functional": [], "old_only_allowance": [],
            "absorption": [], "generated_obsolete": [],
            "unabsorbed_functional": [],
        }
        markers = common.parse_proof_markers(
            proof_markdown(result), old_pr=100)
        self.assertTrue(markers)
        for marker in markers:
            self.assertEqual(marker["successors"], [201, 202])
            self.assertEqual(marker["head"], "headsha123")
            self.assertEqual(marker["verdict"], "PASS")
        self.assertEqual(
            common.stale_marker_reasons(markers, "otherhead"),
            [common.stale_marker_reasons(markers, "otherhead")[0]])
        self.assertIn("stale", common.stale_marker_reasons(
            markers, "otherhead")[0])
        self.assertEqual(
            common.stale_marker_reasons(markers, "headsha123"), [])

    def test_disposition_real_verifier_proof_verdict_and_hash(self):
        prs = {
            100: pr("", author="alice"),
            201: pr("Supersedes #100", author="bob", merged=True),
        }
        comments = {100: [comment(
            "Closure-Disposition: rejected "
            "reason=superseded-by-201 proof=hashv2abc head=newhead",
            author="alice", association="MEMBER")]}
        args = watchdog.WatchdogArgs(
            repo="o/r", pr_number=100, head_sha="newhead",
            head_ref="feature", is_fork="false", pr_title="T",
            pr_url="https://example.invalid/100")
        for safe, expected in ((True, True), (False, False)):
            with FakeGitHub(prs, comments), \
                    mock.patch.object(
                        watchdog, "pr_json",
                        side_effect=lambda r, n: dict(prs.get(n) or {})), \
                    mock.patch.object(
                        watchdog, "pr_comments",
                        side_effect=lambda r, n: list(
                            comments.get(n) or [])), \
                    mock.patch.object(watchdog, "write_temp",
                                      side_effect=lambda p, c: p), \
                    mock.patch.object(watchdog, "delete_stale_branch"):
                resolution = common.resolve_successor_resolution("o/r", 100)
                resolution.proof_result = {
                    "safe_to_close": safe, "successor_prs": [201],
                    "bundle_hash": "hashv2abc",
                }
                ok, reasons = watchdog._disposition(args, resolution)
            self.assertEqual(ok, expected, reasons)


class ReconcileDeclaredTest(unittest.TestCase):
    """Declaration after successors merged: mechanism runs itself.

    No dispatch, no lane waiting: reconcile-superseded resolves the
    declared set from the old PR, verdict decides, PASS closes and
    stayed-closed is re-verified, FAIL names residue and stays open,
    rerun is idempotent (recorded marker, no duplicate verdict).
    """

    def run_reconcile(self, prs, comments, verdicts):
        from pr_closure import workflow_reconcile as reconcile_module
        bundles, gh_calls, comments_posted = [], [], []

        def fake_bundle(repo, old, successors):
            bundles.append((old, list(successors)))
            return {"old_pr": old, "successors": list(successors)}

        def fake_verify(bundle):
            safe = verdicts.get(tuple(bundle["successors"]), False)
            return {"safe_to_close": safe, "bundle_hash": "h1",
                    "old_head_sha": "headsha",
                    "reasons": [] if safe else ["unabsorbed: src/x.ts"]}

        def fake_gh(args):
            gh_calls.append(args)
            if args[:2] == ["pr", "close"]:
                prs[int(args[2])]["state"] = "closed"
            return (0, "", "")

        close = close_module
        with FakeGitHub(prs, comments), \
                mock.patch.object(close, "pr_json",
                                  side_effect=lambda r, n: dict(
                                      prs.get(n) or {})), \
                mock.patch.object(close, "build_bundle",
                                  side_effect=fake_bundle), \
                mock.patch.object(close, "verify_successor_proof",
                                  side_effect=fake_verify), \
                mock.patch.object(close, "proof_markdown",
                                  return_value="proof"), \
                mock.patch.object(close, "write_temp",
                                  side_effect=lambda p, c: p), \
                mock.patch.object(
                    close, "comment_pr",
                    side_effect=lambda n, f: comments_posted.append(n)
                    or (0, "", "")), \
                mock.patch.object(close, "ensure_superseded_label"), \
                mock.patch.object(close, "delete_stale_branch"), \
                mock.patch.object(close, "run_gh", side_effect=fake_gh):
            result = reconcile_module.run_reconcile_superseded(
                reconcile_module.ReconcileArgs(repo="o/r", old_prs=(100,)))
        return result, bundles, gh_calls, comments_posted

    def declared(self, extra_comments=None):
        prs = {
            100: pr("", author="alice"),
            501: pr("Supersedes #100", author="bob", merged=True,
                    state="closed"),
            502: pr("Supersedes #100", author="carol", merged=True,
                    state="closed"),
        }
        comments = {100: [comment(
            "Joint-Successors: #501, #502", author="alice")]}
        if extra_comments:
            comments[100] += extra_comments
        return prs, comments

    def test_declaration_comment_pass_closes_stayed_closed(self):
        prs, comments = self.declared()
        result, bundles, gh_calls, _ = self.run_reconcile(
            prs, comments, {(501, 502): True})
        self.assertEqual(result, 0)
        self.assertEqual(bundles[0][0], 100)
        self.assertTrue(any(c[:3] == ["pr", "close", "100"]
                            for c in gh_calls), gh_calls)
        self.assertEqual(prs[100]["state"], "closed")

    def test_declaration_comment_fail_stays_open_names_residue(self):
        prs, comments = self.declared()
        result, _, gh_calls, posted = self.run_reconcile(
            prs, comments, {})
        self.assertEqual(result, 0)
        self.assertFalse(any(c[:2] == ["pr", "close"]
                             for c in gh_calls), gh_calls)
        self.assertEqual(prs[100]["state"], "open")
        self.assertIn(100, posted)

    def test_rerun_with_recorded_fail_marker_is_idempotent(self):
        marker = comment(
            "<!-- superseded-proof: old=100 successor=501 "
            "verdict=FAIL successors=501,502 head=headsha -->",
            author="github-actions[bot]", association="NONE")
        prs, comments = self.declared([marker])
        _, _, _, posted = self.run_reconcile(prs, comments, {})
        self.assertEqual(posted, [])

    def test_undeclared_old_is_noop(self):
        prs = {100: pr("", author="alice")}
        result, bundles, gh_calls, posted = self.run_reconcile(
            prs, {}, {})
        self.assertEqual((result, bundles, gh_calls, posted),
                         (0, [], [], []))


class SweepSupersededOpenTest(unittest.TestCase):
    def test_candidates_exclude_successors_include_declared(self):
        search = {"items": [
            {"number": 100, "pull_request": {}},
            {"number": 501, "pull_request": {}},
            {"number": 700},
        ]}
        open_prs = [
            {"number": 100, "body": "", "labels": []},
            {"number": 501, "body": "Supersedes #100\n"
             "Joint-Successors: #501, #502", "labels": []},
            {"number": 600, "body": "", "labels": [
                {"name": "superseded"}]},
        ]

        def fake_api(path):
            if path.startswith("search/issues"):
                return (0, json.dumps(search), "")
            return (0, json.dumps(open_prs), "")

        with mock.patch.object(sweep_module, "gh_api",
                               side_effect=fake_api):
            found = sweep_module.superseded_open_candidates(
                sweep_module.SweepArgs(repo="o/r"))
        self.assertEqual(found, [100, 600])


if __name__ == "__main__":
    unittest.main()
