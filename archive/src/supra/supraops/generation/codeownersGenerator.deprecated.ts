/**
 * superseded-by: src/supra/suprakit/generators/codeownersGenerator.ts
 *
 * DEPRECATED — archived under #9170 (generator extraction,
 * solution 16.12 step 3). Successor consumed in the same PR;
 * zero callers both ways verified by grep. Frozen archive
 * copy — never imported, never built.
 *
 * @deprecated Superseded by src/supra/suprakit/generators/codeownersGenerator.ts.
 */
/**
 * Review-owner generation (#9007 owner correction: review from
 * ALL relevant owners) — a registered module of the one
 * generation pipeline (#8163, CTO-mbshr single owner #8116).
 *
 * One definition (SupraOps generation `REVIEW_OWNERS`, injected
 * through the generation context — no capability import here,
 * definitions are injected as with component contracts) emits
 * BOTH artifacts, so they can never drift apart:
 *
 * - `.github/CODEOWNERS` — GitHub-native review requests for
 *   the must-have sensitive surface only (owner 2026-12-29:
 *   automatic verification by default, manual approval only
 *   where must-have), registered accounts only. Non-sensitive
 *   paths carry no code owner, so no manual approval is
 *   requested or required for them.
 * - `config/ci/owner-reviews.json` — the full registry plus
 *   sensitive paths and the duty roster, that Policy Gate
 *   check (ab) reads from the trusted tree: non-sensitive
 *   touched domains pass on automatic generated proof;
 *   sensitive files require exact-head approval from the
 *   domain owner or duty roster (author excluded) with
 *   substance evidence.
 *
 * Fail closed: duplicate domain, a capability claimed by two
 * domains, a duplicate path inside one entry, an entry owning
 * no paths, or an invalid GitHub handle is a refusal, never a
 * silently weaker registry. The same path pattern may appear
 * under two domains only via umbrella extra paths (e.g. org's
 * `docs/supra/**` over a capability document): that is
 * multi-owner review by design — every relevant owner approves.
 */
import { GenerationError } from "./operationContractGenerator";
import type { GeneratedArtifact, Generator } from "./generatorContract";
import type { DutyRoster, ReviewOwnerEntry } from "./reviewOwners";

export type { DutyRoster, ReviewOwnerEntry };

/** GitHub handle grammar: alphanumerics and single hyphens. */
const HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** Capability paths generated from the list, then extra paths. */
export function reviewOwnerEntryPaths(entry: ReviewOwnerEntry): string[] {
  return [
    ...entry.capabilities.flatMap((capability) => [
      `src/supra/${capability}/**`,
      `docs/supra/${capability}.md`,
    ]),
    ...entry.extraPaths,
  ];
}

/** Refuse a registry that would emit a weaker review surface. */
export function validateReviewOwners(
  entries: readonly ReviewOwnerEntry[],
  dutyRoster?: DutyRoster,
): void {
  if (entries.length === 0) {
    throw new GenerationError("review-owners: empty registry — refusing");
  }
  const domains = new Set<string>();
  const capabilityOwner = new Map<string, string>();
  for (const entry of entries) {
    if (domains.has(entry.domain)) {
      throw new GenerationError(
        `review-owners: duplicate domain ${entry.domain} — one domain, one entry`,
      );
    }
    domains.add(entry.domain);
    if (entry.account !== null && !HANDLE.test(entry.account)) {
      throw new GenerationError(
        `review-owners: domain ${entry.domain} has invalid GitHub handle ${JSON.stringify(entry.account)}`,
      );
    }
    if (entry.sharedAccount && entry.account === null) {
      throw new GenerationError(
        `review-owners: domain ${entry.domain} is sharedAccount with no account`,
      );
    }
    for (const capability of entry.capabilities) {
      const owner = capabilityOwner.get(capability);
      if (owner !== undefined) {
        throw new GenerationError(
          `review-owners: capability ${capability} claimed by both ${owner} and ${entry.domain}`,
        );
      }
      capabilityOwner.set(capability, entry.domain);
    }
    const paths = reviewOwnerEntryPaths(entry);
    if (paths.length === 0) {
      throw new GenerationError(`review-owners: domain ${entry.domain} owns no paths`);
    }
    const seen = new Set<string>();
    for (const path of paths) {
      if (seen.has(path)) {
        throw new GenerationError(`review-owners: domain ${entry.domain} duplicates path ${path}`);
      }
      seen.add(path);
    }
    for (const path of entry.sensitivePaths) {
      // Sensitive surface must sit inside owned paths (or a
      // narrower pattern under one), never claim foreign paths.
      const owned = paths.some(
        (ownedPath) =>
          path === ownedPath ||
          (ownedPath.endsWith("/**") && path.startsWith(ownedPath.slice(0, -2))),
      );
      if (!owned) {
        throw new GenerationError(
          `review-owners: domain ${entry.domain} sensitive path ${path} is outside its owned paths`,
        );
      }
    }
  }
  if (dutyRoster !== undefined) {
    const lanes = new Set(entries.map((entry) => entry.lane));
    if (
      dutyRoster.sequence.length !== lanes.size ||
      new Set(dutyRoster.sequence).size !== dutyRoster.sequence.length ||
      dutyRoster.sequence.some((lane) => !lanes.has(lane)) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(dutyRoster.anchorDate)
    ) {
      throw new GenerationError(
        "review-owners: duty roster must list every lane exactly once with an ISO anchor date",
      );
    }
  }
}

