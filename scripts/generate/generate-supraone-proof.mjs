#!/usr/bin/env node
/**
 * Issue #8719 / #8290 — daily mechanically generated SupraOne proof
 * in the one gen:all/gen:check set (#8163).
 *
 * Consumes the existing archive census (scripts/ci/archive-census.mjs,
 * the #8290 census layer — no parallel census) and the one proof
 * component (src/supra/supraops/generation/supraOneProof.ts).
 * Regenerate writes the generated artifact (counts, verdict,
 * failures, delta vs prior artifact); --check fails closed on drift
 * or on any gap count rising vs the prior artifact, naming the
 * metric. --json prints the full proof with every named gap.
 *
 * Usage:
 *   node scripts/generate/generate-supraone-proof.mjs          # regenerate
 *   node scripts/generate/generate-supraone-proof.mjs --check  # fail on drift/rise
 *   node scripts/generate/generate-supraone-proof.mjs --json   # full named proof
 */
import { build } from "esbuild";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { census } from "../ci/archive-census.mjs";
import { generatedOutputMatches } from "./generated-output-compare.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const check = process.argv.includes("--check");
const artifactPath = "src/generated/supraone-proof.generated.json";
const bundle = path.join(root, "node_modules", ".cache", `supraone-proof-${process.pid}.mjs`);
mkdirSync(path.dirname(bundle), { recursive: true });
try {
  await build({
    stdin: {
      contents:
        'export { deriveSupraOneProof, supraOneProofRatchetFailures } from "./src/supra/supraops/generation/supraOneProof.ts";',
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    outfile: bundle,
    logLevel: "error",
  });
  const { deriveSupraOneProof, supraOneProofRatchetFailures } = await import(
    pathToFileURL(bundle).href
  );
  const current = census(root);
  const prior = existsSync(path.join(root, artifactPath))
    ? JSON.parse(readFileSync(path.join(root, artifactPath), "utf8")).counts
    : null;
  const proof = deriveSupraOneProof(current, current.detail.evidenceRecordGaps, prior);
  if (process.argv.includes("--json")) console.log(JSON.stringify(proof, null, 2));
  // Artifact summary carries the baseline ratchet metrics only;
  // the full named proof (entries/marked/evidence gaps) is --json.
  const summaryCounts = Object.fromEntries(
    [
      "successorLess",
      "unmarked",
      "missingSuccessor",
      "deprecatedSuccessor",
      "duplicateExtra",
      "archiveEqualsLive",
    ].map((k) => [k, proof.counts[k]]),
  );
  const summary = {
    generator: proof.generator,
    verdict: proof.verdict,
    counts: summaryCounts,
    deltaVsPrior: proof.deltaVsPrior,
    failures: proof.failures.filter((f) => !f.startsWith("evidence-record gaps")),
  };
  const content = `${JSON.stringify(summary, null, 2)}\n`;
  const ratchet = supraOneProofRatchetFailures(proof);
  if (check) {
    const onDisk = existsSync(path.join(root, artifactPath))
      ? readFileSync(path.join(root, artifactPath), "utf8")
      : null;
    // Delta is vs the committed prior artifact, so a regenerated
    // summary legitimately differs in deltaVsPrior alone; compare
    // the derived counts/verdict/failures, and fail on any rise.
    const committed = onDisk ? JSON.parse(onDisk) : null;
    const drift =
      !committed ||
      !generatedOutputMatches(
        JSON.stringify(committed.counts),
        JSON.stringify(summary.counts),
      ) ||
      committed.verdict !== summary.verdict;
    if (drift) {
      console.error(
        `${artifactPath}: drift from tree census — regenerate with npm run gen:all, never hand-edit`,
      );
      console.error(`derived counts: ${JSON.stringify(summary.counts)} verdict=${summary.verdict}`);
      process.exit(1);
    }
    if (ratchet.length > 0) {
      for (const f of ratchet) console.error(f);
      process.exit(1);
    }
    console.log(
      `${artifactPath} is up to date. SUPRAONE_PROOF verdict=${proof.verdict} successorLess=${proof.counts.successorLess} evidenceRecordGaps=${proof.counts.evidenceRecordGaps}`,
    );
  } else {
    mkdirSync(path.dirname(path.join(root, artifactPath)), { recursive: true });
    writeFileSync(path.join(root, artifactPath), content);
    console.log(`generated ${artifactPath} verdict=${proof.verdict}`);
  }
} finally {
  rmSync(bundle, { force: true });
}
