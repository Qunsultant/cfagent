"""Planted bundle/staged/generated tests for pr-closure (#8843).

J4 joint-union mechanical candidates, J6 touch/main-absorbed
requirement, S1 staged installation, S2 sensitive workflow/docker
paths, G2 mapped/unmapped generated judgement, G3 header generator
rename/blob proof. Run:
python3 tests/ci/pr_closure/pr_closure_8843_bundle_test.py
"""
import os
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts", "ci"))

from pr_closure import bundle_evolved  # noqa: E402
from pr_closure.bundle_content import BundleContext, Successor  # noqa: E402
from pr_closure.bundle_mechanical import mechanical_evidence  # noqa: E402
from pr_closure.parsers import is_sensitive_path, staged_install_targets  # noqa: E402

PATCH2 = "@@ -1,1 +1,3 @@\n context line\n+alpha line\n+beta line\n"
DELETE_PATCH = "@@ -1,2 +1,1 @@\n context line\n-removed line\n"


def successor(pr, files=(), renames=(), text=""):
    return Successor(
        pr=pr, merged=True, merge_commit=f"merge{pr}",
        files=list(files), renames=list(renames),
        renames_unknown=False, text=text,
    )


class FakeCtx(BundleContext):
    """BundleContext with in-memory trees/texts (no git/gh)."""

    def __init__(self, successors, trees, texts, old_files=(),
                 main_sha="mainsha"):
        super().__init__(
            repo="Qunsultant/cfagent", old_pr=8549,
            old_files=list(old_files), old_comments=[],
            old_base_sha="basesha", old_head_sha="headsha",
            successors=successors, main_sha=main_sha,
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
    obsolete = mechanical_evidence(ctx, remaining, patches, absorption)
    return absorption, obsolete


class JointUnionMechanicalTest(unittest.TestCase):
    def test_archive_candidate_union_across_successors_actual(self):
        cand = "archive/src/a.ts"
        ctx = FakeCtx(
            [successor(101, [cand]), successor(102, [cand]),
             successor(103, [cand])],
            {"old-head": {"src/a.ts": "oldblob"}, "old-base": {},
             "101": {cand: "b1"}, "102": {cand: "b2"},
             "103": {cand: "b3"}, "main": {}},
            {("101", cand): "context line\nalpha line\n",
             ("102", cand): "context line\nbeta line\n",
             ("103", cand): "context line\nunrelated line\n",
             ("old-base", "src/a.ts"): "context line\n"},
        )
        absorption, _ = run_mechanical(ctx, ["src/a.ts"],
                                       {"src/a.ts": PATCH2})
        self.assertEqual(len(absorption), 1, absorption)
        entry = absorption[0]
        self.assertEqual(entry["kind"], "archived")
        self.assertEqual(entry["moved_to"], cand)
        # Actual contributors only: #103's text covers no old line.
        self.assertEqual(entry["successor_prs"], [101, 102])

    def test_moved_evolved_union_across_successors(self):
        cand = "src/new/a.ts"
        ctx = FakeCtx(
            [successor(101, [cand]), successor(102, [cand])],
            {"old-head": {"src/a.ts": "oldblob"}, "old-base": {},
             "101": {cand: "b1"}, "102": {cand: "b2"}, "main": {}},
            {("101", cand): "context line\nalpha line\n",
             ("102", cand): "context line\nbeta line\n",
             ("old-base", "src/a.ts"): "context line\n"},
        )
        absorption, _ = run_mechanical(ctx, ["src/a.ts"],
                                       {"src/a.ts": PATCH2})
        self.assertEqual(absorption[0]["kind"], "moved-evolved")
        self.assertEqual(absorption[0]["successor_prs"], [101, 102])


    def test_archive_identical_blob_unknown_text(self):
        cand = "archive/src/a.ts"
        ctx = FakeCtx(
            [successor(101, [cand])],
            {"old-head": {"src/a.ts": "oldblob"}, "old-base": {},
             "101": {cand: "oldblob"}, "main": {}},
            {("old-base", "src/a.ts"): "context line\n"},
        )
        # No text entry for the candidate: content unknown (None),
        # blob identity alone must still prove archived.
        absorption, _ = run_mechanical(ctx, ["src/a.ts"],
                                       {"src/a.ts": PATCH2})
        self.assertEqual(absorption[0]["kind"], "archived")
        self.assertEqual(absorption[0]["successor_prs"], [101])


class TouchRequirementTest(unittest.TestCase):
    def evolved(self, ctx, path="src/a.ts"):
        bundle_evolved.fetch_patches = lambda c: [
            {"filename": path, "patch": PATCH2,
             "previous_filename": None}
        ]
        return bundle_evolved.evolved_evidence(ctx, [path])

    def test_evolved_untouched_successor_no_evidence(self):
        ctx = FakeCtx(
            [successor(101, [])],
            {"old-head": {}, "old-base": {}, "101": {"src/a.ts": "b"},
             "main": {}},
            {("101", "src/a.ts"): "context line\nalpha line\nbeta line\n",
             ("old-base", "src/a.ts"): "context line\n"},
            old_files=["src/a.ts"],
        )
        absorption, old_delta, _ = self.evolved(ctx)
        self.assertEqual(absorption, [])
        self.assertEqual(old_delta[0]["path"], "src/a.ts")

    def test_evolved_contributing_touched_only(self):
        ctx = FakeCtx(
            [successor(101, ["src/a.ts"]), successor(102, [])],
            {"old-head": {}, "old-base": {},
             "101": {"src/a.ts": "b1"}, "102": {"src/a.ts": "b2"},
             "main": {}},
            {("101", "src/a.ts"): "context line\nalpha line\nbeta line\n",
             ("102", "src/a.ts"): "context line\nalpha line\nbeta line\n",
             ("old-base", "src/a.ts"): "context line\n"},
            old_files=["src/a.ts"],
        )
        absorption, _, _ = self.evolved(ctx)
        self.assertEqual(len(absorption), 1, absorption)
        self.assertEqual(absorption[0]["successor_prs"], [101])

    def deleted_ctx(self, successors, main_tree):
        return FakeCtx(
            successors,
            {"old-head": {}, "old-base": {"src/a.ts": "baseblob"},
             "101": {}, "102": {}, "main": main_tree},
            {("old-base", "src/a.ts"): "context line\nremoved line\n"},
        )

    def test_deleted_untouched_and_present_on_main_fails(self):
        ctx = self.deleted_ctx(
            [successor(101, []), successor(102, [])],
            {"src/a.ts": "mainblob"},
        )
        absorption, _ = run_mechanical(ctx, ["src/a.ts"],
                                       {"src/a.ts": DELETE_PATCH})
        self.assertNotIn("deleted", [e["kind"] for e in absorption])

    def test_deleted_touched_contributing_touched_only(self):
        ctx = self.deleted_ctx(
            [successor(101, ["src/a.ts"]), successor(102, [])],
            {"src/a.ts": "mainblob"},
        )
        absorption, _ = run_mechanical(ctx, ["src/a.ts"],
                                       {"src/a.ts": DELETE_PATCH})
        entry = [e for e in absorption if e["kind"] == "deleted"]
        self.assertEqual(len(entry), 1, absorption)
        self.assertEqual(entry[0]["successor_prs"], [101])

    def test_deleted_main_absorbed_no_successor_credit(self):
        ctx = self.deleted_ctx(
            [successor(101, []), successor(102, [])], {})
        absorption, _ = run_mechanical(ctx, ["src/a.ts"],
                                       {"src/a.ts": DELETE_PATCH})
        entry = [e for e in absorption if e["kind"] == "deleted"]
        self.assertEqual(len(entry), 1, absorption)
        self.assertEqual(entry[0]["successor_prs"], [])
        self.assertIn("main", entry[0]["evidence"])


class StagedInstallationTest(unittest.TestCase):
    def test_config_targets_narrow_no_blanket_tmp(self):
        self.assertEqual(
            staged_install_targets("tmp/ci-8548-docker-build.yml"),
            [".github/workflows/ci.yml"],
        )
        self.assertEqual(
            staged_install_targets("tmp/staged-quality-gates.json"),
            ["config/ci/quality-gates.json"],
        )
        self.assertEqual(staged_install_targets("tmp/random.txt"), [])
        self.assertEqual(staged_install_targets("tmp/notes.yml"), [])

    def test_docker_yml_installed_union_judged(self):
        staged = "tmp/ci-8548-docker-build.yml"
        target = ".github/workflows/ci.yml"
        decl = f"Installed: {staged} -> {target}"
        ctx = FakeCtx(
            [successor(101, [target], text=decl),
             successor(102, [target], text=decl),
             successor(103, [target], text=decl)],
            {"old-head": {staged: "oldblob"}, "old-base": {},
             "101": {target: "t1"}, "102": {target: "t2"},
             "103": {target: "t3"}, "main": {target: "t2"}},
            {("101", target): "context line\nalpha line\n",
             ("102", target): "context line\nbeta line\n",
             ("103", target): "context line\nunrelated line\n",
             ("old-base", staged): "context line\n"},
        )
        absorption, _ = run_mechanical(ctx, [staged], {staged: PATCH2})
        self.assertEqual(len(absorption), 1, absorption)
        entry = absorption[0]
        self.assertEqual(entry["kind"], "absorbed-by-installation")
        self.assertEqual(entry["moved_to"], target)
        self.assertEqual(entry["successor_prs"], [101, 102])
        self.assertEqual(entry["hunks_total"], entry["hunks_covered"])
        self.assertEqual(
            entry["delta_lines_total"], entry["delta_lines_covered"])
        self.assertIn("hunk", entry["evidence"])

    def test_quality_gates_staged_installed(self):
        staged = "tmp/staged-quality-gates.json"
        target = "config/ci/quality-gates.json"
        ctx = FakeCtx(
            [successor(101, [target])],
            {"old-head": {staged: "oldblob"}, "old-base": {},
             "101": {target: "t1"}, "main": {}},
            {("101", target): "context line\nalpha line\nbeta line\n",
             ("old-base", staged): "context line\n"},
        )
        absorption, _ = run_mechanical(ctx, [staged], {staged: PATCH2})
        self.assertEqual(absorption[0]["kind"], "absorbed-by-installation")
        self.assertEqual(absorption[0]["moved_to"], target)
        self.assertEqual(absorption[0]["successor_prs"], [101])

    def test_tmp_uncovered_and_undeclared_fails_closed(self):
        for staged in ("tmp/random.txt", "tmp/ci-8548-docker-build.yml"):
            ctx = FakeCtx(
                [successor(101, [".github/workflows/ci.yml"])],
                {"old-head": {staged: "oldblob"}, "old-base": {},
                 "101": {".github/workflows/ci.yml": "t1"}, "main": {}},
                {("101", ".github/workflows/ci.yml"): "context line\n",
                 ("old-base", staged): "context line\n"},
            )
            absorption, _ = run_mechanical(ctx, [staged],
                                           {staged: PATCH2})
            self.assertEqual(
                [e["kind"] for e in absorption], ["obsolete-generated"],
                (staged, absorption),
            )


class SensitivePathTest(unittest.TestCase):
    def test_workflow_dockerfile_compose_sensitive(self):
        for path in (".github/workflows/ci.yml", "Dockerfile",
                     "Dockerfile.hub", "docker/Dockerfile",
                     "docker-compose.yml", "compose.yaml",
                     "docker-compose.prod.yml"):
            self.assertTrue(is_sensitive_path(path), path)
        for path in ("src/compose.ts", "docs/docker.md",
                     "src/workflows/ci.ts"):
            self.assertFalse(is_sensitive_path(path), path)


MAPPED = "src/generated/supraone-proof.generated.json"
GENERATOR = "scripts/generate/generate-supraone-proof.mjs"


class GeneratedJudgementTest(unittest.TestCase):
    def mapped_ctx(self, old_files, succ_gen_blob="gennew",
                   old_gen="genold", base_gen="genbase"):
        return FakeCtx(
            [successor(101, [GENERATOR])],
            {"old-head": {MAPPED: "m1", GENERATOR: old_gen},
             "old-base": {GENERATOR: base_gen},
             "101": {GENERATOR: succ_gen_blob,
                     "archive/x.md": "archblob"}, "main": {}},
            {("old-base", MAPPED): "context line\n"},
            old_files=old_files,
        )

    def test_mapped_generated_evolved_inputs_judged(self):
        # Generator + source dir both touched by old PR: judged on
        # their own paths, generated proof records evolved inputs.
        ctx = self.mapped_ctx([MAPPED, GENERATOR, "archive/x.md"])
        absorption, _ = run_mechanical(ctx, [MAPPED], {MAPPED: PATCH2})
        self.assertEqual(len(absorption), 1, absorption)
        entry = absorption[0]
        self.assertEqual(entry["kind"], "generated-source-proof")
        vias = {i["path"]: i["via"] for i in entry["inputs"]}
        self.assertEqual(vias[GENERATOR], "evolved-judged-separately")
        self.assertEqual(vias["archive"], "evolved-judged-separately")

    def test_mapped_generated_untouched_inputs(self):
        ctx = self.mapped_ctx([MAPPED], old_gen="genbase")
        absorption, _ = run_mechanical(ctx, [MAPPED], {MAPPED: PATCH2})
        self.assertEqual(absorption[0]["kind"], "generated-source-proof")
        vias = {i["path"]: i["via"] for i in absorption[0]["inputs"]}
        self.assertEqual(vias[GENERATOR], "untouched-by-old")
        self.assertEqual(vias["archive"], "untouched-by-old")

    def test_mapped_generated_unjudged_generator_fails(self):
        # Generator blob changed vs base, not absorbed, and the old
        # PR does not carry it for separate judgement: fail closed,
        # never allowance-skipped.
        ctx = self.mapped_ctx([MAPPED])
        absorption, _ = run_mechanical(ctx, [MAPPED], {MAPPED: PATCH2})
        self.assertEqual([e["kind"] for e in absorption],
                         ["obsolete-generated"])

    def test_mapped_generated_old_delta_not_allowance(self):
        ctx = FakeCtx(
            [successor(101, [MAPPED])],
            {"old-head": {}, "old-base": {}, "101": {MAPPED: "b"},
             "main": {}},
            {("101", MAPPED): "context line\nalpha line\nbeta line\n",
             ("old-base", MAPPED): "context line\n"},
            old_files=[MAPPED],
        )
        bundle_evolved.fetch_patches = lambda c: [
            {"filename": MAPPED, "patch": PATCH2,
             "previous_filename": None}
        ]
        absorption, old_delta, _ = bundle_evolved.evolved_evidence(
            ctx, [MAPPED])
        self.assertEqual([d["path"] for d in old_delta], [MAPPED])
        self.assertEqual(absorption, [])  # mechanical source proof owns it

    def unmapped_ctx(self, succ_tree, renames=(), old_gen="genold",
                     base_gen="genbase", path="src/generated/unmapped.ts",
                     gen="scripts/gen.mjs"):
        return FakeCtx(
            [successor(101, [], renames=renames)],
            {"old-head": {path: "m1", gen: old_gen},
             "old-base": {gen: base_gen},
             "101": succ_tree, "main": {}},
            {("old-head", path): f"// GENERATED by {gen}\nalpha line\n",
             ("old-base", path): "context line\n"},
            old_files=[path],
        )

    def test_unmapped_header_generator_blob_proof(self):
        path = "src/generated/unmapped.ts"
        ctx = self.unmapped_ctx({"scripts/gen.mjs": "genold"})
        absorption, _ = run_mechanical(ctx, [path], {path: PATCH2})
        self.assertEqual(absorption[0]["kind"], "generated-evolved")
        self.assertEqual(absorption[0]["successor_prs"], [101])
        self.assertIn("scripts/gen.mjs", absorption[0]["evidence"])

    def test_unmapped_header_presence_only_fails(self):
        path = "src/generated/unmapped.ts"
        ctx = self.unmapped_ctx({"scripts/gen.mjs": "different"})
        absorption, _ = run_mechanical(ctx, [path], {path: PATCH2})
        self.assertEqual([e["kind"] for e in absorption],
                         ["obsolete-generated"])

    def test_unmapped_header_generator_rename_resolution(self):
        path = "src/generated/unmapped.ts"
        ctx = self.unmapped_ctx(
            {"scripts/new-gen.mjs": "genold"},
            renames=[{"from": "scripts/gen.mjs",
                      "to": "scripts/new-gen.mjs"}],
        )
        absorption, _ = run_mechanical(ctx, [path], {path: PATCH2})
        self.assertEqual(absorption[0]["kind"], "generated-evolved")
        self.assertIn("scripts/new-gen.mjs", absorption[0]["evidence"])

    def test_unmapped_header_generator_removed_fails(self):
        # Untouched by old but absent from successor/main: removed
        # generator is never proven (presence tightening, #8964 B).
        path = "src/generated/unmapped.ts"
        ctx = self.unmapped_ctx({}, old_gen="genbase")
        absorption, _ = run_mechanical(ctx, [path], {path: PATCH2})
        self.assertEqual([e["kind"] for e in absorption],
                         ["obsolete-generated"])

    def test_sensitive_generated_header_route_excluded(self):
        path = ".github/workflows/x.generated.yml"
        ctx = self.unmapped_ctx(
            {"scripts/gen.mjs": "genold"}, path=path)
        absorption, _ = run_mechanical(ctx, [path], {path: PATCH2})
        self.assertNotIn("generated-evolved",
                         [e["kind"] for e in absorption])

    # #8964 replay B: the mapped generator for tests/**.generated.*
    # moved (scripts/generate/operations/... ->
    # src/supra/suprakit/generators/operations/...) after the old
    # PR; at the old head only the predecessor existed, blob
    # identical in old base/head and the successor tree.
    GEN_TEST = ("tests/supra/supraops/component/"
                "ci-integration.generated.contract.small.i2.test.ts")
    CURRENT_GEN = ("src/supra/suprakit/generators/operations/"
                   "generate-operations.mjs")
    PRED_GEN = "scripts/generate/operations/generate-operations.mjs"

    def gen_test_ctx(self, old_head, old_base, succ_tree,
                     old_files=None, main_tree=None):
        return FakeCtx(
            [successor(101, [self.GEN_TEST])],
            {"old-head": old_head, "old-base": old_base,
             "101": succ_tree, "main": main_tree or {}},
            {("old-base", self.GEN_TEST): "context line\n"},
            old_files=old_files or [self.GEN_TEST],
        )

    def gen_test_kinds(self, ctx):
        absorption, _ = run_mechanical(
            ctx, [self.GEN_TEST], {self.GEN_TEST: PATCH2})
        return absorption

    def test_predecessor_generator_absorbed(self):
        ctx = self.gen_test_ctx(
            {self.GEN_TEST: "m1", self.PRED_GEN: "genblob"},
            {self.PRED_GEN: "genblob"},
            {self.PRED_GEN: "genblob", self.GEN_TEST: "m2"},
        )
        absorption = self.gen_test_kinds(ctx)
        self.assertEqual(len(absorption), 1, absorption)
        entry = absorption[0]
        self.assertEqual(entry["kind"], "generated-source-proof")
        self.assertEqual(entry["generator"], self.PRED_GEN)
        self.assertIn(self.PRED_GEN, entry["evidence"])
        self.assertEqual(entry["inputs"][0]["path"], self.PRED_GEN)
        self.assertEqual(entry["inputs"][0]["via"], "absorbed")
        self.assertEqual(entry["successor_prs"], [101])

    def test_predecessor_absorbed_at_current_location(self):
        ctx = self.gen_test_ctx(
            {self.GEN_TEST: "m1", self.PRED_GEN: "gennew"},
            {self.PRED_GEN: "genbase"},
            {self.CURRENT_GEN: "gennew", self.GEN_TEST: "m2"},
        )
        entry = self.gen_test_kinds(ctx)[0]
        self.assertEqual(entry["kind"], "generated-source-proof")
        self.assertEqual(entry["generator"], self.PRED_GEN)
        self.assertEqual(entry["inputs"][0]["via"], "absorbed")
        self.assertEqual(entry["successor_prs"], [101])

    def test_predecessor_untouched_present_in_successor(self):
        ctx = self.gen_test_ctx(
            {self.GEN_TEST: "m1", self.PRED_GEN: "genblob"},
            {self.PRED_GEN: "genblob"},
            {self.CURRENT_GEN: "genother", self.GEN_TEST: "m2"},
        )
        entry = self.gen_test_kinds(ctx)[0]
        self.assertEqual(entry["kind"], "generated-source-proof")
        self.assertEqual(
            entry["inputs"][0]["via"], "untouched-by-old")
        self.assertEqual(
            entry["inputs"][0]["absorbed_blob"], "genother")

    def test_predecessor_evolved_judged_separately(self):
        ctx = self.gen_test_ctx(
            {self.GEN_TEST: "m1", self.PRED_GEN: "gennew"},
            {self.PRED_GEN: "genbase"},
            {self.PRED_GEN: "genother", self.GEN_TEST: "m2"},
            old_files=[self.GEN_TEST, self.PRED_GEN],
        )
        entry = self.gen_test_kinds(ctx)[0]
        self.assertEqual(entry["kind"], "generated-source-proof")
        self.assertEqual(
            entry["inputs"][0]["via"], "evolved-judged-separately")

    def test_generator_changed_unabsorbed_fails(self):
        ctx = self.gen_test_ctx(
            {self.GEN_TEST: "m1", self.PRED_GEN: "gennew"},
            {self.PRED_GEN: "genbase"},
            {self.PRED_GEN: "genother", self.GEN_TEST: "m2"},
        )
        self.assertEqual(
            [e["kind"] for e in self.gen_test_kinds(ctx)],
            ["obsolete-generated"])

    def test_predecessor_dodge_when_current_present_fails(self):
        # Current generator present (and changed) at old head: only
        # it is judged; a predecessor blob identical to the old
        # current blob in the successor cannot rescue it.
        ctx = self.gen_test_ctx(
            {self.GEN_TEST: "m1", self.CURRENT_GEN: "gennew",
             self.PRED_GEN: "genblob"},
            {self.CURRENT_GEN: "genbase", self.PRED_GEN: "genblob"},
            {self.PRED_GEN: "gennew", self.GEN_TEST: "m2"},
        )
        self.assertEqual(
            [e["kind"] for e in self.gen_test_kinds(ctx)],
            ["obsolete-generated"])

    def test_generator_removed_fails(self):
        # Untouched by old but absent from successor and main: the
        # generator file input was removed, never proven.
        for old_head, old_base in (
            ({self.GEN_TEST: "m1", self.CURRENT_GEN: "genblob"},
             {self.CURRENT_GEN: "genblob"}),
            ({self.GEN_TEST: "m1", self.PRED_GEN: "genblob"},
             {self.PRED_GEN: "genblob"}),
        ):
            ctx = self.gen_test_ctx(
                old_head, old_base, {self.GEN_TEST: "m2"})
            self.assertEqual(
                [e["kind"] for e in self.gen_test_kinds(ctx)],
                ["obsolete-generated"], old_head)

    def test_source_directory_removed_fails(self):
        # Mapped directory source "archive" absent from successor
        # and main trees: untouched-by-old no longer suffices.
        ctx = FakeCtx(
            [successor(101, [GENERATOR])],
            {"old-head": {MAPPED: "m1", GENERATOR: "genblob"},
             "old-base": {GENERATOR: "genblob"},
             "101": {GENERATOR: "genblob"}, "main": {}},
            {("old-base", MAPPED): "context line\n"},
            old_files=[MAPPED],
        )
        absorption, _ = run_mechanical(ctx, [MAPPED], {MAPPED: PATCH2})
        self.assertEqual([e["kind"] for e in absorption],
                         ["obsolete-generated"])

    def test_source_directory_present_on_main_passes(self):
        ctx = FakeCtx(
            [successor(101, [GENERATOR])],
            {"old-head": {MAPPED: "m1", GENERATOR: "genblob"},
             "old-base": {GENERATOR: "genblob"},
             "101": {GENERATOR: "genblob"},
             "main": {"archive/x.md": "archblob"}},
            {("old-base", MAPPED): "context line\n"},
            old_files=[MAPPED],
        )
        absorption, _ = run_mechanical(ctx, [MAPPED], {MAPPED: PATCH2})
        self.assertEqual(absorption[0]["kind"],
                         "generated-source-proof")



if __name__ == "__main__":
    unittest.main()
