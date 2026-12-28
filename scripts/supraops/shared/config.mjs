// Shared CI config loader (#8758 slice 5): one way to load+validate
// config/ci/*.json, fail-closed. Used by enrollment/security/load modules.
import { readFileSync } from "node:fs";
export function loadCiConfig(path, requiredKeys = []) {
  const cfg = JSON.parse(readFileSync(path, "utf8"));
  for (const k of requiredKeys) {
    if (cfg[k] === undefined) throw new Error(`${path}: missing required key ${k}`);
  }
  return cfg;
}
export function parseJsonEnv(name, fallback) {
  try {
    return JSON.parse(process.env[name] ?? "");
  } catch {
    return fallback;
  }
}
