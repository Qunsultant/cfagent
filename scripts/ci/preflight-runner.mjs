// Preflight runner (#8758 slice 5): extracted from preflight.mjs.
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const NPM_CLI = process.env.npm_execpath;

export function run(label, command, args, { cwd = ROOT, env = process.env } = {}) {
  console.log(`\n==> ${label}`);
  console.log(`    ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { cwd, env, stdio: "inherit" });
  if (result.error) {
    console.error(`${label} could not start: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

export function runGit(args) {
  const result = spawnSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) throw new Error(result.stderr || `git ${args.join(" ")} failed`);
  return result.stdout.trim();
}

export function npm(args, env = process.env) {
  return run(`npm ${args.join(" ")}`, process.execPath, [NPM_CLI, ...args], { env });
}

export function nodeScript(scriptPath, args = [], options = {}) {
  return run(scriptPath, process.execPath, [resolve(ROOT, scriptPath), ...args], options);
}

export function selectedBase(args) {
  const index = args.indexOf("--base");
  if (index >= 0) {
    if (!args[index + 1]) throw new Error("--base requires a Git ref or commit SHA");
    return args[index + 1];
  }
  if (process.env.PREFLIGHT_BASE) return process.env.PREFLIGHT_BASE;
  try {
    return runGit(["symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD"]);
  } catch {
    throw new Error("origin/HEAD is unavailable; pass --base <ref> to select the intended PR base");
  }
}

export function selectedPr(args) {
  const index = args.indexOf("--pr");
  if (index >= 0) {
    if (!/^\d+$/.test(args[index + 1] ?? ""))
      throw new Error("--pr requires a pull request number");
    return args[index + 1];
  }
  return "";
}

export function readPullRequest(number) {
  const args = ["pr", "view"];
  if (number) args.push(number);
  args.push("--json", "number,title,body,labels");
  const result = spawnSync("gh", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (result.status !== 0) {
    throw new Error(
      `Could not read PR metadata with gh; open a draft PR or pass --pr <number>. ${result.stderr.trim()}`,
    );
  }
  const pr = JSON.parse(result.stdout);
  return {
    number: String(pr.number),
    title: pr.title ?? "",
    body: pr.body ?? "",
    labels: (pr.labels ?? [])
      .map((label) => label.name)
      .filter(Boolean)
      .join(" "),
  };
}

