"""Planted proof/identity tests for #8843 (proof slice).

C1 cross-source conflict registry, D2 disposition latest-decides,
R1 record_id v2, R2 normalized bundle_hash + marker, G5 missing
absorption / bundle_errors, G1 one generated predicate.

Run: python3 tests/ci/pr_closure/pr_closure_8843_proof_test.py
"""
import copy
import os
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts", "ci"))

from pr_closure.disposition import verify_closure_disposition  # noqa: E402
from pr_closure.parsers import (  # noqa: E402
    generated_inputs,
    is_allowance_file,
    is_generated_file,
    is_generated_path,
)
from pr_closure.proof import verify_successor_proof  # noqa: E402
from pr_closure.proof_absorption import (  # noqa: E402
    normalized_delta_hash,
    record_id_v2,
    semantic_fingerprint,
)
from pr_closure.proof_markdown import proof_markdown  # noqa: E402

MAPPED = "src/generated/supraone-proof.generated.json"
GENERATOR = "scripts/generate/generate-supraone-proof.mjs"


def base_bundle():
    return {
        "old_pr": 8210,
        "old_head_sha": "oldhead1234567",
        "old_base_sha": "oldbase1234567",
        "main_sha": "mainsha-a",
        "successor_pr": 8248,
        "successor_merged": True,
        "successor_merge_commit": "mergesha",
        "old_files": ["src/a.ts"],
        "successor_files": ["src/a.ts"],
        "absorption": [{
            "path": "src/a.ts", "kind": "identical",
            "evidence": "old-head blob identical in successor merge tree",
            "successor_pr": 8248,
        }],
        "old_text": "Wire (#7734)\nRefs #7734",
        "successor_text": "Wire (#7734)\nFixes #7734\nSupersedes #8210",
    }


class CrossSourceConflictTest(unittest.TestCase):
    def assert_fail_named(self, bundle, needle):
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertTrue(
            any(needle in r and "src/a.ts" in r for r in result["reasons"]),
            result["reasons"],
        )
        return result

    def test_generated_obsolete_coexisting_with_pass_conflicts(self):
        bundle = base_bundle()
        bundle["generated_obsolete"] = [{
            "path": "src/a.ts", "record_id": "abc123",
            "facts": {"sensitive": False, "present_on_main": True},
        }]
        self.assert_fail_named(bundle, "generated_obsolete")

    def test_generated_obsolete_paired_obsolete_generated_no_conflict(self):
        # Intended pair: discard record + obsolete-generated absorption
        # with matching record_id is one claim (still fails closed as
        # discard, but not as a cross-source conflict).
        bundle = base_bundle()
        bundle["absorption"] = [{
            "path": "src/a.ts", "kind": "obsolete-generated",
            "record_id": "abc123", "evidence": "generated obsolete record",
        }]
        bundle["generated_obsolete"] = [{
            "path": "src/a.ts", "record_id": "abc123",
            "facts": {"sensitive": False},
        }]
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"])
        self.assertFalse(
            any("cross-source conflict" in r for r in result["reasons"]),
            result["reasons"],
        )

    def test_generated_record_id_mismatch_conflicts(self):
        bundle = base_bundle()
        bundle["absorption"] = [{
            "path": "src/a.ts", "kind": "obsolete-generated",
            "record_id": "one", "evidence": "generated obsolete record",
        }]
        bundle["generated_obsolete"] = [{
            "path": "src/a.ts", "record_id": "two",
            "facts": {"sensitive": False},
        }]
        self.assert_fail_named(bundle, "record_id")

    def test_legacy_conflicting_with_absorption_fails(self):
        bundle = base_bundle()
        bundle["old_only_absorbed"] = [{
            "path": "src/a.ts", "reason": "absent in successor merge tree",
        }]
        self.assert_fail_named(bundle, "cross-source conflict")

    def test_legacy_agreeing_with_absorption_passes(self):
        bundle = base_bundle()
        bundle["old_only_absorbed"] = [{
            "path": "src/a.ts",
            "reason": "identical blob in successor merge tree",
        }]
        result = verify_successor_proof(bundle)
        self.assertTrue(result["safe_to_close"], result["message"])

    def test_old_delta_count_mismatch_any_kind_fails(self):
        bundle = base_bundle()
        bundle["absorption"][0].update(
            hunks_total=1, hunks_covered=1,
            delta_lines_total=2, delta_lines_covered=2,
        )
        bundle["old_delta"] = [{
            "path": "src/a.ts", "hunks_total": 9, "delta_lines_total": 2,
        }]
        self.assert_fail_named(bundle, "old_delta")

    def test_semantically_equal_duplicate_passes(self):
        bundle = base_bundle()
        dup = {
            "path": "src/a.ts", "kind": "identical",
            "evidence": "  different wording, same claim  ",
            "successor_prs": [8248],
        }
        bundle["absorption"].append(dup)
        result = verify_successor_proof(bundle)
        self.assertTrue(result["safe_to_close"], result["message"])

    def test_semantic_fingerprint_normalizes(self):
        a = semantic_fingerprint("absorption", {
            "path": "src/a.ts", "kind": "identical", "evidence": "x",
            "successor_pr": 8248, "hunks_total": "1",
        })
        b = semantic_fingerprint("absorption", {
            "path": "src/a.ts", "kind": "identical", "evidence": "y",
            "successor_prs": [8248, 8248], "hunks_total": 1,
        })
        self.assertEqual(a, b)

    def test_declaration_author_data_outsider_comment_ignored(self):
        bundle = base_bundle()
        bundle["successor_text"] = "Wire (#7734)\nFixes #7734"
        bundle["old_author"] = "oldauthor"
        bundle["old_comments"] = [{
            "author": "outsider", "author_association": "NONE",
            "body": "Successor: #8248",
        }]
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])

    def test_declaration_author_data_member_comment_counts_and_named(self):
        bundle = base_bundle()
        bundle["successor_text"] = "Wire (#7734)\nFixes #7734"
        bundle["old_author"] = "oldauthor"
        bundle["old_comments"] = [{
            "author": "lane", "author_association": "MEMBER",
            "body": "Successor: #8248",
        }]
        result = verify_successor_proof(bundle)
        self.assertTrue(result["safe_to_close"], result["message"])
        self.assertEqual(
            result["successors"][0]["declaration_author"], "lane"
        )

    def test_successor_author_data_surfaced(self):
        bundle = base_bundle()
        bundle["successors"] = [{
            "pr": 8248, "merged": True, "merge_commit": "mergesha",
            "files": ["src/a.ts"], "author": "succauthor",
            "author_association": "MEMBER",
            "text": "Wire (#7734)\nSupersedes #8210",
        }]
        result = verify_successor_proof(bundle)
        self.assertTrue(result["safe_to_close"], result["message"])
        self.assertEqual(result["successors"][0]["author"], "succauthor")
        self.assertEqual(
            result["successors"][0]["declaration_author"], "succauthor"
        )


