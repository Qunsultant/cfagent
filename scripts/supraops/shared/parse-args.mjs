/**
 * Shared argument parsing for SupraOps scripts — one implementation,
 * parameterized per caller. Replaces per-script parseArgs copies.
 *
 * spec: {
 *   flags: { "flag-name": { key?, type?: "string"|"boolean"|"integer",
 *             default?, required? } },
 *   allowUnknown?: boolean  // collect unknown --flags as strings/"true"
 * }
 * Throws Error with caller-compatible messages on unknown/missing/invalid.
 */
export function parseFlagArgs(argv, spec = {}) {
  const flags = spec.flags ?? {};
  const args = {};
  for (const [name, def] of Object.entries(flags)) {
    if (def.default !== undefined) args[def.key ?? name] = def.default;
  }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (!flag.startsWith("--")) {
      if (spec.ignorePositional) continue;
      throw new Error(spec.messages?.unexpected?.(flag) ?? `unexpected argument: ${flag}`);
    }
    const name = flag.slice(2);
    const def = flags[name];
    if (!def) {
      if (!spec.allowUnknown) {
        throw new Error(spec.messages?.unknown?.(flag) ?? `unknown flag: ${flag}`);
      }
      const next = argv[i + 1];
      args[name] = next && !next.startsWith("--") ? argv[(i += 1)] : "true";
      continue;
    }
    const key = def.key ?? name;
    if (def.type === "boolean") {
      args[key] = true;
      continue;
    }
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new Error(spec.messages?.missingValue?.(flag) ?? `missing value for ${flag}`);
    }
    i += 1;
    if (def.type === "integer") {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 1) {
        throw new Error(`${flag} must be a positive integer`);
      }
      args[key] = n;
    } else {
      args[key] = value;
    }
  }
  for (const [name, def] of Object.entries(flags)) {
    if (def.required && !args[def.key ?? name]) {
      throw new Error(`--${name} is required`);
    }
  }
  return args;
}
