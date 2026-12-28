#!/usr/bin/env node
/**
 * Release tag + GitHub Release publication (#8758 slice 4): the
 * tag-release job logic deploy.yml embedded in Bash, behavior-
 * identical — idempotent tag reuse, patch auto-increment from the
 * JSON tagPrefix, curated changelog composed by the reporting
 * release-notes module, generated commit list scoped to the previous
 * tag, one create with the finished body.
 *
 * Usage: node scripts/supraops/release/deploy/release.mjs <tag|publish>
 * Env: RELEASE_SHA, RELEASE_MODE, TAG_PREFIX, RELEASE_TAG,
 * PREVIOUS_TAG, GH_TOKEN, GITHUB_REPOSITORY, GITHUB_ENV.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadDeployPolicy } from "./config.mjs";

/** Pure tag verdict over the sorted (newest-first) tag list. */
export function computeTag({ tagPrefix, tags, tagsAtSha }) {
  const existing = tagsAtSha[0] ?? "";
  const latest = tags[0] ?? "";
  if (existing) {
    return { tag: existing, previousTag: tags.find((t) => t !== existing) ?? "",
      reuse: true };
  }
  const patch = latest ? Number(latest.slice(tagPrefix.length)) + 1 : 0;
  return { tag: `${tagPrefix}${patch}`, previousTag: latest, reuse: false };
}

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}
const tagList = (prefix, extra = []) => {
  const out = git(["tag", "--list", `${prefix}*`, "--sort=-v:refname", ...extra]);
  return out ? out.split("\n") : [];
};

export function createTag(policy, env) {
  const { RELEASE_SHA: sha, RELEASE_MODE: mode, TAG_PREFIX: prefix } = env;
  const verdict = computeTag({ tagPrefix: prefix,
    tags: tagList(prefix), tagsAtSha: tagList(prefix, ["--points-at", sha]) });
  if (verdict.reuse) {
    console.log(`Reusing existing tag ${verdict.tag} for commit ${sha}`);
  } else {
    console.log(`Creating ${mode} release tag: ${verdict.tag} for commit ${sha}`);
    git(["config", "user.name", policy.release.botName]);
    git(["config", "user.email", policy.release.botEmail]);
    git(["tag", "-a", verdict.tag, "-m",
      `${mode} release ${sha} (deployment disabled; Docker only)`, sha]);
    git(["push", "origin", verdict.tag]);
    console.log(`Tagged ${verdict.tag}`);
  }
  // PREVIOUS_TAG scopes generated notes to this release only.
  if (env.GITHUB_ENV)
    appendFileSync(env.GITHUB_ENV,
      `RELEASE_TAG=${verdict.tag}\nPREVIOUS_TAG=${verdict.previousTag}\n`);
  return verdict;
}

function gh(args, { input } = {}) {
  return spawnSync("gh", args, { encoding: "utf8", input });
}

export function publishRelease(policy, env) {
  const tag = env.RELEASE_TAG ?? "";
  if (!tag) {
    console.error(
      "::error title=Release not published::RELEASE_TAG is empty; the tag step did not export it");
    return 1;
  }
  // Idempotent: a re-run of the same commit keeps the existing notes.
  if (gh(["release", "view", tag]).status === 0) {
    console.log(`Release ${tag} already exists; leaving its notes untouched.`);
    return 0;
  }
  const workdir = mkdtempSync(join(tmpdir(), "release-"));
  const generated = join(workdir, "generated.md");
  const notes = join(workdir, "notes.md");
  // Generated commit list scoped to this release; failure costs the
  // list, never the release — the curated changelog is the point.
  const generateArgs = ["api", `repos/${env.GITHUB_REPOSITORY}/releases/generate-notes`,
    "-f", `tag_name=${tag}`];
  if (env.PREVIOUS_TAG) generateArgs.push("-f", `previous_tag_name=${env.PREVIOUS_TAG}`);
  generateArgs.push("-q", ".body");
  const generatedResult = gh(generateArgs);
  if (generatedResult.status !== 0) {
    console.log(
      "::warning title=Generated notes unavailable::gh api generate-notes failed; publishing the curated changelog only");
    writeFileSync(generated, "");
  } else {
    writeFileSync(generated, generatedResult.stdout);
  }
  // Composition lives in the reporting module (slice 3 home), pinned
  // by its tests; curated entries on top, generated commits below.
  const compose = spawnSync("node", [policy.release.releaseNotesScript,
    "--tag", tag, "--changelog", policy.release.changelog,
    "--generated", generated, "--repo", env.GITHUB_REPOSITORY,
    "--out", notes], { stdio: "inherit" });
  if (compose.status !== 0) return compose.status ?? 1;
  if (!statSync(notes).size) {
    console.error(
      `::error title=Release not published::no release notes could be composed for ${tag}`);
    return 1;
  }
  // One create with the finished body: no create-then-edit window.
  const create = gh(["release", "create", tag, "--title",
    `${tag} (${env.RELEASE_MODE} release; deployment disabled)`,
    "--notes-file", notes]);
  if (create.status !== 0) {
    process.stderr.write(create.stderr ?? "");
    return create.status ?? 1;
  }
  console.log(`Published ${tag} with the curated changelog and this deploy's commit list.`);
  return 0;
}

export function main(argv = process.argv.slice(2), env = process.env) {
  const policy = loadDeployPolicy();
  if (argv[0] === "tag") { createTag(policy, env); return 0; }
  if (argv[0] === "publish") return publishRelease(policy, env);
  console.error(`::error::Unknown release command: ${argv[0] ?? "(none)"}`);
  return 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try { process.exit(main()); } catch (err) { console.error(err); process.exit(1); }
}