def disp_bundle(comments, **extra):
    base = {
        "old_pr": 8549, "old_author": "author1",
        "old_head_sha": "abcdef1234567", "old_files": [],
        "old_comments": comments,
    }
    base.update(extra)
    return base


def comment(author, body, association="MEMBER"):
    return {"author": author, "author_association": association,
            "body": body}


class DispositionTest(unittest.TestCase):
    def test_latest_valid_decides_earlier_stale_no_poison(self):
        result = verify_closure_disposition(disp_bundle([
            comment("reviewer",
                    "Closure-Disposition: rejected reason=discard "
                    "head=0000000"),
            comment("reviewer2",
                    "Closure-Disposition: rejected reason=discard "
                    "head=abcdef1"),
        ]))
        self.assertTrue(result["safe_to_close"], result)
        self.assertEqual(result["approver"], "reviewer2")
        self.assertEqual(result["head"], "abcdef1")
        self.assertTrue(result["head_bound"])

    def test_conflicting_later_invalid_fails(self):
        result = verify_closure_disposition(disp_bundle([
            comment("reviewer",
                    "Closure-Disposition: rejected reason=discard"),
            comment("author1",
                    "Closure-Disposition: rejected reason=self-discard"),
        ]))
        self.assertFalse(result["safe_to_close"], result)

    def test_conflicting_later_stale_head_fails(self):
        result = verify_closure_disposition(disp_bundle([
            comment("reviewer",
                    "Closure-Disposition: rejected reason=discard "
                    "head=abcdef1"),
            comment("reviewer2",
                    "Closure-Disposition: rejected reason=discard "
                    "head=0000000"),
        ]))
        self.assertFalse(result["safe_to_close"], result)

    def test_outsider_later_does_not_veto(self):
        result = verify_closure_disposition(disp_bundle([
            comment("reviewer",
                    "Closure-Disposition: rejected reason=discard"),
            comment("outsider",
                    "Closure-Disposition: rejected reason=discard",
                    association="NONE"),
        ]))
        self.assertTrue(result["safe_to_close"], result)

    def test_self_requires_merged_successor_and_proof(self):
        body = ("Closure-Disposition: rejected "
                "reason=superseded-by-9023 successors=9023 "
                "head=abcdef1")
        # merged but proof explicitly failing -> fail
        result = verify_closure_disposition(disp_bundle(
            [comment("author1", body)],
            merged_successors=[9023],
            successor_proof={"safe_to_close": False,
                             "successor_prs": [9023]},
        ))
        self.assertFalse(result["safe_to_close"], result)
        # merged + passing proof -> pass, structured fields surfaced
        result = verify_closure_disposition(disp_bundle(
            [comment("author1", body)],
            merged_successors=[9023],
            successor_proof={"safe_to_close": True,
                             "successor_prs": [9023],
                             "bundle_hash": "hash9023"},
        ))
        self.assertTrue(result["safe_to_close"], result)
        self.assertEqual(result["successor_prs"], [9023])
        # proof for a different successor does not corroborate
        result = verify_closure_disposition(disp_bundle(
            [comment("author1", body)],
            merged_successors=[9023],
            successor_proof={"safe_to_close": True,
                             "successor_prs": [7777]},
        ))
        self.assertFalse(result["safe_to_close"], result)

    def test_self_structured_successor_field(self):
        result = verify_closure_disposition(disp_bundle(
            [comment("author1",
                     "Closure-Disposition: rejected reason=superseded "
                     "successor=9023 head=abcdef1")],
            merged_successors=[9023],
        ))
        self.assertTrue(result["safe_to_close"], result)
        self.assertEqual(result["successor_prs"], [9023])

    def test_head_binding_unverifiable_without_old_head(self):
        bundle = disp_bundle([comment(
            "reviewer",
            "Closure-Disposition: rejected reason=discard head=abcdef1",
        )])
        del bundle["old_head_sha"]
        result = verify_closure_disposition(bundle)
        self.assertFalse(result["safe_to_close"], result)


