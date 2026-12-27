// Scaffold edit helpers (#8758 slice 5): extracted from new-page.mjs.
export function fail(msg) {
  console.error(`new-page: error: ${msg}`);
  process.exit(1);
}

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--help") return { help: true };
    if (a === "--dry-run") {
      out.dryRun = true;
      continue;
    }
    if (a === "--nav") {
      out.nav = true;
      continue;
    }
    if (!a.startsWith("--")) fail(`unexpected argument: ${a}`);
    const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const val = argv[++i];
    if (val === undefined || val.startsWith("--")) fail(`--${a.slice(2)} needs a value`);
    out[key] = val;
  }
  return out;
}

export function toComponent(id) {
  return (
    id
      .split("-")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join("") + "Panel"
  );
}

export function insertBeforeClosing(lines, startPattern, closing, insertLines, what) {
  const start = lines.findIndex((l) => startPattern.test(l));
  if (start === -1) fail(`anchor not found: ${what}`);
  let end = -1;
  for (let i = start + 1; i < lines.length; i++) {
    if (lines[i].trim() === closing) {
      end = i;
      break;
    }
  }
  if (end === -1) fail(`closing ${closing} not found for ${what}`);
  lines.splice(end, 0, ...insertLines);
}

export function bumpCount(content, regex, label) {
  const m = content.match(regex);
  // Derived count pins (registry-length expressions, #7838) need no bump:
  // absent literal anchor means the pin already derives from the registry.
  if (!m) return { updated: content, from: null, to: null };
  const n = Number(m[1]);
  return {
    updated: content.replace(regex, (s) => s.replace(String(n), String(n + 1))),
    from: n,
    to: n + 1,
  };
}

// Insert a route id into route_table.test.ts's sorted EXPECTED_IDS array.
// The array must stay sorted: ROUTES (from nav-config.json, sorted by the
// generator) is compared against it exactly.
export function insertSortedId(content, id) {
  const start = content.indexOf("const EXPECTED_IDS = [");
  if (start === -1) fail("EXPECTED_IDS anchor not found in route_table.test.ts");
  const end = content.indexOf("];", start);
  if (end === -1) fail("EXPECTED_IDS closing not found in route_table.test.ts");
  const isCrlf = content.includes("\r\n");
  const nl = isCrlf ? "\r\n" : "\n";
  const block = content.slice(start, end);
  const entries = [...block.matchAll(/^  "([^"]+)",/gm)].map((m) => m[1]);
  if (entries.includes(id)) fail(`route id "${id}" already in EXPECTED_IDS`);
  const line = `  "${id}",${nl}`;
  const after = entries.find((e) => e > id);
  if (!after) return content.slice(0, end) + line + content.slice(end);
  const at = content.indexOf(`  "${after}",`, start);
  return content.slice(0, at) + line + content.slice(at);
}

// Insert a template register entry into the minified
// tests/ux_shell_exceptions_3047.json, before the `template` object's
// closing brace, preserving every other byte. A parse + JSON.stringify
// round-trip is NOT byte-preserving here: the file carries \uXXXX
// escapes that stringify emits as literal characters, so the rewrite
// is a targeted text insertion, found by brace matching (string-aware).
export function insertTemplateEntry(raw, entryJson) {
  const key = '"template":';
  const start = raw.indexOf(key);
  if (start === -1) fail("template key not found in tests/ux_shell_exceptions_3047.json");
  const open = raw.indexOf("{", start + key.length);
  if (open === -1) fail("template object not found in tests/ux_shell_exceptions_3047.json");
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = open; i < raw.length; i++) {
    const c = raw[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        // i is the template object's closing brace. The object is never
        // empty in practice, but handle it: no leading comma when empty.
        const empty = raw.slice(open + 1, i).trim() === "";
        return raw.slice(0, i) + (empty ? "" : ",") + entryJson + raw.slice(i);
      }
    }
  }
  fail("template object closing brace not found in tests/ux_shell_exceptions_3047.json");
}

// Insert a route id into tests/template_conformance_3136.test.ts's
// CONFORMING_TEMPLATE_ROUTES array, keeping it sorted. The #3136 pin
// "the conforming set is exactly the registered template routes"
// compares the register against this list, so the two move together.
export function insertConformingRoute(content, id) {
  const re = /const CONFORMING_TEMPLATE_ROUTES = \[([^\]]*)\];/;
  const m = content.match(re);
  if (!m)
    fail("CONFORMING_TEMPLATE_ROUTES anchor not found in tests/template_conformance_3136.test.ts");
  const existing = m[1]
    .split(",")
    .map((s) => s.trim().replace(/^"|"$/g, ""))
    .filter(Boolean);
  if (existing.includes(id)) fail(`CONFORMING_TEMPLATE_ROUTES already has "${id}"`);
  const next = [...existing, id].sort();
  return content.replace(
    re,
    `const CONFORMING_TEMPLATE_ROUTES = [${next.map((s) => `"${s}"`).join(", ")}];`,
  );
}
