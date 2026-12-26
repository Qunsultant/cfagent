/**
 * @generated SupraHub development process discoverability (#8757) +
 * generated document indexes (#8051, titles preserved from retired flat
 * tests/document_index_pin_8051.test.ts). Derived from the process
 * document's own governing-document links; no hand-maintained list.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs generator, no types
import {
  generateDocumentIndexes,
  loadConfig,
} from "../../../../scripts/generate/generate-document-index.mjs";

const root = process.cwd();
const cfg = loadConfig(root);
const posix = (p: string) => p.split(sep).join("/");

function walkFolders(abs: string): string[] {
  const out = [posix(relative(root, abs))];
  for (const name of readdirSync(abs).sort()) {
    const child = join(abs, name);
    if (statSync(child).isDirectory()) out.push(...walkFolders(child));
  }
  return out;
}

describe("generated document indexes (#8051)", () => {
  it("no index is stale; failure names the files and regenerate command", () => {
    const result = generateDocumentIndexes(root, { check: true });
    expect(
      result.changed,
      `DOCUMENT_INDEX_STALE: ${result.changed.join(", ")} — regenerate with: ${result.regenerateCommand}`,
    ).toEqual([]);
    expect(result.folders).toBeGreaterThan(0);
    expect(result.documents).toBeGreaterThan(0);
  });

  it("every folder has an index; every document listed exactly once; master links every folder index", () => {
    const folders = walkFolders(join(root, cfg.docsRoot));
    const listed: string[] = [];
    for (const folder of folders) {
      const indexPath = join(root, folder, cfg.indexFile);
      expect(
        existsSync(indexPath),
        `${folder}/${cfg.indexFile} missing — regenerate with: ${cfg.regenerateCommand}`,
      ).toBe(true);
      const text = readFileSync(indexPath, "utf8");
      const section = text.slice(
        text.indexOf(cfg.beginMarker),
        text.indexOf(cfg.endMarker),
      );
      for (const m of section.matchAll(/\]\(([^)]+\.md)\)/g)) {
        const target = m[1];
        if (target.endsWith(`/${cfg.indexFile}`) || target === cfg.indexFile)
          continue;
        listed.push(`${folder}/${target}`);
      }
    }
    const onDisk: string[] = [];
    for (const folder of folders) {
      for (const name of readdirSync(join(root, folder))) {
        if (
          name.endsWith(".md") &&
          name !== cfg.indexFile &&
          statSync(join(root, folder, name)).isFile()
        ) {
          onDisk.push(`${folder}/${name}`);
        }
      }
    }
    expect(listed.sort()).toEqual(onDisk.sort());
    const master = readFileSync(join(root, cfg.masterIndex), "utf8");
    for (const folder of folders) {
      const rel =
        folder === cfg.docsRoot
          ? cfg.indexFile
          : `${folder.slice(cfg.docsRoot.length + 1)}/${cfg.indexFile}`;
      expect(master, `master index does not link ${rel}`).toContain(
        `](${rel})`,
      );
    }
  });

  it("no loose document at a configured loose root", () => {
    for (const looseRoot of cfg.looseRoots) {
      const loose = readdirSync(join(root, looseRoot)).filter(
        (name) =>
          name.endsWith(".md") &&
          name !== cfg.indexFile &&
          !(cfg.looseRootAllowed ?? []).includes(name) &&
          statSync(join(root, looseRoot, name)).isFile(),
      );
      expect(
        loose,
        `loose documents at ${looseRoot}/: ${loose.join(", ")}`,
      ).toEqual([]);
    }
  });

  it("every template are indexed and in the documentation templates table", () => {
    const templates = readdirSync(join(root, "docs/documentation/templates"))
      .filter((n) => n.endsWith(".md") && n !== cfg.indexFile)
      .sort();
    expect(templates.length).toBeGreaterThan(0);
    const folderIndex = readFileSync(
      join(root, "docs/documentation/templates", cfg.indexFile),
      "utf8",
    );
    const docIndex = readFileSync(
      join(root, "docs/documentation/index.md"),
      "utf8",
    );
    for (const t of templates) {
      expect(folderIndex).toContain(`](${t})`);
      expect(docIndex).toContain(`templates/${t}`);
    }
  });

  it("moving a document regenerates source, destination, and master indexes; stale check fails named first", () => {
    const fixture = mkdtempSync(join(tmpdir(), "doc-index-8051-"));
    const put = (rel: string, body: string) => {
      mkdirSync(join(fixture, rel, ".."), { recursive: true });
      writeFileSync(join(fixture, rel), body);
    };
    put("config/document-index.json", JSON.stringify(cfg));
    put("docs/index.md", "# Master\n");
    put(
      "docs/a/moving.md",
      "---\ntype: guide\nowner: CEO-aimp\nstatus: active\n---\n\n# Moving Document\n",
    );
    put("docs/a/staying.md", "# Staying Document\n");
    put("docs/b/other.md", "# Other Document\n");
    generateDocumentIndexes(fixture);
    expect(readFileSync(join(fixture, "docs/a/index.md"), "utf8")).toContain(
      "](moving.md)",
    );

    renameSync(
      join(fixture, "docs/a/moving.md"),
      join(fixture, "docs/b/moving.md"),
    );
    const stale = generateDocumentIndexes(fixture, { check: true });
    expect(stale.changed).toContain("docs/a/index.md");
    expect(stale.changed).toContain("docs/b/index.md");
    expect(stale.changed).toContain("docs/index.md");

    generateDocumentIndexes(fixture);
    expect(
      readFileSync(join(fixture, "docs/a/index.md"), "utf8"),
    ).not.toContain("](moving.md)");
    expect(readFileSync(join(fixture, "docs/b/index.md"), "utf8")).toContain(
      "](moving.md)",
    );
    const master = readFileSync(join(fixture, "docs/index.md"), "utf8");
    expect(master).toContain("| docs/a/ | 1 |");
    expect(master).toContain("| docs/b/ | 2 |");
    expect(generateDocumentIndexes(fixture, { check: true }).changed).toEqual(
      [],
    );
  });
});

describe("suprahub development process (#8773)", () => {
  const docPath = join(root, "docs/architecture/standards/suprahub-development-process.md");
  const doc = readFileSync(docPath, "utf8");

  it("every governing-document link in the process document resolves", () => {
    const links = [...doc.matchAll(/\]\(([^)]+)\)/g)].map((m) => m[1]);
    expect(links.length).toBeGreaterThan(15);
    for (const link of links) {
      const target = join(root, "docs/architecture/standards", link);
      expect(existsSync(target), `${link} linked from process document`).toBe(
        true,
      );
    }
  });

  it("AGENTS.md and process-index link back to the process document", () => {
    expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toContain(
      "docs/architecture/standards/suprahub-development-process.md",
    );
    expect(
      readFileSync(join(root, "docs/agents/process-index.md"), "utf8"),
    ).toContain("suprahub-development-process.md");
  });

  it("states the sequence in order and names the prohibited bypasses", () => {
    const steps = [
      "Regression, fleet, existing mechanism first",
      "Capability home, one responsibility, frameworks first",
      "Define once",
      "Never hand-build what generation owns",
      "CI generates every surface",
      "One gateway",
      "Data and config",
      "Generated tests, manual retirement, census shrink",
      "Documentation minimum plus relevant",
      "Proof before merge, live proof after",
    ];
    let at = -1;
    for (const step of steps) {
      const next = doc.indexOf(step);
      expect(next, step).toBeGreaterThan(at);
      at = next;
    }
    for (const banned of [
      "server.registerTool",
      'fake "generated"',
      "defineDoor",
      "registerDoors",
    ]) {
      expect(doc).toContain(banned);
    }
  });
});