class RecordIdV2Test(unittest.TestCase):
    def rid(self, **over):
        args = dict(
            old_pr=8210, old_head_sha="oldhead1234567",
            old_base_sha="oldbase1234567", path="src/a.ts",
            kind="identical", successor_prs=[8248],
            merge_commits=["mergesha"], moved_to="",
            delta_hash="deadbeef",
        )
        args.update(over)
        return record_id_v2(**args)

    def test_stable_and_bound(self):
        self.assertTrue(self.rid().startswith("v2-"))
        self.assertEqual(self.rid(), self.rid())
        self.assertNotEqual(self.rid(), self.rid(old_head_sha="otherhead"))
        self.assertNotEqual(self.rid(), self.rid(old_base_sha="otherbase"))
        self.assertNotEqual(self.rid(), self.rid(path="src/b.ts"))
        self.assertNotEqual(self.rid(), self.rid(kind="deleted"))
        self.assertNotEqual(self.rid(), self.rid(successor_prs=[9999]))
        self.assertNotEqual(self.rid(), self.rid(merge_commits=["other"]))
        self.assertNotEqual(self.rid(), self.rid(moved_to="src/b.ts"))
        self.assertNotEqual(self.rid(), self.rid(delta_hash="cafef00d"))

    def test_normalized_delta_hash_excludes_volatile_and_counts(self):
        a = normalized_delta_hash({
            "path": "src/a.ts", "delta_hash": " SHA256:DEADBEEF ",
            "present_on_main": True, "successor_touched_same_file": True,
            "delta_hunks": 3, "delta_lines": 9,
        })
        b = normalized_delta_hash({
            "path": "src/a.ts", "delta_hash": "deadbeef",
            "present_on_main": False, "successor_touched_same_file": False,
            "delta_hunks": 7, "delta_lines": 1,
        })
        self.assertEqual(a, b)

    def test_proof_surfaces_v2_and_verifies_it(self):
        bundle = base_bundle()
        result = verify_successor_proof(bundle)
        rid = result["absorption"][0]["record_id_v2"]
        self.assertTrue(rid.startswith("v2-"))
        # volatile / evidence / count changes keep the same v2 id
        bundle2 = base_bundle()
        bundle2["absorption"][0]["evidence"] = "reworded evidence"
        bundle2["absorption"][0]["present_on_main"] = True
        result2 = verify_successor_proof(bundle2)
        self.assertEqual(
            rid, result2["absorption"][0]["record_id_v2"]
        )
        # a presented v2 id that does not recompute fails closed
        bundle3 = base_bundle()
        bundle3["absorption"][0]["record_id"] = "v2-0000000000000000"
        result3 = verify_successor_proof(bundle3)
        self.assertFalse(result3["safe_to_close"], result3["message"])
        self.assertTrue(
            any("record_id" in r for r in result3["reasons"]),
            result3["reasons"],
        )
        # correct presented v2 id passes
        bundle4 = base_bundle()
        bundle4["absorption"][0]["record_id"] = rid
        result4 = verify_successor_proof(bundle4)
        self.assertTrue(result4["safe_to_close"], result4["message"])


