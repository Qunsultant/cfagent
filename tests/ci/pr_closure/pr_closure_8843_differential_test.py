"""Differential planted tests for #8843 (COO-spr9 slice).

CTO #9079 covers duplicate-entry shadowing, generated-source proof,
and canonical ordering/hash. This suite covers the remaining named
differentials from the CTO census (comment 8203050975) against the
one pr_closure mechanism, no source edits:

- local/CI equality: identical bundle inputs (including a JSON
  round-trip, as CI passes bundles through files) give identical
  verdict and bundle_hash;
- main-move determinism: moving main_sha alone never flips a verdict
  bound to the successor merge tree;
- rename-with-record: moved absorption passes only with a different
  moved_to path plus named evidence, otherwise fails closed named;
- joint absorption: union across joint successors passes, a missing
  declared joint member fails closed named;
- obsolete fail-closed: obsolete/obsolete-generated discard records
  never pass and name the exact discard-exception reason;
- exact alert reason: the watchdog alert body carries proof reasons
  verbatim, and empty reasons are named a mechanism defect.

Run: python3 tests/ci/pr_closure/pr_closure_8843_differential_test.py
"""
import json
import os
import sys
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..", "..", "..")
sys.path.insert(0, os.path.join(ROOT, "scripts", "ci"))

from pr_closure.proof import verify_successor_proof  # noqa: E402
from pr_closure.workflow_watchdog import build_alert_body  # noqa: E402


def base_bundle():
    return {
        "old_pr": 8210,
        "successor_pr": 8248,
        "successor_merged": True,
        "successor_merge_commit": "mergesha",
        "main_sha": "mainsha-a",
        "old_files": ["src/a.ts"],
        "successor_files": ["src/a.ts"],
        "absorption": [
            {
                "path": "src/a.ts",
                "kind": "identical",
                "evidence": "old-head blob identical in successor merge tree",
            }
        ],
        "old_text": "Wire (#7734)\nRefs #7734",
        "successor_text": "Wire (#7734)\nFixes #7734\nSupersedes #8210",
    }


class LocalCiEqualityTest(unittest.TestCase):
    def test_same_bundle_same_verdict_and_hash(self):
        first = verify_successor_proof(base_bundle())
        second = verify_successor_proof(base_bundle())
        self.assertTrue(first["safe_to_close"], first["message"])
        self.assertEqual(first["safe_to_close"], second["safe_to_close"])
        self.assertEqual(first["bundle_hash"], second["bundle_hash"])
        self.assertEqual(first["reasons"], second["reasons"])

    def test_json_round_trip_bundle_same_verdict_and_hash(self):
        direct = verify_successor_proof(base_bundle())
        via_file = verify_successor_proof(
            json.loads(json.dumps(base_bundle()))
        )
        self.assertEqual(direct["safe_to_close"], via_file["safe_to_close"])
        self.assertEqual(direct["bundle_hash"], via_file["bundle_hash"])


class MainMoveDeterminismTest(unittest.TestCase):
    def test_main_move_alone_does_not_flip_verdict(self):
        before = verify_successor_proof(base_bundle())
        moved = base_bundle()
        moved["main_sha"] = "mainsha-b-after-unrelated-merge"
        after = verify_successor_proof(moved)
        self.assertEqual(before["safe_to_close"], after["safe_to_close"])
        self.assertEqual(before["bundle_hash"], after["bundle_hash"])
        self.assertEqual(before["reasons"], after["reasons"])


class RenameWithRecordTest(unittest.TestCase):
    def rename_bundle(self, entry):
        bundle = base_bundle()
        bundle["old_files"] = ["src/old-name.ts"]
        bundle["successor_files"] = ["src/new-name.ts"]
        bundle["absorption"] = [entry]
        return bundle

    def test_moved_with_record_passes(self):
        result = verify_successor_proof(
            self.rename_bundle(
                {
                    "path": "src/old-name.ts",
                    "kind": "moved",
                    "moved_to": "src/new-name.ts",
                    "record_id": "rename-record-1",
                    "evidence": "rename record: blob identical at moved_to "
                    "in successor merge tree",
                }
            )
        )
        self.assertTrue(result["safe_to_close"], result["message"])
        self.assertEqual(
            result["absorption"][0]["moved_to"], "src/new-name.ts"
        )

    def test_moved_without_moved_to_fails_closed_named(self):
        result = verify_successor_proof(
            self.rename_bundle(
                {
                    "path": "src/old-name.ts",
                    "kind": "moved",
                    "evidence": "renamed somewhere",
                }
            )
        )
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertIn("src/old-name.ts", result["unabsorbed_functional"])
        self.assertTrue(
            any("moved_to" in reason for reason in result["reasons"]),
            result["reasons"],
        )

    def test_moved_to_same_path_fails_closed_named(self):
        result = verify_successor_proof(
            self.rename_bundle(
                {
                    "path": "src/old-name.ts",
                    "kind": "moved",
                    "moved_to": "src/old-name.ts",
                    "evidence": "rename record: same path",
                }
            )
        )
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertTrue(
            any("moved_to" in reason for reason in result["reasons"]),
            result["reasons"],
        )


