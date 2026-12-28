// @deprecated superseded-by: scripts/supraops/deliver/enrollment/queue.mjs (#8758 slice 5)
// DEPRECATED/ARCHIVED (#8758 slice 5/5): superseded by scripts/ci/enrollment/check-paths.mjs. No bridge; do not import or run.
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

/**
 * @deprecated Auto-merge no longer excludes PRs by changed path. Superseded by
 * required checks in .github/workflows/auto-merge-trusted.yml and
 * .github/workflows/auto-ready-drafts.yml; neither workflow calls this guard.
 */
export function isPathExcluded(filePath, rules) {
  return rules.some((rule) => {
    if (!rule || typeof rule.path !== "string" || rule.path.length === 0) {
      throw new TypeError("Each excluded path rule must have a non-empty path");
    }

    switch (rule.type) {
      case "exact":
        return filePath === rule.path;
      case "prefix":
        return filePath.startsWith(rule.path);
      case "glob": {
        const pattern = rule.path
          .replace(/[.+^${}()|[\]\\]/g, "\\$&")
          .replace(/\*\*/g, "\u0000")
          .replace(/\*/g, "[^/]*")
          .replace(/\u0000/g, ".*");
        return new RegExp(`^${pattern}$`).test(filePath);
      }
      default:
        throw new TypeError(`Unsupported excluded path rule type: ${rule.type}`);
    }
  });
}

function main() {
  const [repository, pullNumber] = process.argv.slice(2);
  if (!repository || !/^\d+$/.test(pullNumber ?? "")) {
    console.error("Usage: node check-auto-merge-paths.mjs <owner/repo> <pull-number>");
    process.exitCode = 2;
    return;
  }

  let rules;
  try {
    rules = JSON.parse(process.env.EXCLUDED_PATHS ?? "");
    if (!Array.isArray(rules)) throw new TypeError("EXCLUDED_PATHS must be a JSON array");
    for (const rule of rules) isPathExcluded("", [rule]);
  } catch (error) {
    console.error(`Invalid EXCLUDED_PATHS configuration: ${error.message}`);
    process.exitCode = 2;
    return;
  }

  let pages;
  try {
    const response = execFileSync(
      "gh",
      [
        "api",
        "--paginate",
        "--slurp",
        `repos/${repository}/pulls/${pullNumber}/files?per_page=100`,
      ],
      { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
    );
    pages = JSON.parse(response);
    if (!Array.isArray(pages) || pages.some((page) => !Array.isArray(page))) {
      throw new TypeError("GitHub API returned an unexpected pull request files response");
    }
  } catch (error) {
    console.error(`Could not read changed files for PR #${pullNumber}: ${error.message}`);
    process.exitCode = 2;
    return;
  }

  for (const file of pages.flat()) {
    if (typeof file.filename !== "string") {
      console.error(`GitHub API returned a file without a filename for PR #${pullNumber}`);
      process.exitCode = 2;
      return;
    }
    if (isPathExcluded(file.filename, rules)) {
      console.log(
        `PR #${pullNumber} changes excluded path "${file.filename}"; auto-merge is disabled.`,
      );
      process.exitCode = 1;
      return;
    }
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main();
}
