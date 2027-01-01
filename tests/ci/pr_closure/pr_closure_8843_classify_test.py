"""Planted classifier tests for #8843 gaps J5/E1/E2/E3 + evolved rewrap.

J5: same-site anchor and site must co-occur in ONE successor text;
    multiplicity is per-tree max, never summed across joint trees.
E1: import identity is the exported name; a rewire may rename the
    local alias only when the old local usage is absent/renamed.
E2: a multiline import/export block is one statement; trailing
    commas are optional; side-effect and export-star specifiers
    are judged as statements.
E3: a relative specifier that survives in the successor must
    resolve in the successor tree path set (optional tree_paths);
    unresolved is dangling FAIL; bare externals are allowed.
Evolved: a long added line rewrapped or extended (superset) in
    the successor is covered by normalized token containment;
    a changed token is not.

Run: python3 tests/ci/pr_closure/pr_closure_8843_classify_test.py
"""
import os
import sys
import unittest

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT, "scripts", "ci"))

from pr_closure.classify import generated_obsolete_record  # noqa: E402
from pr_closure.classify_delta import classify_delta  # noqa: E402


def patch(*lines):
    """lines carry their diff prefix: '+', '-', or ' ' context."""
    return "@@ -1,9 +1,9 @@\n" + "\n".join(lines) + "\n"


def classify(patch_text, merge_texts, base_text="", path="src/x.ts",
             **kwargs):
    if isinstance(merge_texts, str):
        merge_texts = [merge_texts]
    return classify_delta(
        path, patch_text, merge_texts, base_text, **kwargs
    )


class SameSiteOneTextTest(unittest.TestCase):
    PATCH = patch(
        " // invoice section anchor",
        "-const cfg = oldValue;",
        "+const cfg = newValue;",
    )

    def test_anchor_and_site_split_across_trees_fails(self):
        outcome = classify(self.PATCH, [
            "// invoice section anchor\nconst other = 1;\n",
            "const cfg = successorValue;\n",
        ])
        self.assertIsNone(outcome)

    def test_anchor_and_site_in_one_text_passes(self):
        outcome = classify(self.PATCH, [
            "// invoice section anchor\nconst other = 1;\n",
            "// invoice section anchor\nconst cfg = successorValue;\n",
        ])
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "successor-evolved")

    def test_anchor_not_adjacent_to_delta_fails(self):
        # Anchor separated from the changed line by another context
        # line does not prove the same site (#8112 CAIO negative).
        outcome = classify(
            patch(
                " export function run(",
                " const z = 1;",
                "-  cb: OldCb,",
                "+  cb: NewCb,",
            ),
            "export function run(\n  cb: NewerCb,\n",
        )
        self.assertIsNone(outcome)

    def test_removed_import_binding_still_used_is_evolved(self):
        # Multiplicity: removed generic binding line, local usage
        # survives -> successor-evolved, never obsolete-import.
        outcome = classify(
            patch(" import {", "-  Foo,", " } from './x';"),
            "import {\n} from './x';\nconst y = {\n  Foo,\n};\n",
            "import {\n  Foo,\n} from './x';\nconst y = {\n  Foo,\n};\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "successor-evolved")

    def test_anchor_without_site_anywhere_fails(self):
        outcome = classify(
            self.PATCH, "// invoice section anchor\nconst other = 1;\n"
        )
        self.assertIsNone(outcome)

    def test_two_copies_need_one_tree_with_two(self):
        outcome = classify(
            patch("+same line here", "+same line here"),
            ["same line here\n", "same line here\n"],
        )
        self.assertIsNone(outcome)
        outcome = classify(
            patch("+same line here", "+same line here"),
            ["same line here\nsame line here\n"],
        )
        self.assertIsNotNone(outcome)

    def test_bare_count_closing_site_not_joined_across_trees(self):
        outcome = classify(
            patch(" expect(totalCount", "+).toBe(3);"),
            ["expect(totalCount\n", "expect(otherCount).toBe(3);\n"],
        )
        self.assertIsNone(outcome)
        outcome = classify(
            patch(" expect(totalCount", "+).toBe(3);"),
            "expect(totalCount\n).toBe(4);\n",
        )
        self.assertIsNotNone(outcome)


class ImportAliasIdentityTest(unittest.TestCase):
    PATCH = patch("+import { foo as bar } from './old';")

    def test_rewire_exported_under_any_alias(self):
        outcome = classify(
            self.PATCH,
            "import { foo as baz } from './new';\nconst x = baz();\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")
        self.assertEqual(outcome["absent_symbols"], [])

    def test_rewire_alias_but_old_usage_remains_fails(self):
        outcome = classify(
            self.PATCH,
            "import { foo as baz } from './new';\nconst x = bar();\n",
        )
        self.assertIsNone(outcome)

    def test_same_local_different_exported_fails(self):
        outcome = classify(
            self.PATCH,
            "import { other as bar } from './new';\nconst x = bar();\n",
        )
        self.assertIsNone(outcome)

    def test_absent_exported_and_local_is_obsolete(self):
        outcome = classify(self.PATCH, "const x = 1;\n")
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "obsolete-import")
        self.assertIn("foo", outcome["absent_symbols"])

    def test_absent_exported_but_local_used_fails(self):
        outcome = classify(self.PATCH, "const x = bar();\n")
        self.assertIsNone(outcome)

    def test_default_alias_same_specifier_rewires(self):
        outcome = classify(
            patch("+import Foo from './foo';"),
            "import Bar from './foo';\nconst x = Bar();\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")

    def test_default_same_local_different_specifier_fails(self):
        outcome = classify(
            patch("+import Foo from './foo';"),
            "import Foo from './other';\nconst x = Foo();\n",
        )
        self.assertIsNone(outcome)

    def test_namespace_alias_same_specifier_rewires(self):
        outcome = classify(
            patch("+import * as ns from './foo';"),
            "import * as lib from './foo';\nconst x = lib.go();\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")

    def test_export_from_alias_rewire_and_wrong_exported(self):
        added = patch("+export { foo as bar } from './old';")
        outcome = classify(added, "export { foo as baz } from './new';\n")
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")
        outcome = classify(added, "export { other as bar } from './new';\n")
        self.assertIsNone(outcome)

    def test_renamed_usage_line_covered_in_mixed_delta(self):
        outcome = classify(
            patch(
                "+import { foo as bar } from './old';",
                "+const value = bar(inputValue);",
            ),
            "import { foo as baz } from './new';\n"
            "const value = baz(inputValue);\n",
        )
        self.assertIsNotNone(outcome)
        outcome = classify(
            patch(
                "+import { foo as bar } from './old';",
                "+const value = bar(inputValue);",
            ),
            "import { foo as baz } from './new';\n"
            "const value = baz(otherValue);\n",
        )
        self.assertIsNone(outcome)


