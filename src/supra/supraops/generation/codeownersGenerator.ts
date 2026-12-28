/**
 * Review-owner generation (#9007 owner correction: review from
 * ALL relevant owners) — a registered module of the one
 * generation pipeline (#8163, CTO-mbshr single owner #8116).
 *
 * One definition (SupraReg catalogue `REVIEW_OWNERS`, injected
 * through the generation context — no capability import here,
 * definitions are injected as with component contracts) emits
 * BOTH artifacts, so they can never drift apart:
 *
 * - `.github/CODEOWNERS` — GitHub-native review requests, but
 *   only for registered accounts. An unregistered lane cannot
 *   be a code owner, so its paths are emitted as comments
 *   naming the lane; the Policy Gate is what fails closed.
 * - `config/ci/owner-reviews.json` — the full registry
 *   (registered and unregistered alike) that Policy Gate check
 *   (ab) reads from the trusted tree to require an approval
 *   from every touched domain.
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
import type { GeneratedArtifact, Generator } from "./generator";
import type { ReviewOwnerEntry } from "@supra/reg";

export type { ReviewOwnerEntry };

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
      throw new GenerationError(
        `review-owners: domain ${entry.domain} owns no paths`,
      );
    }
    const seen = new Set<string>();
    for (const path of paths) {
      if (seen.has(path)) {
        throw new GenerationError(
          `review-owners: domain ${entry.domain} duplicates path ${path}`,
        );
      }
      seen.add(path);
    }
  }
}

function codeownersContent(entries: readonly ReviewOwnerEntry[]): string {
  const lines = [
    "# GENERATED from src/supra/suprareg/catalogue/reviewOwners.ts",
    "# by the registered codeowners generator (SupraOps generation",
    "# pipeline). Never hand-edit: change the definition and run",
    "# npm run gen:all. Registered accounts only — an unregistered",
    "# lane appears as a comment and Policy Gate check (ab) fails",
    "# closed on its paths until the lane registers its account.",
    "",
  ];
  for (const entry of entries) {
    lines.push(`# ${entry.domain} — ${entry.lane}`);
    for (const path of reviewOwnerEntryPaths(entry)) {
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

function ownerReviewsContent(entries: readonly ReviewOwnerEntry[]): string {
  const record = {
    generator: "codeowners",
    source: "src/supra/suprareg/catalogue/reviewOwners.ts",
    domains: entries.map((entry) => ({
      domain: entry.domain,
      lane: entry.lane,
      account: entry.account,
      sharedAccount: entry.sharedAccount,
      capabilities: [...entry.capabilities],
      paths: reviewOwnerEntryPaths(entry),
    })),
  };
  return `${JSON.stringify(record, null, 2)}\n`;
}

/** Both artifacts from the one definition. */
export function generateCodeowners(
  entries: readonly ReviewOwnerEntry[],
): GeneratedArtifact[] {
  validateReviewOwners(entries);
  return [
    { path: ".github/CODEOWNERS", content: codeownersContent(entries) },
    {
      path: "config/ci/owner-reviews.json",
      content: ownerReviewsContent(entries),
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
    return generateCodeowners(context.reviewOwners);
  },
};
