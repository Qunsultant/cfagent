import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function validateQuarantine(entries, now = new Date()) {
  if (!Array.isArray(entries)) return ["tests/flaky-quarantine.json must be an array"];
  const errors = [];
  const today = now.toISOString().slice(0, 10);
  const files = new Set();
  for (const [index, entry] of entries.entries()) {
    if (!entry || typeof entry.file !== "string" || entry.file.length === 0) {
      errors.push(`Entry ${index + 1} must name a test file`);
      continue;
    }
    if (typeof entry.owner !== "string" || entry.owner.trim().length === 0) {
      errors.push(`${entry.file} must name an owner`);
    }
    if (
      typeof entry.expires !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(entry.expires) ||
      Number.isNaN(Date.parse(`${entry.expires}T00:00:00Z`)) ||
      new Date(`${entry.expires}T00:00:00Z`).toISOString().slice(0, 10) !== entry.expires
    ) {
      errors.push(`${entry.file} must have a valid YYYY-MM-DD expiry date`);
    } else if (entry.expires < today) {
      errors.push(`${entry.file} quarantine expired on ${entry.expires}`);
    }
    if (files.has(entry.file)) errors.push(`${entry.file} appears more than once in the quarantine registry`);
    files.add(entry.file);
  }
  return errors;
}

async function main() {
  try {
    const registry = JSON.parse(
      await readFile(new URL("../../tests/flaky-quarantine.json", import.meta.url), "utf8"),
    );
    const errors = validateQuarantine(registry);
    if (errors.length > 0) throw new Error(errors.join("\n"));
    console.log(`Quarantine registry is valid (${registry.length} entries).`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  await main();
}
