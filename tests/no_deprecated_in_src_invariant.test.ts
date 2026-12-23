/**
 * Derived invariant, not a manual pin (#CDO-mha7): computed from the tree, no hand-maintained baseline list. zero `.deprecated.*` files in src/,
 * and zero callers importing a deprecated module. Deprecated code lives
 * only under archive/ (pure rename + header). AST scan via the
 * TypeScript compiler API (already installed; ts-morph/ast-grep #8161
 * not required for this invariant).
 */
import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import * as ts from "typescript";

const ROOT = path.resolve(__dirname, "..");

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe("no deprecated code in src", () => {
  it("src contains zero .deprecated.* files", () => {
    const found = walk(path.join(ROOT, "src"))
      .filter((p) => /\.deprecated\./.test(path.basename(p)))
      .map((p) => path.relative(ROOT, p));
    expect(found).toEqual([]);
  });

  it("no src/tests module imports a .deprecated specifier (AST)", () => {
    const offenders: string[] = [];
    for (const base of ["src", "tests"]) {
      for (const file of walk(path.join(ROOT, base))) {
        if (!/\.(ts|tsx|mts|cts)$/.test(file)) continue;
        const sf = ts.createSourceFile(
          file,
          fs.readFileSync(file, "utf8"),
          ts.ScriptTarget.Latest,
          true,
        );
        const visit = (node: ts.Node): void => {
          let spec: string | undefined;
          if (
            (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
            node.moduleSpecifier &&
            ts.isStringLiteral(node.moduleSpecifier)
          ) {
            spec = node.moduleSpecifier.text;
          } else if (
            ts.isCallExpression(node) &&
            node.expression.kind === ts.SyntaxKind.ImportKeyword &&
            node.arguments.length > 0 &&
            ts.isStringLiteral(node.arguments[0])
          ) {
            spec = node.arguments[0].text;
          }
          if (spec && /\.deprecated(\.|$|\/)/.test(spec)) {
            offenders.push(`${path.relative(ROOT, file)} -> ${spec}`);
          }
          ts.forEachChild(node, visit);
        };
        visit(sf);
      }
    }
    expect(offenders).toEqual([]);
  });
});