class BundleHashMarkerTest(unittest.TestCase):
    def test_hash_excludes_evidence_and_main_binds_head_declaration(self):
        first = verify_successor_proof(base_bundle())
        moved = base_bundle()
        moved["main_sha"] = "mainsha-b"
        moved["absorption"][0]["evidence"] = "completely reworded"
        second = verify_successor_proof(moved)
        self.assertEqual(first["bundle_hash"], second["bundle_hash"])
        other_head = base_bundle()
        other_head["old_head_sha"] = "differenthead99"
        self.assertNotEqual(
            first["bundle_hash"],
            verify_successor_proof(other_head)["bundle_hash"],
        )
        other_decl = base_bundle()
        other_decl["successor_text"] = "Wire (#7734)\nFixes #7734"
        other_decl["old_text"] = "Wire (#7734)\nRefs #7734\nSuccessor: #8248"
        decl_result = verify_successor_proof(other_decl)
        self.assertTrue(decl_result["safe_to_close"], decl_result["message"])
        self.assertNotEqual(first["bundle_hash"], decl_result["bundle_hash"])

    def test_marker_successors_csv_and_head(self):
        bundle = base_bundle()
        bundle["successors"] = [
            {"pr": 8300, "merged": True, "merge_commit": "merge-b",
             "files": ["src/a.ts"],
             "text": "Wire (#7734)\nSupersedes #8210"},
            {"pr": 8248, "merged": True, "merge_commit": "mergesha",
             "files": ["src/a.ts"],
             "text": "Wire (#7734)\nSupersedes #8210"},
        ]
        result = verify_successor_proof(bundle)
        self.assertTrue(result["safe_to_close"], result["message"])
        md = proof_markdown(result)
        self.assertIn("successors=8248,8300", md)
        self.assertIn("head=oldhead1234567", md)
        # watchdog-bound marker keeps successor=/verdict=/head=/main=
        self.assertIn("closure-proof-bound: old=8210 successor=8248", md)


class MissingAndBundleErrorsTest(unittest.TestCase):
    def test_missing_absorption_per_file_named_reason(self):
        bundle = base_bundle()
        bundle["old_files"] = ["src/a.ts", "src/b.ts"]
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"])
        self.assertTrue(
            any("src/b.ts" in r and "missing absorption" in r
                for r in result["reasons"]),
            result["reasons"],
        )

    def test_bundle_errors_surface_and_fail(self):
        bundle = base_bundle()
        bundle["bundle_errors"] = ["tree fetch truncated for successor"]
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertEqual(
            result["bundle_errors"],
            ["tree fetch truncated for successor"],
        )
        self.assertTrue(
            any("bundle error" in r and "truncated" in r
                for r in result["reasons"]),
            result["reasons"],
        )

    def test_malformed_absorption_entry_is_bundle_error(self):
        bundle = base_bundle()
        bundle["absorption"].append({"kind": "identical"})
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertTrue(result["bundle_errors"], result)