class MultilineStatementTest(unittest.TestCase):
    def test_multiline_block_one_statement_single_line_successor(self):
        outcome = classify(
            patch(
                "+import {",
                "+  foo,",
                "+  bar",
                "+} from './x';",
            ),
            "import { bar, foo } from './x';\nuse(foo, bar);\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")
        self.assertEqual(outcome["delta_lines_total"], 4)

    def test_multiline_successor_trailing_comma_optional(self):
        outcome = classify(
            patch("+import { foo, bar } from './x';"),
            "import {\n  foo,\n  bar\n} from './x';\nuse(foo, bar);\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")

    def test_symbol_added_in_block_without_trailing_comma(self):
        added = patch(
            " import {",
            "   foo,",
            "+  bar",
            " } from './x';",
        )
        outcome = classify(
            added, "import { foo, bar } from './x';\nuse(foo, bar);\n"
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")
        outcome = classify(
            added, "import { foo } from './x';\nuse(foo, bar);\n"
        )
        self.assertIsNone(outcome)
        outcome = classify(added, "import { foo } from './x';\nuse(foo);\n")
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "obsolete-import")
        self.assertIn("bar", outcome["absent_symbols"])

    def test_specifier_only_change_context_alias_no_trailing_comma(self):
        outcome = classify(
            patch(
                " import {",
                "   foo as bar,",
                "   baz",
                "-} from './old';",
                "+} from './new';",
            ),
            "import { foo as qux, baz } from './new';\nuse(qux, baz);\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")

    def test_multiline_export_block(self):
        outcome = classify(
            patch(
                "+export {",
                "+  foo,",
                "+  bar,",
                "+} from './x';",
            ),
            "export { foo, bar } from './x';\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")

    def test_side_effect_present_and_absent(self):
        added = patch("+import './setup';")
        outcome = classify(added, 'import "./setup"\nconst x = 1;\n')
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")
        outcome = classify(added, "const x = 1;\n")
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "obsolete-import")
        self.assertIn("./setup", outcome["absent_symbols"])

    def test_export_star_present_absent_and_ns_alias(self):
        added = patch("+export * from './all';")
        outcome = classify(added, 'export * from "./all";\n')
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")
        outcome = classify(added, "const x = 1;\n")
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "obsolete-import")
        outcome = classify(
            patch("+export * as ns from './all';"),
            "export * as lib from './all';\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")


