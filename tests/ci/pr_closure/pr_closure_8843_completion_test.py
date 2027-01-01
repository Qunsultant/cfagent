"""Planted completion tests for pr-closure mechanism (#8843).

Run: python3 tests/ci/pr_closure/pr_closure_8843_completion_test.py
Wired into CI via config/full-verification.json ci-planted step.
"""
import os
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts", "ci"))

from pr_closure.parsers import (  # noqa: E402
    extract_issue_refs,
    is_allowance_file,
    parse_installed,
    parse_joint_successors,
    parse_successor_refs,
    parse_supersedes,
)
from pr_closure.disposition import verify_closure_disposition  # noqa: E402
from pr_closure.classify_delta import classify_delta  # noqa: E402


class DeclarationGrammarTest(unittest.TestCase):
    def test_supersedes_colon_heading_bullet_full_ref(self):
        self.assertEqual(parse_supersedes("Supersedes: #8307"), [8307])
        self.assertEqual(parse_supersedes("### Supersedes\n\n#8307\n"), [8307])
        self.assertEqual(parse_supersedes("- Supersedes #8307"), [8307])
        self.assertEqual(
            parse_supersedes("Supersedes Qunsultant/cfagent#8307"), [8307]
        )
        self.assertEqual(
            parse_supersedes("Supersedes: #8307, #8549 and #8964"),
            [8307, 8549, 8964],
        )

    def test_successor_list_and_plural(self):
        self.assertEqual(
            parse_successor_refs("Superseded by #8323 and #8339"),
            [8323, 8339],
        )
        self.assertEqual(
            parse_successor_refs("Successors: #8323, #8361, #8372, #8339"),
            [8323, 8361, 8372, 8339],
        )
        self.assertEqual(
            parse_successor_refs("Joint successors are #8323/#8339"),
            [8323, 8339],
        )

    def test_joint_following_lines_and_prose_stop(self):
        self.assertEqual(
            parse_joint_successors(
                "Joint-Successors:\n#8323\n#8339\n\nOther text"
            ),
            [8323, 8339],
        )
        self.assertEqual(
            parse_joint_successors(
                "Joint-Successors: #8323, #8339 (see #9999)"
            ),
            [8323, 8339],
        )

    def test_linked_issue_heading(self):
        self.assertEqual(
            extract_issue_refs("### Linked issue\n\nQunsultant/cfagent#8843\n"),
            [8843],
        )

    def test_installed_declaration(self):
        self.assertEqual(
            parse_installed(
                "Installed: tmp/ci-8548-docker-build.yml -> "
                ".github/workflows/ci.yml"
            ),
            {"tmp/ci-8548-docker-build.yml": ".github/workflows/ci.yml"},
        )


class DispositionAuthorityTest(unittest.TestCase):
    def bundle(self, comments, **extra):
        base = {
            "old_pr": 8549,
            "old_author": "author1",
            "old_files": [],
            "old_comments": comments,
        }
        base.update(extra)
        return base

    def test_invalid_earlier_does_not_poison_valid_later(self):
        result = verify_closure_disposition(self.bundle([
            {"author": "author1", "author_association": "MEMBER",
             "body": "Closure-Disposition: rejected reason=discard"},
            {"author": "reviewer", "author_association": "MEMBER",
             "body": "Closure-Disposition: rejected reason=superseded-by-9023"},
        ]))
        self.assertTrue(result["safe_to_close"], result)

    def test_self_superseded_by_requires_merged_successor(self):
        result = verify_closure_disposition(self.bundle([
            {"author": "author1", "author_association": "MEMBER",
             "body": "Closure-Disposition: rejected "
                     "reason=superseded-by-9999-unmerged"},
        ]))
        self.assertFalse(result["safe_to_close"], result)
        result = verify_closure_disposition(self.bundle(
            [{"author": "author1", "author_association": "MEMBER",
              "body": "Closure-Disposition: rejected "
                      "reason=superseded-by-9023"}],
            merged_successors=[9023],
        ))
        self.assertTrue(result["safe_to_close"], result)

    def test_head_binding_stale_fails(self):
        result = verify_closure_disposition(self.bundle(
            [{"author": "reviewer", "author_association": "MEMBER",
              "body": "Closure-Disposition: rejected reason=discard "
                      "head=abc123"}],
            old_head_sha="def456",
        ))
        self.assertFalse(result["safe_to_close"], result)


class GeneratedPredicateTest(unittest.TestCase):
    def test_generated_home_is_allowance(self):
        self.assertTrue(is_allowance_file("src/generated/foo.ts"))
        self.assertTrue(is_allowance_file("src/x/generated/y.ts"))
        self.assertFalse(is_allowance_file("src/supra/foo.ts"))


class MultiplicityUnionTest(unittest.TestCase):
    def test_two_copies_need_one_tree_with_two(self):
        patch = "@@ -1 +1,2 @@\n+same line\n+same line\n"
        outcome = classify_delta(
            "src/x.ts", patch, ["same line\n", "same line\n"], ""
        )
        self.assertIsNone(outcome)
        outcome = classify_delta(
            "src/x.ts", patch, ["same line\nsame line\n"], ""
        )
        self.assertIsNotNone(outcome)


if __name__ == "__main__":
    unittest.main()
