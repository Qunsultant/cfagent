// Shared gh CLI glue (#8758 slice 5): one way, reused by enrollment,
// auto-ready, conflict-label and load modules. Bash-free JSON handling.
import { execFileSync } from "node:child_process";
export function gh(args, input) {
  return execFileSync("gh", args, { encoding: "utf-8", input, maxBuffer: 64 * 1024 * 1024 });
}
export function ghJson(args, input) {
  return JSON.parse(gh(args, input));
}
export function graphql(query, vars = {}) {
  const args = ["api", "graphql", "-f", `query=${query}`];
  for (const [k, v] of Object.entries(vars)) {
    if (v == null || v === "") throw new Error(`graphql variable ${k} missing`);
    args.push("-f", `${k}=${v}`);
  }
  return ghJson(args);
}
export function fetchRepoFile(repo, path, ref) {
  const q = ref ? `repos/${repo}/contents/${path}?ref=${ref}` : `repos/${repo}/contents/${path}`;
  return gh(["api", "-H", "Accept: application/vnd.github.raw+json", q]);
}