class SpecifierResolutionTest(unittest.TestCase):
    def test_relative_specifier_resolves_variants(self):
        cases = [
            ("./foo", {"src/x.ts", "src/foo.ts"}),
            ("./foo.js", {"src/x.ts", "src/foo.ts"}),
            ("./dir", {"src/x.ts", "src/dir/index.tsx"}),
            ("../lib/foo", {"src/x.ts", "lib/foo.ts"}),
            ("./foo.json", {"src/x.ts", "src/foo.json"}),
        ]
        for specifier, tree_paths in cases:
            with self.subTest(specifier=specifier):
                outcome = classify(
                    patch(f"+import {{ foo }} from '{specifier}';"),
                    f"import {{ foo }} from '{specifier}';\nuse(foo);\n",
                    tree_paths=tree_paths,
                )
                self.assertIsNotNone(outcome)

    def test_unresolved_relative_is_dangling_fail(self):
        outcome = classify(
            patch("+import { foo } from './missing';"),
            "import { foo } from './missing';\nuse(foo);\n",
            tree_paths={"src/x.ts"},
        )
        self.assertIsNone(outcome)

    def test_rewire_to_unresolved_relative_fails(self):
        added = patch("+import { foo } from './old';")
        merge = "import { foo } from './missing';\nuse(foo);\n"
        self.assertIsNone(
            classify(added, merge, tree_paths={"src/x.ts", "src/old.ts"})
        )
        self.assertIsNotNone(
            classify(
                added, merge, tree_paths={"src/x.ts", "src/missing.ts"}
            )
        )

    def test_bare_external_allowed_without_config(self):
        for specifier in ("some-package", "@scope/pkg", "node:fs"):
            with self.subTest(specifier=specifier):
                outcome = classify(
                    patch(f"+import {{ foo }} from '{specifier}';"),
                    f"import {{ foo }} from '{specifier}';\nuse(foo);\n",
                    tree_paths=set(),
                )
                self.assertIsNotNone(outcome)

    def test_no_tree_paths_is_backward_compatible(self):
        outcome = classify(
            patch("+import { foo } from './missing';"),
            "import { foo } from './missing';\nuse(foo);\n",
        )
        self.assertIsNotNone(outcome)

    def test_side_effect_and_export_star_unresolved_fail(self):
        self.assertIsNone(classify(
            patch("+import './setup';"),
            "import './setup';\n",
            tree_paths={"src/x.ts"},
        ))
        self.assertIsNone(classify(
            patch("+export * from './all';"),
            "export * from './all';\n",
            tree_paths={"src/x.ts"},
        ))

    def test_absent_import_specifier_need_not_resolve(self):
        outcome = classify(
            patch("+import { foo } from './missing';"),
            "const x = 1;\n",
            tree_paths={"src/x.ts"},
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "obsolete-import")

    def test_per_tree_path_sets_align_with_merge_texts(self):
        added = patch("+import { foo } from './foo';")
        merge_texts = ["const x = 1;\n", "import { foo } from './foo';\nuse(foo);\n"]
        outcome = classify(
            added, merge_texts,
            tree_paths=[{"src/x.ts"}, {"src/x.ts", "src/foo.ts"}],
        )
        self.assertIsNotNone(outcome)
        outcome = classify(
            added, merge_texts,
            tree_paths=[{"src/x.ts", "src/foo.ts"}, {"src/x.ts"}],
        )
        self.assertIsNone(outcome)


LONG = (
    "const total = computeInvoiceTotal(items, taxRate, "
    "discountRate, currencyCode);"
)
REWRAPPED = (
    "const total = computeInvoiceTotal(\n"
    "  items,\n  taxRate,\n  discountRate,\n  currencyCode,\n);\n"
)