function codeownersContent(
  entries: readonly ReviewOwnerEntry[],
  manualApprovalEnabled = false,
): string {
  const lines = [
    "# GENERATED by scripts/generate/generate-codeowners.mjs",
    "# from src/supra/supraops/generation/reviewOwners.ts (SupraOps generation",
    "# pipeline). Never hand-edit: change the definition and run",
    "# npm run gen:all. Registered accounts only — an unregistered",
    "# lane appears as a comment and Policy Gate check (ab) fails",
    "# closed on its paths until the lane registers its account.",
    "# Manual-approval gate OFF by default (owner 2026-12-29):",
    "# nothing here requests or blocks review until the one",
    "# definition switch is turned on and artifacts regenerate.",
    "",
  ];
  for (const entry of entries) {
    if (!manualApprovalEnabled || entry.sensitivePaths.length === 0) continue;
    lines.push(`# ${entry.domain} — ${entry.lane} (sensitive)`);
    for (const path of entry.sensitivePaths) {
      if (entry.account === null) {
        lines.push(
          `# ${path}  (unregistered: ${entry.lane} must register a GitHub account in reviewOwners.ts)`,
        );
      } else {
        lines.push(`/${path} @${entry.account}`);
      }
    }
    lines.push("");
  }
  return `${lines.join("\n").trimEnd()}\n`;
}

function ownerReviewsContent(
  entries: readonly ReviewOwnerEntry[],
  dutyRoster?: DutyRoster,
  manualApprovalEnabled = false,
): string {
  const record = {
    $generated: "GENERATED by scripts/generate/generate-codeowners.mjs",
    generator: "codeowners",
    source: "src/supra/supraops/generation/reviewOwners.ts",
    manualApprovalEnabled,
    dutyRoster: dutyRoster
      ? { anchorDate: dutyRoster.anchorDate, sequence: [...dutyRoster.sequence] }
      : null,
    domains: entries.map((entry) => ({
      domain: entry.domain,
      lane: entry.lane,
      account: entry.account,
      sharedAccount: entry.sharedAccount,
      capabilities: [...entry.capabilities],
      paths: reviewOwnerEntryPaths(entry),
      sensitivePaths: [...entry.sensitivePaths],
    })),
  };
  return `${JSON.stringify(record, null, 2)}\n`;
}

/** All artifacts from the one definition. */
export function generateCodeowners(
  entries: readonly ReviewOwnerEntry[],
  dutyRoster?: DutyRoster,
  manualApprovalEnabled = false,
): GeneratedArtifact[] {
  validateReviewOwners(entries, dutyRoster);
  return [
    { path: ".github/CODEOWNERS", content: codeownersContent(entries, manualApprovalEnabled) },
    {
      path: "config/ci/owner-reviews.json",
      content: ownerReviewsContent(entries, dutyRoster, manualApprovalEnabled),
    },
  ];
}

/**
 * Registered generator. Emits only when the consumer injects
 * the review-owner definition through the context (the script
 * entrypoint does); a context without it is a consumer that did not
 * ask for these artifacts, as with component contracts.
 */
export const codeownersGenerator: Generator = {
  id: "codeowners",
  generate(context) {
    if (context.reviewOwners === undefined) return [];
    return generateCodeowners(
      context.reviewOwners,
      context.dutyRoster,
      context.manualApprovalEnabled,
    );
  },
};
