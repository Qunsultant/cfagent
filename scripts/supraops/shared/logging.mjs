// Shared CI logging (#8758 slice 5).
import { appendFileSync } from "node:fs";
export const log = (...a) => console.log(...a);
export const warn = (m) => console.log(`::warning::${m}`);
export function writeOutputs(map, env = process.env) {
  const lines =
    Object.entries(map)
      .map(([k, v]) => `${k}=${v}`)
      .join("\n") + "\n";
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, lines);
  else process.stdout.write(lines);
}
export function appendSummary(text, env = process.env) {
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, text);
}
