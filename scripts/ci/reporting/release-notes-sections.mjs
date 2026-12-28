// Release-note section extraction + fragment rendering — extracted verbatim (#8758 slice 3).
const BRACKETED_HEADING = /^##\s+\[([^\]]+)\]/;
const LINK_REFERENCE = /^\[[^\]]+\]:\s+\S+/;
const TERMINATOR = /^\s*(?:---+|<!--(?:(?!-->)[\s\S])*?(?:-->|$))\s*$/;
/** A curated section larger than this is truncated with a pointer to the file. */
const MAX_CURATED_CHARS = 60_000;
const SECTION_HEADING = /^##\s+/;
export function normalizeVersion(tag) {
  return String(tag ?? "")
    .trim()
    .replace(/^v/i, "");
}

/** The bracketed version of a `## [...]` heading, or null for other `##` lines. */
export function headingVersion(heading) {
  const match = BRACKETED_HEADING.exec(heading);
  return match ? normalizeVersion(match[1]) : null;
}

/**
 * Pull one `## [...]` section out of the changelog.
 *
 * Lookup order is exact tag version first, then `[Unreleased]` — that is how
 * this repo cuts releases: a release PR moves the `[Unreleased]` entries into
 * `## [X.Y.Z]`, and entries that have not been versioned yet are still the
 * ones describing the deploy that just happened.
 *
 * @returns {{version: string, source: "version"|"unreleased", body: string, truncated: boolean}|null}
 */

export function extractSection(markdown, tag) {
  const text = String(markdown ?? "").replace(/\r\n?/g, "\n");
  const lines = text.split("\n");
  const starts = [];
  for (let i = 0; i < lines.length; i += 1) {
    // Every `##` heading closes a section, bracketed or not: `## Release
    // discipline` and future prose headings must not leak into the entries.
    if (SECTION_HEADING.test(lines[i])) starts.push(i);
  }

  const wanted = normalizeVersion(tag).toLowerCase();
  const sections = starts
    .map((start, index) => ({
      start,
      end: index + 1 < starts.length ? starts[index + 1] : lines.length,
      version: headingVersion(lines[start]),
      rawVersion: BRACKETED_HEADING.exec(lines[start])?.[1].trim() ?? null,
    }))
    .filter((section) => section.version !== null);

  const picked =
    sections.find((section) => section.version.toLowerCase() === wanted) ??
    sections.find((section) => section.version.toLowerCase() === "unreleased") ??
    null;
  if (!picked) return null;

  const kept = [];
  for (let i = picked.start + 1; i < picked.end; i += 1) {
    const line = lines[i];
    // A trailing rule or HTML comment closes the entries; link-reference
    // definitions (`[0.1.0]: https://...`) belong to the file, not a release.
    if (TERMINATOR.test(line)) break;
    if (LINK_REFERENCE.test(line)) continue;
    kept.push(line.replace(/[ \t]+$/, ""));
  }

  let body = tidy(kept.join("\n"));
  let truncated = false;
  if (body.length > MAX_CURATED_CHARS) {
    const cut = body.lastIndexOf("\n", MAX_CURATED_CHARS);
    body = `${body.slice(0, cut > 0 ? cut : MAX_CURATED_CHARS).trimEnd()}\n\n_…truncated; the full entry list is in CHANGELOG.md._`;
    truncated = true;
  }

  return {
    version: picked.rawVersion,
    source: picked.version.toLowerCase() === "unreleased" ? "unreleased" : "version",
    body,
    truncated,
  };
}

/** Trim the edges, drop whitespace-only lines, and collapse blank-line runs. */
export function tidy(body) {
  // A BOM from a Windows-authored `gh api > file` redirect would otherwise
  // become the first character of the release body.
  const lines = String(body)
    .replace(/^\uFEFF/, "")
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/, ""));
  const out = [];
  for (const line of lines) {
    if (line === "" && out.length > 0 && out[out.length - 1] === "") continue;
    out.push(line);
  }
  while (out.length > 0 && out[0] === "") out.shift();
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out.join("\n");
}

/**
 * Render changelog.d fragments into one section body, grouped by their
 * `### <Section>` header (issue #1801).
 *
 * Fragments sort by filename so output is deterministic; headers keep
 * first-seen order and bullets keep fragment order within a header. A
 * fragment whose first non-empty line is not a `### ` header throws —
 * the Policy Gate rejects such fragments at PR time, so a throw here
 * means a fragment bypassed the gate (e.g. a direct push) and must not
 * silently vanish from the notes.
 *
 * @param {{name: string, content: string}[]} fragments
 * @returns {string} "" when no fragment contributes a bullet.
 */
export function renderFragments(fragments) {
  const groups = new Map();
  const ordered = [...(fragments ?? [])].sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
  for (const fragment of ordered) {
    const lines = String(fragment.content ?? "")
      .replace(/\r\n?/g, "\n")
      .split("\n");
    let current = null;
    for (const raw of lines) {
      const line = raw.replace(/[ \t]+$/, "");
      if (line.trim() === "") continue;
      if (line.startsWith("### ")) {
        current = line.trim();
        if (!groups.has(current)) groups.set(current, []);
        continue;
      }
      if (!current) {
        throw new Error(`changelog fragment ${fragment.name} has no '### ' section header`);
      }
      groups.get(current).push(line);
    }
  }
  const parts = [];
  for (const [header, bullets] of groups) {
    if (bullets.length === 0) continue;
    parts.push(`${header}\n\n${bullets.join("\n")}`);
  }
  return parts.join("\n\n");
}

/**
 * Read a fragments directory. A missing directory is the normal
 * pre-migration state and yields no fragments, not an error. Malformed
 * fragments are reported in `skipped` so the caller can warn loudly
 * instead of failing a deploy that already shipped.
 *
 * @returns {{fragments: {name: string, content: string}[], skipped: {name: string, reason: string}[]}}
 */
export function readFragmentDir(dir) {
  let names;
  try {
    names = readdirSync(dir, "utf-8")
      .filter((name) => name.endsWith(".md"))
      .sort();
  } catch {
    return { fragments: [], skipped: [] };
  }
  const fragments = [];
  const skipped = [];
  for (const name of names) {
    try {
      const content = readFileSync(`${dir}/${name}`, "utf-8");
      renderFragments([{ name, content }]);
      fragments.push({ name, content });
    } catch (error) {
      skipped.push({ name, reason: error.message });
    }
  }
  return { fragments, skipped };
}

/**
 * Compose the release body: curated entries first (what a user reads), the
 * generated commit list second, and a link to the changelog at the tag last.
 *
 * `fragments` (changelog.d entries, issue #1801) append to the curated
 * block: they are unfolded work describing this deploy, and the fold step
 * deletes exactly the fragments it folds, so appending them can neither
 * lose an entry nor double-count one.
 *
 * @returns {{body: string, curated: object|null, hasGenerated: boolean, fragmentBody: string}}
 */
