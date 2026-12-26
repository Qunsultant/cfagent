#!/usr/bin/env node
/**
 * Codemod check (#8526) — ts-morph AST proof that deterministic
 * SupraTik core modules never import agent code (thin-agent rule:
 * deterministic code must not call agentic code). Generated from the
 * source tree; no hand-maintained pin list.
 * GoF: Visitor over the AST; SOLID: SRP (one invariant); GRASP:
 * Protected Variations (import boundary enforced mechanically).
 */
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Project } from "ts-morph";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const project = new Project({ useInMemoryFileSystem: false });
const files = project.addSourceFilesAtPaths(join(REPO_ROOT, "src/supra/supratik/core/*.ts"));
const offenders = [];
for (const file of files) {
  for (const decl of file.getImportDeclarations()) {
    const spec = decl.getModuleSpecifierValue();
    if (spec.includes("agents/")) {
      offenders.push(`${file.getFilePath()}: imports ${spec}`);
    }
  }
}
const strict = process.argv.includes("--strict");
console.log(
  `codemod-check: ${files.length} SupraTik core files, ${offenders.length} agent imports (generated census, no manual pin)`,
);
if (offenders.length > 0) console.log(offenders.join("\n"));
if (strict && offenders.length > 0) process.exit(1);