class GeneratedPredicateTest(unittest.TestCase):
    def test_one_predicate_aliases_agree(self):
        for path in (MAPPED, "src/generated/foo.ts",
                     "src/x/generated/y.ts", "src/a.generated.ts",
                     "src/supra/foo.ts", "docs/x.md"):
            self.assertEqual(
                is_generated_path(path), is_generated_file(path), path
            )
        self.assertTrue(is_generated_path(MAPPED))
        self.assertTrue(is_generated_path("src/x/generated/y.ts"))
        self.assertFalse(is_generated_path("src/supra/foo.ts"))

    def test_mapped_generated_not_allowance_unmapped_is(self):
        self.assertIsNotNone(generated_inputs(MAPPED))
        self.assertFalse(is_allowance_file(MAPPED))
        self.assertTrue(is_allowance_file("src/generated/foo.ts"))
        self.assertTrue(is_allowance_file("src/x/generated/y.ts"))

    def mapped_bundle(self, entry):
        bundle = base_bundle()
        bundle["old_files"] = [MAPPED]
        bundle["successor_files"] = [MAPPED]
        bundle["absorption"] = [entry] if entry else []
        return bundle

    def test_mapped_generated_missing_proof_named(self):
        result = verify_successor_proof(self.mapped_bundle(None))
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertTrue(
            any(MAPPED in r and "mapped generated" in r
                for r in result["reasons"]),
            result["reasons"],
        )

    def test_mapped_generated_source_proof_passes(self):
        entry = {
            "path": MAPPED, "kind": "generated-source-proof",
            "generator": GENERATOR,
            "inputs": [{
                "path": GENERATOR, "old_blob": "genblob",
                "absorbed_blob": "genblob", "via": "absorbed",
            }, {
                "path": "archive", "old_blob": "",
                "absorbed_blob": "", "via": "untouched-by-old",
            }],
            "evidence": "generator proven; 1 old-delta hunk generated",
            "successor_pr": 8248,
        }
        result = verify_successor_proof(self.mapped_bundle(entry))
        self.assertTrue(result["safe_to_close"], result["message"])

    def test_mapped_generated_wrong_generator_fails(self):
        entry = {
            "path": MAPPED, "kind": "generated-source-proof",
            "generator": "scripts/generate/other.mjs",
            "inputs": [{
                "path": "scripts/generate/other.mjs",
                "old_blob": "genblob", "absorbed_blob": "genblob",
                "via": "absorbed",
            }],
            "evidence": "generator proven; 1 old-delta hunk generated",
        }
        result = verify_successor_proof(self.mapped_bundle(entry))
        self.assertFalse(result["safe_to_close"], result["message"])

    def test_mapped_generated_artifact_evolved_fails(self):
        entry = {
            "path": MAPPED, "kind": "successor-evolved",
            "successor_prs": [8248],
            "hunks_total": 1, "hunks_covered": 1,
            "delta_lines_total": 1, "delta_lines_covered": 1,
            "evidence": "old-delta hunk covered in artifact",
        }
        result = verify_successor_proof(self.mapped_bundle(entry))
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertTrue(
            any("mapped generated" in r for r in result["reasons"]),
            result["reasons"],
        )

    def test_unmapped_generated_discard_record_fails_named(self):
        bundle = base_bundle()
        bundle["old_files"] = ["src/generated/foo.ts"]
        bundle["successor_files"] = []
        bundle["absorption"] = [{
            "path": "src/generated/foo.ts",
            "kind": "obsolete-generated", "record_id": "abc123",
            "evidence": "generated obsolete record",
        }]
        bundle["generated_obsolete"] = [{
            "path": "src/generated/foo.ts", "record_id": "abc123",
            "facts": {"sensitive": False},
        }]
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])
        self.assertTrue(any("src/generated/foo.ts" in r for r in result["reasons"]), result["reasons"])

    def test_unmapped_generated_header_proof_passes(self):
        bundle = base_bundle()
        bundle["old_files"] = ["src/generated/foo.ts"]
        bundle["successor_files"] = ["src/generated/foo.ts"]
        bundle["absorption"] = [{
            "path": "src/generated/foo.ts",
            "kind": "generated-evolved", "successor_prs": [8248],
            "hunks_total": 1, "hunks_covered": 1,
            "delta_lines_total": 1, "delta_lines_covered": 1,
            "evidence": "generator scripts/generate/foo.mjs blob "
                        "absorbed; 1 old-delta hunk generated",
        }]
        bundle["old_delta"] = [{
            "path": "src/generated/foo.ts", "hunks_total": 1,
            "delta_lines_total": 1,
        }]
        result = verify_successor_proof(bundle)
        self.assertTrue(result["safe_to_close"], result["message"])

    # #8964 replay B (proof side): a config-declared predecessor of
    # the mapped generator is accepted; any other generator, and a
    # file input claimed untouched with no absorbed blob (removed),
    # fail closed.
    GEN_TEST = ("tests/supra/supraops/component/"
                "ci-integration.generated.contract.small.i2.test.ts")
    CURRENT_GEN = ("src/supra/suprakit/generators/operations/"
                   "generate-operations.mjs")
    PRED_GEN = "scripts/generate/operations/generate-operations.mjs"

    def gen_test_bundle(self, generator, inputs):
        bundle = base_bundle()
        bundle["old_files"] = [self.GEN_TEST]
        bundle["successor_files"] = [self.GEN_TEST]
        bundle["absorption"] = [{
            "path": self.GEN_TEST, "kind": "generated-source-proof",
            "generator": generator, "inputs": inputs,
            "evidence": "generator proven; 1 old-delta hunk generated",
            "successor_pr": 8248,
        }]
        return bundle

    def test_predecessor_generator_proof_passes(self):
        bundle = self.gen_test_bundle(self.PRED_GEN, [{
            "path": self.PRED_GEN, "old_blob": "genblob",
            "absorbed_blob": "genblob", "via": "absorbed",
        }])
        result = verify_successor_proof(bundle)
        self.assertTrue(result["safe_to_close"], result["message"])

    def test_current_generator_proof_passes(self):
        bundle = self.gen_test_bundle(self.CURRENT_GEN, [{
            "path": self.CURRENT_GEN, "old_blob": "genblob",
            "absorbed_blob": "genother", "via": "untouched-by-old",
        }])
        result = verify_successor_proof(bundle)
        self.assertTrue(result["safe_to_close"], result["message"])

    def test_wrong_generator_for_mapped_test_fails(self):
        bundle = self.gen_test_bundle(GENERATOR, [{
            "path": GENERATOR, "old_blob": "genblob",
            "absorbed_blob": "genblob", "via": "absorbed",
        }])
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])

    def test_predecessor_input_under_current_generator_fails(self):
        bundle = self.gen_test_bundle(self.CURRENT_GEN, [{
            "path": self.PRED_GEN, "old_blob": "genblob",
            "absorbed_blob": "genblob", "via": "absorbed",
        }])
        result = verify_successor_proof(bundle)
        self.assertFalse(result["safe_to_close"], result["message"])

    def test_file_input_untouched_without_absorbed_blob_fails(self):
        entry = {
            "path": MAPPED, "kind": "generated-source-proof",
            "generator": GENERATOR,
            "inputs": [{
                "path": GENERATOR, "old_blob": "genblob",
                "absorbed_blob": "", "via": "untouched-by-old",
            }, {
                "path": "archive", "old_blob": "",
                "absorbed_blob": "", "via": "untouched-by-old",
            }],
            "evidence": "generator proven; 1 old-delta hunk generated",
            "successor_pr": 8248,
        }
        result = verify_successor_proof(self.mapped_bundle(entry))
        self.assertFalse(result["safe_to_close"], result["message"])

    def test_file_input_untouched_with_absorbed_blob_passes(self):
        entry = {
            "path": MAPPED, "kind": "generated-source-proof",
            "generator": GENERATOR,
            "inputs": [{
                "path": GENERATOR, "old_blob": "genblob",
                "absorbed_blob": "genother", "via": "untouched-by-old",
            }, {
                "path": "archive", "old_blob": "",
                "absorbed_blob": "", "via": "untouched-by-old",
            }],
            "evidence": "generator proven; 1 old-delta hunk generated",
            "successor_pr": 8248,
        }
        result = verify_successor_proof(self.mapped_bundle(entry))
        self.assertTrue(result["safe_to_close"], result["message"])



