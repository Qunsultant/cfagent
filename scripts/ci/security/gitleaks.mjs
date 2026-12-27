// Gitleaks scan (#143/#2497/#2499, #8758 slice 5): extracted from
// gitleaks.yml embedded Bash, behavior-identical. Version + SHA-256 pin in
// config/ci/security.json; PR/merge_group scans merge-base..HEAD, schedule/
// dispatch full history. Bash = process glue only (curl/sha256/tar/scan).
import { execFileSync } from "node:child_process";
import { loadCiConfig } from "../shared/config.mjs";

export function scanArgs(eventName, mergeBase) {
  return eventName === "pull_request" || eventName === "merge_group"
    ? ["git", `--log-opts=${mergeBase}..HEAD`, "--no-banner", "--redact", "--verbose"]
    : ["git", "--no-banner", "--redact", "--verbose"];
}
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit" });
export function main(env = process.env) {
  const cfg = loadCiConfig(env.SECURITY_CONFIG ?? "config/ci/security.json", ["gitleaks"]).gitleaks;
  const tarball = `/tmp/gitleaks_${cfg.version}_linux_x64.tar.gz`;
  run("curl", [
    "-sSfL",
    `https://github.com/gitleaks/gitleaks/releases/download/v${cfg.version}/gitleaks_${cfg.version}_linux_x64.tar.gz`,
    "-o",
    tarball,
  ]);
  execFileSync("sha256sum", ["--check", "--strict"], {
    input: `${cfg.sha256}  ${tarball}\n`,
    stdio: ["pipe", "inherit", "inherit"],
  });
  run("sudo", ["tar", "-xz", "-f", tarball, "-C", "/usr/local/bin", "gitleaks"]);
  run("rm", ["-f", tarball]);
  run("gitleaks", ["version"]);
  let mergeBase = "";
  if (env.EVENT_NAME === "pull_request" || env.EVENT_NAME === "merge_group") {
    run("git", ["fetch", "origin", "main"]);
    mergeBase = execFileSync("git", ["merge-base", "origin/main", "HEAD"], {
      encoding: "utf-8",
    }).trim();
  }
  run("gitleaks", scanArgs(env.EVENT_NAME, mergeBase));
}
if (import.meta.url === `file://${process.argv[1]}`) main();
