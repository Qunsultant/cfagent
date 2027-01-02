# @deprecated superseded-by: tests/ci/pr_closure/pr_closure_generated_test.py (generated from config/ci/pr-closure.json test_definition, #8843)
"""Planted regression tests for #8843 closure determinism defects.

Census on origin/main 982cc805b:
1. generated_source.py dead: hasattr(ctx, "old_head"/"old_base")
   never true (BundleContext fields are old_head_sha/old_base_sha),
   and generated_only_changes passes change dicts to
   is_generated_file(str) -> crash on the watchdog leg.
2. proof_absorption.py duplicate absorption/old_delta/generated
   records resolve last-wins silently (shadowing): a conflicting
   duplicate must be a named FAIL, never shadowed.
3. bundle ordering non-canonical and bundle_hash order-sensitive:
   permuting successor/old-file/absorption order must not change
   the verdict or the hash.

Run: python3 tests/ci/pr_closure/pr_closure_8843_test.py
"""
import copy
import os
import sys
import unittest

ROOT = os.path.join(os.path.dirname(__file__), "..", "..", "..")
sys.path.insert(0, os.path.join(ROOT, "scripts", "ci"))

from pr_closure.generated_source import (  # noqa: E402
    generated_only_changes,
    generated_source_entry,
)
from pr_closure.proof import verify_successor_proof  # noqa: E402

GENERATED_PATH = "src/generated/supraone-proof.generated.json"
GENERATOR = "scripts/generate/generate-supraone-proof.mjs"


def base_bundle():
    return {
        "old_pr": 8210,
        "successor_pr": 8248,
        "successor_merged": True,
        "successor_merge_commit": "mergesha",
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


class FakeContext:
    """BundleContext-shaped stub: fields are old_head_sha/old_base_sha."""

    old_head_sha = "oldheadsha"
    old_base_sha = "oldbasesha"

    def blob_sha(self, path, ref, tree):
        return {"old-head": "genblob", "old-base": "baseblob"}[tree]


class GeneratedSourceTest(unittest.TestCase):
    def test_builder_emits_entry_when_generator_absorbed(self):
        entry = generated_source_entry(
            FakeContext(),
            GENERATED_PATH,
            [{"added": ["x"]}],
            3,
            [(8248, "mergesha", {GENERATOR: "genblob",
                                 "archive/x.md": "archblob"})],
            {},
        )
        self.assertIsNotNone(entry)
        self.assertEqual(entry["kind"], "generated-source-proof")
        self.assertEqual(entry["generator"], GENERATOR)
        self.assertEqual(entry["inputs"][0]["old_blob"], "genblob")
        self.assertEqual(entry["inputs"][0]["absorbed_blob"], "genblob")

    def test_generated_only_changes_accepts_change_dicts(self):
        changes = [{"status": "M", "path": GENERATED_PATH}]
        self.assertTrue(generated_only_changes(changes))

    def test_generated_only_changes_rejects_mixed_and_empty(self):
        self.assertFalse(
            generated_only_changes(
                [
                    {"status": "M", "path": GENERATED_PATH},
                    {"status": "M", "path": "src/a.ts"},
                ]
            )
        )
        self.assertFalse(generated_only_changes([]))
        self.assertTrue(generated_only_changes([GENERATED_PATH]))


class DuplicateShadowingTest(unittest.TestCase):
    def assert_named_duplicate_fail(self, bundle):
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertIn("src/a.ts", result["unabsorbed_functional"])
        self.assertTrue(
            any(
                "duplicate" in reason and "src/a.ts" in reason
                for reason in result["reasons"]
            ),
            result["reasons"],
        )

    def test_conflicting_duplicate_absorption_fails_named(self):
        bundle = base_bundle()
        bundle["absorption"].append(
            {
                "path": "src/a.ts",
                "kind": "deleted",
                "evidence": "absent in successor merge tree",
            }
        )
        self.assert_named_duplicate_fail(bundle)

    def test_conflicting_duplicate_old_delta_fails_named(self):
        bundle = base_bundle()
        bundle["old_delta"] = [
            {"path": "src/a.ts", "hunks_total": 1, "delta_lines_total": 2},
            {"path": "src/a.ts", "hunks_total": 9, "delta_lines_total": 2},
        ]
        self.assert_named_duplicate_fail(bundle)

    def test_conflicting_duplicate_generated_record_fails_named(self):
        bundle = base_bundle()
        bundle["generated_obsolete"] = [
            {"path": "src/a.ts", "reason": "stale output"},
            {"path": "src/a.ts", "reason": "different record"},
        ]
        self.assert_named_duplicate_fail(bundle)

    def test_identical_duplicate_absorption_still_passes(self):
        bundle = base_bundle()
        bundle["absorption"].append(copy.deepcopy(bundle["absorption"][0]))
        result = verify_successor_proof(bundle)
        self.assertTrue(result["safe_to_close"], result["message"])


def joint_bundle():
    return {
        "old_pr": 8210,
        "successors": [
            {
                "pr": 8248,
                "merged": True,
                "merge_commit": "merge-a",
                "files": ["src/a.ts", "src/b.ts"],
                "text": "Wire (#7734)\nSupersedes #8210\nJoint-Successors: #8248 #8300",
            },
            {
                "pr": 8300,
                "merged": True,
                "merge_commit": "merge-b",
                "files": ["src/b.ts", "src/a.ts"],
                "text": "Wire (#7734)\nSupersedes #8210\nJoint-Successors: #8248 #8300",
            },
        ],
        "old_files": ["src/a.ts", "src/b.ts"],
        "absorption": [
            {
                "path": "src/a.ts",
                "kind": "identical",
                "evidence": "blob identical in successor merge tree",
                "successor_pr": 8248,
            },
            {
                "path": "src/b.ts",
                "kind": "identical",
                "evidence": "blob identical in successor merge tree",
                "successor_pr": 8300,
            },
        ],
        "old_text": "Wire (#7734)\nRefs #7734",
    }


class CanonicalOrderingTest(unittest.TestCase):
    def test_successor_order_permutation_same_hash_and_verdict(self):
        first = verify_successor_proof(joint_bundle())
        permuted = joint_bundle()
        permuted["successors"] = list(reversed(permuted["successors"]))
        for successor in permuted["successors"]:
            successor["files"] = list(reversed(successor["files"]))
        permuted["old_files"] = list(reversed(permuted["old_files"]))
        permuted["absorption"] = list(reversed(permuted["absorption"]))
        second = verify_successor_proof(permuted)
        self.assertTrue(first["safe_to_close"], first["message"])
        self.assertEqual(first["safe_to_close"], second["safe_to_close"])
        self.assertEqual(first["bundle_hash"], second["bundle_hash"])
        self.assertEqual(first["successor_prs"], second["successor_prs"])
        self.assertEqual(
            sorted(a["path"] for a in first["absorption"]),
            sorted(a["path"] for a in second["absorption"]),
        )


if __name__ == "__main__":
    unittest.main()