class SensitiveImportRewireTest(unittest.TestCase):
    """#8307: sensitive path, import-rewire absorbed, evidence wording
    contains 'absent' — structured kind decides, not substring."""

    PATH = "tests/sessions_runs_quota_2840.test.ts"

    def bundle(self, kind, evidence):
        bundle = base_bundle()
        bundle["old_files"] = [self.PATH]
        bundle["successor_files"] = [self.PATH]
        bundle["absorption"] = [{
            "path": self.PATH, "kind": kind, "evidence": evidence,
            "successor_pr": 8248, "absent_symbols": [],
            "hunks_total": 1, "hunks_covered": 1,
            "delta_lines_total": 2, "delta_lines_covered": 2,
        }]
        return bundle

    def test_import_rewire_absent_wording_passes(self):
        result = verify_successor_proof(self.bundle(
            "import-rewire",
            "import-rewire: all 1 old-delta hunk(s) exported identities "
            "imported in successor "
            "merge tree (old local usage absent or renamed)"))
        self.assertTrue(result["safe_to_close"], result["message"])

    def test_obsolete_import_sensitive_still_fails_closed(self):
        result = verify_successor_proof(self.bundle(
            "obsolete-import",
            "all 1 old-delta hunk(s) removed import stays absent in "
            "successor tree"))
        self.assertFalse(result["safe_to_close"])
        self.assertTrue(any("security/money" in r
                            for r in result["reasons"]),
                        result["reasons"])


if __name__ == "__main__":
    unittest.main()
