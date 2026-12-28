#!/usr/bin/env node
/**
 * Build the body of a GitHub Release from the curated CHANGELOG.md.
 *
 * `deploy.yml` tags every successful deploy (`v0.1.<patch>`, issue #321) and
 * publishes one Release per tag. Before this script the Release body was
 * generated commit titles only, with a link to CHANGELOG.md appended after the
 * fact — so `/releases` never showed what actually changed for a user, and the
 * curated entries (features, fixes, migrations, known limitations) stayed in
 * the repo. Generated notes cannot carry that text: `gh release create` refuses
 * `--generate-notes` together with `--notes`/`--notes-file`.
 *
 * So the workflow asks GitHub for the generated commit list, hands it here, and
 * this script puts the curated section on top of it:
 *
 *     <curated section for the tag, else [Unreleased]>
 *     ---
 *     ### Commits
 *     <generated commit list>
 *     <link to CHANGELOG.md at the tag>
 *
 * Everything is a pure function of the inputs so tests/release_notes_script.test.ts
 * can pin the section matching, the ordering, the honest empty case, and the
 * length cap without a network call.
 *
 * Changelog fragments (issue #1801): a PR adds one file under
 * `changelog.d/` instead of touching CHANGELOG.md, so rebase merges no
 * longer collide on the shared file. This script reads that directory
 * by default when it exists and appends the fragment entries to the
 * curated body, above the generated commits. The release PR still
 * moves entries into a versioned section — see
 * scripts/ci/reporting/changelog.mjs, which folds fragments into the
 * versioned section and deletes them so the next release cannot
 * double-count.
 *
 * CLI:
 *   node scripts/ci/reporting/release-notes.mjs --tag v0.1.4
 *        [--changelog CHANGELOG.md] [--generated generated.md]
 *        [--fragments-dir changelog.d]
 *        [--repo owner/name] [--out notes.md]
 *
 * Exit codes: 0 whenever notes were produced (including "no curated section" —
 * a missing changelog entry must not block a deploy that already happened);
 * 2 on a usage error, so a broken invocation is visible instead of silent.
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

/** GitHub rejects release bodies over 125,000 characters; stay well clear. */
import { extractSection, normalizeVersion, readFragmentDir, renderFragments, tidy } from "./release-notes-sections.mjs";
export { extractSection, normalizeVersion, readFragmentDir, renderFragments } from "./release-notes-sections.mjs";

export const MAX_BODY_CHARS = 100_000;


// A line that is only a horizontal rule or an HTML comment closes a section.
// Per the HTML spec `<!--` opens a comment that runs to `-->` OR end of
// input, so an unterminated `<!-- oops` is still a complete comment line —
// the old `<!--.*-->` tag filter (CodeQL js/bad-tag-filter, #854) missed it
// and leaked raw comment text into release notes. The tempered match below
// consumes up to (never past) the first `-->` or end of line, so a comment
// followed by trailing text still does not terminate.

/** `v0.1.4` / `V0.1.4` / ` 0.1.4 ` all normalize to `0.1.4`. */
export function buildReleaseNotes({ changelog, tag, generated = "", repo = "", fragments = [] } = {}) {
  const curated = extractSection(changelog, tag);
  const fragmentBody = renderFragments(fragments);
  const curatedBlock = [curated?.body, fragmentBody].filter((part) => part).join("\n\n");
  const blocks = [];

  if (curatedBlock) {
    blocks.push({ text: curatedBlock });
  }

  const commits = tidy(String(generated ?? "").replace(/\r\n?/g, "\n"));
  if (commits) {
    // The rule only appears between two blocks; a lone commit list must not
    // open the body with a horizontal line.
    blocks.push({ text: `### Commits\n\n${commits}`, rule: blocks.length > 0 });
  }

  const slug = String(repo ?? "").trim();
  if (slug) {
    blocks.push({ text: `Curated changelog at this tag: https://github.com/${slug}/blob/${tag}/CHANGELOG.md` });
  }

  let body = "";
  for (const block of blocks) {
    if (!body) {
      body = block.text;
    } else {
      body += `${block.rule ? "\n\n---\n\n" : "\n\n"}${block.text}`;
    }
  }
  if (body.length > MAX_BODY_CHARS) {
    const cut = body.lastIndexOf("\n", MAX_BODY_CHARS);
    body = `${body.slice(0, cut > 0 ? cut : MAX_BODY_CHARS).trimEnd()}\n\n_…truncated; see CHANGELOG.md for the full history._`;
  }

  return { body, curated, hasGenerated: commits.length > 0, fragmentBody };
}

/** Parse `--flag value` pairs; unknown flags are a usage error. */
export function parseArgs(argv) {
  const known = new Set(["tag", "changelog", "generated", "repo", "out", "fragments-dir"]);
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (!flag.startsWith("--")) throw new Error(`unexpected argument: ${flag}`);
    const name = flag.slice(2);
    if (!known.has(name)) throw new Error(`unknown flag: ${flag}`);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(`missing value for ${flag}`);
    }
    args[name === "fragments-dir" ? "fragmentsDir" : name] = value;
    i += 1;
  }
  if (!args.tag) throw new Error("--tag is required");
  return args;
}

function readIfPossible(path, label) {
  if (!path) return "";
  try {
    return readFileSync(path, "utf-8");
  } catch (error) {
    // Notes must never be the reason a deploy that already shipped fails: a
    // missing file is reported and the body falls back to whatever is left.
    process.stderr.write(
      `::warning title=Release notes input missing::could not read ${label} at ${path}: ${error.message}\n`
    );
    return "";
  }
}

function main(argv) {
  let args;
  try {
    args = parseArgs(argv);
  } catch (error) {
    process.stderr.write(`release-notes: ${error.message}\n`);
    return 2;
  }

  const changelog = readIfPossible(args.changelog ?? join(REPO_ROOT, "CHANGELOG.md"), "changelog");
  const generated = readIfPossible(args.generated, "generated notes");
  const repo = args.repo ?? process.env.GITHUB_REPOSITORY ?? "";
  const { fragments, skipped } = readFragmentDir(args.fragmentsDir ?? join(REPO_ROOT, "changelog.d"));
  for (const item of skipped) {
    process.stderr.write(
      `::warning title=Changelog fragment skipped::${item.name}: ${item.reason}\n`
    );
  }

  const { body, curated, hasGenerated, fragmentBody } = buildReleaseNotes({
    changelog,
    tag: args.tag,
    generated,
    repo,
    fragments,
  });

  if (!curated && !fragmentBody) {
    process.stderr.write(
      `::warning title=Curated changelog missing::no [${normalizeVersion(args.tag)}] or [Unreleased] section found in ${
        args.changelog ?? "CHANGELOG.md"
      }; the release will carry generated notes only\n`
    );
  } else if (curated && curated.source === "unreleased") {
    process.stdout.write(
      `release-notes: no versioned section for ${args.tag}; using [Unreleased]\n`
    );
  }
  if (!hasGenerated) {
    process.stderr.write(
      "::warning title=Release notes without commit list::generated notes were empty\n"
    );
  }

  const out = body.endsWith("\n") ? body : `${body}\n`;
  if (args.out) {
    writeFileSync(args.out, out, "utf-8");
    process.stdout.write(
      `release-notes: wrote ${out.length} characters to ${args.out} (source: ${
        curated ? curated.source : fragmentBody ? "fragments" : "generated only"
      })\n`
    );
  } else {
    process.stdout.write(out);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(main(process.argv.slice(2)));
}