def joint_bundle():
    return {
        "old_pr": 8210,
        "main_sha": "mainsha-a",
        "successors": [
            {
                "pr": 8248,
                "merged": True,
                "merge_commit": "merge-a",
                "files": ["src/a.ts"],
                "text": "Wire (#7734)\nSupersedes #8210\n"
                "Joint-Successors: #8248 #8300",
            },
            {
                "pr": 8300,
                "merged": True,
                "merge_commit": "merge-b",
                "files": ["src/b.ts"],
                "text": "Wire (#7734)\nSupersedes #8210\n"
                "Joint-Successors: #8248 #8300",
            },
        ],
        "old_files": ["src/a.ts", "src/b.ts"],
        "absorption": [
            {
                "path": "src/a.ts",
                "kind": "identical",
                "successor_prs": [8248],
                "evidence": "blob identical in successor merge tree",
            },
            {
                "path": "src/b.ts",
                "kind": "identical",
                "successor_prs": [8300],
                "evidence": "blob identical in successor merge tree",
            },
        ],
        "old_text": "Wire (#7734)\nRefs #7734",
    }


class JointAbsorptionTest(unittest.TestCase):
    def test_joint_union_passes(self):
        result = verify_successor_proof(joint_bundle())
        self.assertTrue(result["safe_to_close"], result["message"])
        self.assertTrue(result["joint_successors"])
        self.assertEqual(result["successor_prs"], [8248, 8300])

    def test_missing_declared_joint_member_fails_closed_named(self):
        bundle = joint_bundle()
        bundle["successors"] = bundle["successors"][:1]
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertTrue(
            any(
                "joint" in reason and "8300" in reason
                for reason in result["reasons"]
            ),
            result["reasons"],
        )

    def test_unmerged_joint_member_fails_closed_named(self):
        bundle = joint_bundle()
        bundle["successors"][1]["merged"] = False
        bundle["successors"][1]["merge_commit"] = ""
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertTrue(
            any("8300" in reason for reason in result["reasons"]),
            result["reasons"],
        )


class ObsoleteFailClosedTest(unittest.TestCase):
    def assert_obsolete_fails(self, kind):
        bundle = base_bundle()
        bundle["absorption"] = [
            {
                "path": "src/a.ts",
                "kind": kind,
                "evidence": "obsolete, discard it",
            }
        ]
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertIn("src/a.ts", result["unabsorbed_functional"])
        self.assertTrue(
            any(
                "discard exception fails closed" in reason
                and kind in reason
                for reason in result["reasons"]
            ),
            result["reasons"],
        )

    def test_obsolete_never_passes(self):
        self.assert_obsolete_fails("obsolete")

    def test_obsolete_generated_never_passes(self):
        self.assert_obsolete_fails("obsolete-generated")


class ExactAlertReasonTest(unittest.TestCase):
    def test_alert_carries_exact_reasons_verbatim(self):
        reasons = [
            "src/a.ts: discard exception fails closed (zero approval)",
            "declared joint successor(s) [8300] missing from the "
            "proof bundle; a partial joint union fails closed",
        ]
        body = build_alert_body(
            [{"status": "modified", "path": "src/a.ts"}], reasons
        )
        for reason in reasons:
            self.assertIn(f"- {reason}", body)
        self.assertIn("`modified` `src/a.ts`", body)

    def test_alert_empty_reasons_named_mechanism_defect(self):
        body = build_alert_body(
            [{"status": "modified", "path": "src/a.ts"}], []
        )
        self.assertIn(
            "no proof verdict recorded (mechanism defect, #8843)", body
        )


if __name__ == "__main__":
    unittest.main()