class EvolvedRewrapSupersetTest(unittest.TestCase):
    def test_rewrapped_long_line_covered(self):
        outcome = classify(patch(f"+{LONG}"), REWRAPPED)
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "successor-evolved")

    def test_superset_long_line_covered(self):
        outcome = classify(
            patch(f"+{LONG}"),
            "const total = computeInvoiceTotal(items, taxRate, "
            "discountRate, currencyCode, roundingMode);\n",
        )
        self.assertIsNotNone(outcome)

    def test_superset_object_covered(self):
        outcome = classify(
            patch(
                "+const config = { retries: 3, timeoutMs: 5000, "
                "endpoint: primaryEndpoint, region: defaultRegion };"
            ),
            "const config = {\n  retries: 3,\n  timeoutMs: 5000,\n"
            "  endpoint: primaryEndpoint,\n  region: defaultRegion,\n"
            "  verbose: true,\n};\n",
        )
        self.assertIsNotNone(outcome)

    def test_formatting_spacing_covered(self):
        outcome = classify(
            patch("+const x={alpha:1,beta:2,gamma:3,delta:4,epsilon:5};"),
            "const x = {\n  alpha: 1, beta: 2,\n  gamma: 3,\n"
            "  delta: 4, epsilon: 5,\n};\n",
        )
        self.assertIsNotNone(outcome)

    def test_changed_token_in_rewrap_fails(self):
        outcome = classify(
            patch(
                "+const total = computeInvoiceTotal(items, taxRate, "
                "0.2, currencyCode);"
            ),
            "const total = computeInvoiceTotal(\n  items,\n  taxRate,\n"
            "  0.25,\n  currencyCode,\n);\n",
        )
        self.assertIsNone(outcome)

    def test_changed_token_in_superset_fails(self):
        outcome = classify(
            patch(f"+{LONG}"),
            "const total = computeInvoiceTotal(items, taxRate, "
            "discountRatio, currencyCode, roundingMode);\n",
        )
        self.assertIsNone(outcome)

    def test_short_generic_line_containment_not_enough(self):
        outcome = classify(patch("+foo(a, b);"), "foo(a, b, c);\n")
        self.assertIsNone(outcome)

    def test_token_containment_not_joined_across_trees(self):
        outcome = classify(
            patch(f"+{LONG}"),
            [
                "const total = computeInvoiceTotal(items, taxRate,\n",
                "discountRate, currencyCode);\n",
            ],
        )
        self.assertIsNone(outcome)

    def test_rewrap_multiplicity_per_tree(self):
        added = patch(f"+{LONG}", f"+{LONG}")
        self.assertIsNone(classify(added, REWRAPPED))
        self.assertIsNotNone(classify(added, REWRAPPED + REWRAPPED))

    def test_removed_line_still_present_rewrapped_fails(self):
        replacement = (
            "const total = computeOtherTotal(items, taxRate, "
            "discountRate, currencyCode);"
        )
        outcome = classify(
            patch(f"-{LONG}", f"+{replacement}"),
            REWRAPPED + replacement + "\n",
            base_text=LONG + "\n",
        )
        self.assertIsNone(outcome)
        outcome = classify(
            patch(f"-{LONG}", f"+{replacement}"),
            replacement + "\n",
            base_text=LONG + "\n",
        )
        self.assertIsNotNone(outcome)


class DeprecatedArchiveResolutionTest(unittest.TestCase):
    # #8964 replay A1: a path-mirrored deprecated archive file keeps
    # its original relative imports; resolution is judged from the
    # original location, but the target must still exist in the
    # successor tree. Live and non-deprecated archive paths are
    # judged from their actual location, unchanged.
    PATH = ("archive/tests/playwright_route_universe_8168"
            ".test.deprecated.ts")
    IMPORT = ('import { loadCiConfig, selectRoutes } from '
              '"../scripts/ci/playwright-route-universe.mjs";')
    ASSERT = ("expect(selectRoutes(routeUniverse, ciConfig).needed)"
              ".toBe(true);")
    SUCCESSOR = (
        IMPORT + "\n"
        "expect(selectRoutes(routeUniverse, ciConfig).needed)\n"
        "  .toBe(true);\n"
    )
    TREE = {PATH, "scripts/ci/playwright-route-universe.mjs"}

    def outcome(self, successor, tree=None, path=None):
        return classify(
            patch(f"+{self.IMPORT}", f"+{self.ASSERT}"),
            successor, path=path or self.PATH,
            tree_paths=self.TREE if tree is None else tree,
        )

    def test_mirror_mapping(self):
        from pr_closure.classify import deprecated_archive_mirror

        cases = {
            self.PATH: "tests/playwright_route_universe_8168.test.ts",
            "archive/b.deprecated.mjs": "b.mjs",
            "tests/b.test.ts": "tests/b.test.ts",
            "archive/tests/b.test.ts": "archive/tests/b.test.ts",
            "archive/b.deprecated": "archive/b.deprecated",
            "src/archive/b.deprecated.ts": "src/archive/b.deprecated.ts",
        }
        for path, expected in cases.items():
            with self.subTest(path=path):
                self.assertEqual(deprecated_archive_mirror(path), expected)

    def test_deprecated_archive_import_resolves_from_original(self):
        outcome = self.outcome(self.SUCCESSOR)
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "successor-evolved")

    def test_assertion_changed_or_removed_still_fails(self):
        changed = self.SUCCESSOR.replace(".toBe(true)", ".toBe(false)")
        self.assertIsNone(self.outcome(changed))
        removed = self.IMPORT + "\nconst other = 1;\n"
        self.assertIsNone(self.outcome(removed))

    def test_specifier_resolving_neither_location_fails(self):
        # Target absent from the successor tree entirely.
        self.assertIsNone(self.outcome(self.SUCCESSOR, tree={self.PATH}))
        # Successor specifier points at a missing module.
        missing = self.SUCCESSOR.replace(
            "playwright-route-universe.mjs", "missing-module.mjs")
        self.assertIsNone(self.outcome(missing))

    def test_live_path_dangling_unchanged(self):
        live = "tests/playwright_route_universe_8168.test.ts"
        self.assertIsNone(self.outcome(
            self.SUCCESSOR, tree={live}, path=live))
        self.assertIsNotNone(self.outcome(
            self.SUCCESSOR,
            tree={live, "scripts/ci/playwright-route-universe.mjs"},
            path=live))

    def test_non_deprecated_archive_dangling_unchanged(self):
        archived = "archive/tests/playwright_route_universe_8168.test.ts"
        self.assertIsNone(self.outcome(
            self.SUCCESSOR,
            tree={archived, "scripts/ci/playwright-route-universe.mjs"},
            path=archived))


def json_entry(key, value):
    return f'"{key}": "{value}",'


GEN_VALUE = ("node scripts/generate/operations.mjs && "
             "node scripts/generate/catalog.mjs --check && "
             "node scripts/generate/contracts.mjs")
GEN_SUPERSET = GEN_VALUE + " && node scripts/generate/proof.mjs"


class JsonEntrySupersetTest(unittest.TestCase):
    # #8964 replay A2: package.json gen/gen:all/gen:check evolved to
    # a strict command superset. The census key excludes ':', and a
    # quoted script is one token, so neither census nor token
    # containment can cover it; a long JSON string entry is covered
    # only by the same key in one successor text whose commands are
    # an exact-token, same-operator, in-order superset.
    def outcome(self, successor, added=None, **kwargs):
        added = added or json_entry("gen:all", GEN_VALUE)
        lines = added if isinstance(added, list) else [added]
        return classify(
            patch(*[f"+{line}" for line in lines]), successor,
            path="package.json", **kwargs)

    def test_superset_extra_appended_or_inserted_passes(self):
        for value in (
            GEN_SUPERSET,
            GEN_VALUE.replace(
                " && node scripts/generate/catalog.mjs",
                " && node scripts/generate/extra.mjs"
                " && node scripts/generate/catalog.mjs"),
            "node scripts/generate/first.mjs && " + GEN_VALUE,
        ):
            with self.subTest(value=value):
                self.assertIsNotNone(self.outcome(
                    json_entry("gen:all", value) + "\n"))

    def test_superset_operators_preserved_passes(self):
        added = json_entry(
            "gen:all",
            "node scripts/generate/a.mjs || "
            "node scripts/generate/b.mjs --check; "
            "node scripts/generate/c.mjs")
        successor = json_entry(
            "gen:all",
            "node scripts/generate/a.mjs || "
            "node scripts/generate/b.mjs --check; "
            "node scripts/generate/c.mjs && "
            "node scripts/generate/d.mjs") + "\n"
        self.assertIsNotNone(self.outcome(successor, added=added))

    def test_exact_entry_still_passes(self):
        self.assertIsNotNone(self.outcome(
            json_entry("gen:all", GEN_VALUE) + "\n"))

    def test_command_removed_changed_or_flag_dropped_fails(self):
        cases = [
            # command removed
            "node scripts/generate/operations.mjs && "
            "node scripts/generate/contracts.mjs",
            # changed token
            GEN_SUPERSET.replace("catalog.mjs", "catalog-v2.mjs"),
            # dropped flag
            GEN_SUPERSET.replace(" --check", ""),
            # reordered commands
            "node scripts/generate/catalog.mjs --check && "
            "node scripts/generate/operations.mjs && "
            "node scripts/generate/contracts.mjs && "
            "node scripts/generate/proof.mjs",
            # operator changed
            GEN_SUPERSET.replace(
                "operations.mjs &&", "operations.mjs ||", 1),
        ]
        for value in cases:
            with self.subTest(value=value):
                self.assertIsNone(self.outcome(
                    json_entry("gen:all", value) + "\n"))

    def test_key_renamed_fails(self):
        self.assertIsNone(self.outcome(
            json_entry("gen:everything", GEN_SUPERSET) + "\n"))

    def test_gen_only_changed_value_no_census_fallthrough(self):
        # "gen" alone is census-eligible; a long entry whose commands
        # changed must fail, never pass on the key alone.
        added = json_entry("gen", GEN_VALUE)
        successor = json_entry(
            "gen",
            "node scripts/generate/operations.mjs && "
            "node scripts/generate/changed.mjs") + "\n"
        self.assertIsNone(self.outcome(successor, added=added))
        self.assertIsNotNone(self.outcome(
            json_entry("gen", GEN_SUPERSET) + "\n", added=added))

    def test_short_entry_not_superset_covered(self):
        added = json_entry("gen:all", "node a.mjs && node b.mjs")
        successor = json_entry(
            "gen:all", "node a.mjs && node b.mjs && node c.mjs") + "\n"
        self.assertIsNone(self.outcome(successor, added=added))

    def test_split_across_entries_or_texts_fails(self):
        split_entries = (
            json_entry(
                "gen:all",
                "node scripts/generate/operations.mjs && "
                "node scripts/generate/catalog.mjs --check") + "\n"
            + json_entry(
                "gen:all",
                "node scripts/generate/contracts.mjs && "
                "node scripts/generate/proof.mjs") + "\n")
        self.assertIsNone(self.outcome(split_entries))
        # Commands split across two successor texts never join.
        self.assertIsNone(self.outcome([
            json_entry(
                "gen:all",
                "node scripts/generate/operations.mjs && "
                "node scripts/generate/catalog.mjs --check") + "\n",
            json_entry(
                "gen:all",
                "node scripts/generate/contracts.mjs && "
                "node scripts/generate/proof.mjs") + "\n",
        ]))

    def test_multiplicity_per_text(self):
        added = [json_entry("gen:all", GEN_VALUE)] * 2
        one = json_entry("gen:all", GEN_SUPERSET) + "\n"
        self.assertIsNone(self.outcome(one, added=added))
        # One copy in each of two texts is not two in one text.
        self.assertIsNone(self.outcome([one, one], added=added))
        self.assertIsNotNone(self.outcome(one + one, added=added))

    def test_removed_line_judging_unchanged(self):
        # Removed old "gen" line: census/absent judging as before;
        # the added superset entry is what must prove itself.
        outcome = classify(
            patch(
                "-" + json_entry(
                    "gen", "node scripts/generate/old.mjs && "
                    "node scripts/generate/older.mjs --check"),
                "+" + json_entry("gen", GEN_VALUE),
            ),
            json_entry("gen", GEN_SUPERSET) + "\n",
            path="package.json",
        )
        self.assertIsNotNone(outcome)

    def test_superset_count_unit(self):
        from pr_closure.classify_tokens import (
            json_entry_superset_count,
        )

        line = json_entry("gen:all", GEN_VALUE)
        superset = json_entry("gen:all", GEN_SUPERSET) + "\n"
        self.assertEqual(
            json_entry_superset_count([superset], line), 1)
        self.assertEqual(
            json_entry_superset_count([superset + superset], line), 2)
        self.assertEqual(
            json_entry_superset_count([superset, superset], line), 1)
        self.assertEqual(json_entry_superset_count(
            [json_entry("gen:all", "node a.mjs && node b.mjs")],
            json_entry("gen:all", "node a.mjs")), 0)


class AdversarialClassifierTest(unittest.TestCase):
    def test_commented_out_import_is_not_rewire(self):
        outcome = classify(
            patch("+import { foo as bar } from './old';"),
            "// import { foo as baz } from './new';\nconst x = 1;\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "obsolete-import")

    def test_require_destructuring_alias_identity(self):
        outcome = classify(
            patch("+const { foo: bar } = require('./old');"),
            "const { foo: baz } = require('./new');\nconst x = baz();\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")
        outcome = classify(
            patch("+const { foo: bar } = require('./old');"),
            "const { other: bar } = require('./new');\nconst x = bar();\n",
        )
        self.assertIsNone(outcome)

    def test_export_default_as_alias_rewire(self):
        outcome = classify(
            patch("+export { default as bar } from './old';"),
            "export { default as baz } from './new';\n",
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")

    def test_token_containment_ignores_comments_and_negation(self):
        outcome = classify(patch(f"+{LONG}"), f"// {LONG}\nconst x = 1;\n")
        self.assertIsNone(outcome)
        outcome = classify(
            patch(
                "+const enabled = featureFlag && userIsAdmin "
                "&& regionAllowed;"
            ),
            "const enabled = !featureFlag && userIsAdmin "
            "&& regionAllowed;\n",
        )
        self.assertIsNone(outcome)

    def test_side_effect_present_via_named_import_same_specifier(self):
        outcome = classify(
            patch("+import './setup';"),
            "import { ready } from './setup';\nuse(ready);\n",
            tree_paths={"src/x.ts", "src/setup.ts"},
        )
        self.assertIsNotNone(outcome)
        self.assertEqual(outcome["kind"], "import-rewire")


class GeneratedObsoleteRecordV2Test(unittest.TestCase):
    def record(self, facts, **over):
        kwargs = dict(
            old_head_sha="oldhead1234567",
            old_base_sha="oldbase1234567",
            successor_prs=[8248],
            merge_commits=["mergesha"],
        )
        kwargs.update(over)
        return generated_obsolete_record(8210, "src/a.ts", facts, **kwargs)

    def test_volatile_facts_same_id_facts_retained(self):
        first = self.record({
            "present_on_main": True,
            "present_in_successor_trees": False,
            "successor_touched_same_file": True,
            "delta_hunks": 3,
            "delta_lines": 9,
            "sensitive": False,
        })
        second = self.record({
            "present_on_main": False,
            "present_in_successor_trees": True,
            "successor_touched_same_file": False,
            "delta_hunks": 7,
            "delta_lines": 1,
            "sensitive": False,
        })
        self.assertTrue(first["record_id"].startswith("v2-"))
        self.assertEqual(first["record_id"], first["record_id_v2"])
        self.assertEqual(first["record_id"], second["record_id"])
        self.assertTrue(first["facts"]["present_on_main"])
        self.assertFalse(second["facts"]["present_on_main"])

    def test_head_or_successor_change_different_id(self):
        base = self.record({"sensitive": False})
        self.assertNotEqual(
            base["record_id"],
            self.record({"sensitive": False}, old_head_sha="otherhead")
            ["record_id"],
        )
        self.assertNotEqual(
            base["record_id"],
            self.record({"sensitive": False}, successor_prs=[9999])
            ["record_id"],
        )
        self.assertNotEqual(
            base["record_id"],
            self.record({"sensitive": False}, merge_commits=["other"])
            ["record_id"],
        )

    def test_backward_compatible_positional_call(self):
        record = generated_obsolete_record(
            8210, "src/a.ts", {"sensitive": True}
        )
        self.assertTrue(record["record_id"].startswith("v2-"))
        self.assertEqual(record["record_id"], record["record_id_v2"])
        self.assertTrue(record["sensitive"])


if __name__ == "__main__":
    unittest.main()
