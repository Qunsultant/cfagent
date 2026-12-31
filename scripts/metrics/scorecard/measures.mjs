/**
 * @typedef {"higher" | "lower" | "neutral"} MeasureDirection
 * @typedef {"count" | "percent" | "hours" | "boolean" | "text"} MeasureUnit
 * @typedef {Object} ScorecardMeasure
 * @property {string} id
 * @property {string} label
 * @property {string} definition
 * @property {string[]} capabilityRefs
 * @property {string[]} frameworkRefs
 * @property {MeasureUnit} unit
 * @property {MeasureDirection} direction
 * @property {number | null} target
 * @property {string | null} targetSource
 * @property {number | null} threshold
 * @property {string} owner
 * @property {string} source
 * @property {string} provenance
 * @property {string} collector
 * @property {string} freshness
 * @property {string} cadence
 * @property {"leading" | "lagging" | "mixed"} leadingOrLagging
 * @property {string} liveProofState
 */

/** @type {Readonly<Record<string, {label: string, source: string, references: readonly string[]}>>} */
export const SCORECARD_FRAMEWORKS = Object.freeze({
  COBIT: Object.freeze({
    label: "COBIT 2019 objectives",
    source:
      "COBIT 2019 objective catalogue; 40 objectives across EDM, APO, BAI, DSS, and MEA",
    references: Object.freeze([
      "EDM01",
      "EDM02",
      "EDM03",
      "EDM04",
      "EDM05",
      "APO01",
      "APO02",
      "APO03",
      "APO04",
      "APO05",
      "APO06",
      "APO07",
      "APO08",
      "APO09",
      "APO10",
      "APO11",
      "APO12",
      "APO13",
      "APO14",
      "BAI01",
      "BAI02",
      "BAI03",
      "BAI04",
      "BAI05",
      "BAI06",
      "BAI07",
      "BAI08",
      "BAI09",
      "BAI10",
      "BAI11",
      "DSS01",
      "DSS02",
      "DSS03",
      "DSS04",
      "DSS05",
      "DSS06",
      "MEA01",
      "MEA02",
      "MEA03",
      "MEA04",
    ]),
  }),
  BSC: Object.freeze({
    label: "Balanced Scorecard perspectives",
    source:
      "Balanced Scorecard four-perspective model in docs/operations/cobit-balanced-scorecard.md",
    references: Object.freeze([
      "financial",
      "customer",
      "internal",
      "learning",
    ]),
  }),
});

/** @type {readonly ScorecardMeasure[]} */
export const SCORECARD_MEASURES = Object.freeze([
  {
    id: "delivery.merged-prs",
    label: "Merged pull requests",
    definition: "Pull requests merged to main during the scorecard window.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:financial", "BSC:customer", "COBIT:EDM02"],
    unit: "count",
    direction: "neutral",
    target: null,
    threshold: null,
    owner: "CEO / OrgHub",
    source:
      "GitHub pull requests API, base main, merged_at in the reporting window",
    provenance:
      "GitHub pull request number, URL, merged_at, and collection window.",
    collector: "delivery",
    freshness: "Collected for each publication.",
    cadence: "daily publication; 30-day scorecard window",
    leadingOrLagging: "lagging",
    liveProofState: "Merged state is not live proof.",
  },
  {
    id: "delivery.capability-attributed-prs",
    label: "Capability-attributed pull requests",
    definition:
      "Pull requests with an exact capability name in the title or an explicit Capability field.",
    capabilityRefs: ["all-capabilities"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "count",
    direction: "neutral",
    target: null,
    threshold: null,
    owner: "Owning capability lane",
    source:
      "GitHub pull request title and body in the reporting window and open state",
    provenance:
      "Matched pull request IDs and URLs; exact-text attribution may undercount.",
    collector: "delivery",
    freshness: "Collected for each publication.",
    cadence: "daily publication",
    leadingOrLagging: "leading",
    liveProofState: "Pull-request state is not live proof.",
  },
  {
    id: "delivery.first-pass-rate",
    label: "First-pass gate rate",
    definition:
      "Passing first decisive required-check heads divided by decisive pull requests.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI", "COBIT:MEA01"],
    unit: "percent",
    direction: "higher",
    target: null,
    threshold: null,
    owner: "CTO / TekHub",
    source:
      "GitHub check-runs API for pull-request commits and config/ci/enrollment.json",
    provenance:
      "Required check names, commit SHA, check-run conclusion, and pull request URL.",
    collector: "delivery",
    freshness: "Collected for each publication.",
    cadence: "daily publication; 30-day scorecard window",
    leadingOrLagging: "leading",
    liveProofState: "Gate result only; not production live proof.",
  },
  {
    id: "delivery.first-pass-pass-count",
    label: "First-pass passing PRs",
    definition:
      "Pull requests with a passing first decisive required-check head.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "count",
    direction: "neutral",
    target: null,
    threshold: null,
    owner: "CTO / TekHub",
    source:
      "GitHub check-runs API for pull-request commits and config/ci/enrollment.json",
    provenance:
      "Pull request number, commit SHA, and required-check conclusions.",
    collector: "delivery",
    freshness: "Collected for each publication.",
    cadence: "daily publication; 30-day scorecard window",
    leadingOrLagging: "leading",
    liveProofState: "Gate result only; not production live proof.",
  },
  {
    id: "delivery.first-pass-fail-count",
    label: "First-pass failing PRs",
    definition:
      "Pull requests with a failing first decisive required-check head.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "count",
    direction: "neutral",
    target: null,
    threshold: null,
    owner: "CTO / TekHub",
    source:
      "GitHub check-runs API for pull-request commits and config/ci/enrollment.json",
    provenance:
      "Pull request number, commit SHA, and required-check conclusions.",
    collector: "delivery",
    freshness: "Collected for each publication.",
    cadence: "daily publication; 30-day scorecard window",
    leadingOrLagging: "leading",
    liveProofState: "Gate result only; not production live proof.",
  },
  {
    id: "delivery.first-pass-unknown-count",
    label: "First-pass unknown PRs",
    definition:
      "Pull requests without a decisive first-pass required-check head.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "count",
    direction: "neutral",
    target: null,
    threshold: null,
    owner: "CTO / TekHub",
    source:
      "GitHub check-runs API for pull-request commits and config/ci/enrollment.json",
    provenance:
      "Pull request number, examined commit SHAs, and check-run conclusions.",
    collector: "delivery",
    freshness: "Collected for each publication.",
    cadence: "daily publication; 30-day scorecard window",
    leadingOrLagging: "leading",
    liveProofState: "Gate result only; not production live proof.",
  },
  {
    id: "delivery.median-time-to-merge",
    label: "Median time to merge",
    definition:
      "Median elapsed hours from pull request creation to merge in the reporting window.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "hours",
    direction: "lower",
    target: null,
    threshold: null,
    owner: "CTO / TekHub",
    source: "GitHub pull request created_at and merged_at timestamps",
    provenance:
      "Included pull request numbers and their creation and merge timestamps.",
    collector: "delivery",
    freshness: "Collected for each publication.",
    cadence: "daily publication; 30-day scorecard window",
    leadingOrLagging: "lagging",
    liveProofState: "Merged state is not live proof.",
  },
  {
    id: "backlog.open-work",
    label: "Open backlog",
    definition:
      "Open repository issues and pull requests visible to the collector.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "count",
    direction: "lower",
    target: null,
    threshold: null,
    owner: "CEO / OrgHub",
    source: "GitHub open issues and pull requests APIs",
    provenance:
      "Open issue or pull request number, URL, labels, and created_at.",
    collector: "backlog",
    freshness: "Collected for each publication.",
    cadence: "daily publication",
    leadingOrLagging: "leading",
    liveProofState: "Backlog state is not live proof.",
  },
  {
    id: "backlog.open-issues",
    label: "Open issues",
    definition: "Open issues returned by the GitHub repository issues API.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "count",
    direction: "lower",
    target: null,
    threshold: null,
    owner: "CEO / OrgHub",
    source: "GitHub open issues API",
    provenance: "Open issue IDs and labels.",
    collector: "backlog",
    freshness: "Collected for each publication.",
    cadence: "daily publication",
    leadingOrLagging: "leading",
    liveProofState: "Backlog state is not live proof.",
  },
  {
    id: "backlog.open-pull-requests",
    label: "Open pull requests",
    definition:
      "Open pull requests returned by the GitHub repository pulls API.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "count",
    direction: "lower",
    target: null,
    threshold: null,
    owner: "CEO / OrgHub",
    source: "GitHub open pull requests API",
    provenance: "Open pull request IDs, labels, and created_at timestamps.",
    collector: "backlog",
    freshness: "Collected for each publication.",
    cadence: "daily publication",
    leadingOrLagging: "leading",
    liveProofState: "Backlog state is not live proof.",
  },
  {
    id: "backlog.inflow",
    label: "Backlog inflow",
    definition:
      "Issue and pull request records created during the reporting window.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "count",
    direction: "neutral",
    target: null,
    threshold: null,
    owner: "CEO / OrgHub",
    source: "GitHub issue-search API, created within the reporting window",
    provenance:
      "GitHub search result IDs and created_at timestamps; incomplete searches are not counted.",
    collector: "backlog",
    freshness: "Collected for each publication.",
    cadence: "daily publication; 30-day scorecard window",
    leadingOrLagging: "leading",
    liveProofState: "Repository work flow only; not live proof.",
  },
  {
    id: "backlog.outflow",
    label: "Backlog outflow",
    definition:
      "Issues closed and pull requests closed during the reporting window.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "count",
    direction: "neutral",
    target: null,
    threshold: null,
    owner: "CEO / OrgHub",
    source:
      "GitHub closed issue and pull request APIs, closed_at in the reporting window",
    provenance: "GitHub issue or pull request IDs and closed_at timestamps.",
    collector: "backlog",
    freshness: "Collected for each publication.",
    cadence: "daily publication; 30-day scorecard window",
    leadingOrLagging: "lagging",
    liveProofState: "Closure is not production live proof.",
  },
  {
    id: "backlog.age-distribution",
    label: "Open backlog age distribution",
    definition: "Open issues and pull requests grouped by age from created_at.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "text",
    direction: "neutral",
    target: null,
    threshold: null,
    owner: "CEO / OrgHub",
    source: "GitHub open issues and pull requests APIs, created_at timestamps",
    provenance:
      "Open item IDs, created_at timestamps, and the publication as-of date.",
    collector: "backlog",
    freshness: "Collected for each publication.",
    cadence: "daily publication",
    leadingOrLagging: "leading",
    liveProofState: "Backlog state is not live proof.",
  },
  {
    id: "backlog.blocked-work",
    label: "Blocked backlog items",
    definition:
      "Open issues or pull requests carrying the canonical blocked label.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "count",
    direction: "lower",
    target: null,
    threshold: null,
    owner: "CEO / OrgHub",
    source: "GitHub labels on open issues and pull requests",
    provenance:
      "Open item IDs and labels; absent canonical blocked label is not recorded.",
    collector: "backlog",
    freshness: "Collected for each publication.",
    cadence: "daily publication",
    leadingOrLagging: "leading",
    liveProofState: "Backlog state is not live proof.",
  },
  {
    id: "convergence.deprecated-code-references",
    label: "Deprecated code references",
    definition:
      "Occurrences of registered deprecated terms in scanned source and test files.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["BSC:learning", "COBIT:MEA"],
    unit: "count",
    direction: "lower",
    target: 0,
    targetSource:
      "docs/operations/cobit-balanced-scorecard.md, convergence target zero",
    threshold: null,
    owner: "CLO / GRCHub",
    source:
      "Repository src/ and tests/ text scan using the scorecard deprecated-term inventory",
    provenance: "Matched term and occurrence counts by source file class.",
    collector: "deprecation",
    freshness: "Collected for each publication.",
    cadence: "daily",
    leadingOrLagging: "leading",
    liveProofState: "Repository census only; not a live deployment claim.",
  },
  {
    id: "capability.residency-conformance",
    label: "Capability residency conformance",
    definition:
      "Owned files in a capability home divided by all files owned by that capability.",
    capabilityRefs: ["all-capabilities"],
    frameworkRefs: ["BSC:internal", "COBIT:APO"],
    unit: "percent",
    direction: "higher",
    target: 100,
    targetSource:
      "docs/operations/cobit-balanced-scorecard.md, residency target 100%",
    threshold: null,
    owner: "Owning capability lane",
    source:
      "docs/operations/cobit-balanced-scorecard.md, residency conformance definition",
    provenance:
      "Requires a machine-readable ownership inventory and its complete denominator.",
    collector: "residency",
    freshness:
      "Collected for each publication when the ownership inventory exists.",
    cadence: "daily",
    leadingOrLagging: "leading",
    liveProofState: "Repository ownership census; not live proof.",
  },
  {
    id: "capability.resident-source-files",
    label: "Source files in capability homes",
    definition:
      "Source file counts under each recorded capability home; counts do not establish ownership coverage.",
    capabilityRefs: ["all-capabilities"],
    frameworkRefs: ["BSC:internal", "COBIT:APO"],
    unit: "count",
    direction: "neutral",
    target: null,
    threshold: null,
    owner: "Owning capability lane",
    source: "src/supra/<capability>/",
    provenance:
      "Repository file paths under each source home, without a claim of complete ownership.",
    collector: "residency",
    freshness: "Collected for each publication.",
    cadence: "daily",
    leadingOrLagging: "leading",
    liveProofState: "Repository inventory only; not live proof.",
  },
  {
    id: "generation.definition-coverage",
    label: "Generated-surface coverage",
    definition:
      "Surfaces generated from joined capability definitions divided by inventoried surfaces.",
    capabilityRefs: ["all-capabilities"],
    frameworkRefs: ["BSC:internal", "BSC:learning", "COBIT:BAI"],
    unit: "percent",
    direction: "higher",
    target: null,
    threshold: null,
    owner: "CTO / TekHub",
    source:
      "Capability definitions, generator provenance, and a complete surface inventory",
    provenance:
      "Requires a complete machine-readable definition-to-surface inventory.",
    collector: "generation",
    freshness: "Collected for each publication when the inventory exists.",
    cadence: "daily",
    leadingOrLagging: "leading",
    liveProofState: "Generation provenance does not establish live proof.",
  },
  {
    id: "gateway.operation-coverage",
    label: "Gateway operation coverage",
    definition:
      "Operations served by the generated gateway divided by all inventoried operations.",
    capabilityRefs: ["all-capabilities"],
    frameworkRefs: ["BSC:internal", "COBIT:BAI"],
    unit: "percent",
    direction: "higher",
    target: null,
    threshold: null,
    owner: "CTO / TekHub",
    source:
      "Generated operation catalogue, gateway registrations, and complete operation inventory",
    provenance:
      "Requires a complete operation inventory and gateway registration join.",
    collector: "gateway",
    freshness: "Collected for each publication when the inventory exists.",
    cadence: "daily",
    leadingOrLagging: "leading",
    liveProofState: "Gateway registration does not establish live proof.",
  },
  {
    id: "agentic.capability-proof",
    label: "Agentic capability ownership and live proof",
    definition:
      "Agentic capability surfaces with recorded ownership, definition home, and live proof.",
    capabilityRefs: ["all-capabilities"],
    frameworkRefs: ["BSC:learning", "COBIT:APO"],
    unit: "percent",
    direction: "higher",
    target: null,
    threshold: null,
    owner: "CAIO / RSIHub",
    source: "Capability identity, definition, and live-proof evidence records",
    provenance:
      "Requires a complete capability-to-agentic-surface and live-proof join.",
    collector: "agentic",
    freshness: "Collected for each publication when evidence exists.",
    cadence: "daily",
    leadingOrLagging: "mixed",
    liveProofState: "Not recorded without a joined live-proof record.",
  },
  {
    id: "conformance.framework-process-gaps",
    label: "Framework and process conformance gaps",
    definition:
      "Open conformance gaps recorded against framework and process requirements.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["COBIT:MEA"],
    unit: "count",
    direction: "lower",
    target: null,
    threshold: null,
    owner: "CLO / GRCHub",
    source: "Machine-readable framework and process conformance inventory",
    provenance:
      "Requires a complete control-to-evidence conformance inventory.",
    collector: "conformance",
    freshness: "Collected for each publication when the inventory exists.",
    cadence: "daily",
    leadingOrLagging: "leading",
    liveProofState: "Conformance inventory is not live proof.",
  },
  {
    id: "convergence.duplicate-home-census",
    label: "Duplicate capability homes",
    definition:
      "Duplicate capability homes recorded by a complete ownership census.",
    capabilityRefs: ["all-capabilities"],
    frameworkRefs: ["BSC:learning", "COBIT:MEA"],
    unit: "count",
    direction: "lower",
    target: 0,
    targetSource:
      "docs/operations/cobit-balanced-scorecard.md, convergence target zero",
    threshold: null,
    owner: "Owning capability lane",
    source: "Complete capability ownership and file-residency census",
    provenance:
      "Requires a complete inventory of owned files and capability homes.",
    collector: "convergence",
    freshness: "Collected for each publication when the census exists.",
    cadence: "daily",
    leadingOrLagging: "leading",
    liveProofState: "Repository census only; not live proof.",
  },
  {
    id: "optimization.before-after-evidence",
    label: "Optimization before/after evidence",
    definition:
      "Optimization changes with measured before and after values, units, and evidence.",
    capabilityRefs: ["all-capabilities"],
    frameworkRefs: ["BSC:financial", "BSC:internal", "COBIT:EDM04"],
    unit: "count",
    direction: "higher",
    target: null,
    threshold: null,
    owner: "Owning capability lane",
    source: "Machine-readable optimization evidence register",
    provenance:
      "Requires comparable before/after values, unit, scope, and source evidence.",
    collector: "optimization",
    freshness: "Collected for each publication when the register exists.",
    cadence: "daily",
    leadingOrLagging: "lagging",
    liveProofState:
      "Measured optimization evidence does not itself establish live proof.",
  },
  {
    id: "framework.registered-measures",
    label: "Registered framework-mapped measures",
    definition:
      "Count of registered measures with at least one framework reference.",
    capabilityRefs: ["platform"],
    frameworkRefs: ["COBIT", "BSC"],
    unit: "count",
    direction: "neutral",
    target: null,
    threshold: null,
    owner: "CEO / OrgHub",
    source: "The scorecard measures registry",
    provenance: "Measure IDs and their registered framework references.",
    collector: "framework",
    freshness: "Registry version in the current publication.",
    cadence: "each registry change",
    leadingOrLagging: "leading",
    liveProofState: "Registry metadata only; not a framework appraisal.",
  },
]);

const MEASURE_UNITS = new Set(["count", "percent", "hours", "boolean", "text"]);
const MEASURE_DIRECTIONS = new Set(["higher", "lower", "neutral"]);
const MEASURE_TIMING = new Set(["leading", "lagging", "mixed"]);
const REQUIRED_STRINGS = [
  "id",
  "label",
  "definition",
  "unit",
  "direction",
  "owner",
  "source",
  "provenance",
  "collector",
  "freshness",
  "cadence",
  "leadingOrLagging",
  "liveProofState",
];

/**
 * Validate the registry at its boundary so malformed measures fail before collection or display.
 * @param {unknown} registry
 * @returns {registry is ScorecardMeasure[]}
 */
export function validateMeasureRegistry(registry) {
  if (!Array.isArray(registry))
    throw new TypeError("Measure registry must be an array.");
  const ids = new Set();
  for (const [index, measure] of registry.entries()) {
    if (!measure || typeof measure !== "object" || Array.isArray(measure)) {
      throw new TypeError(`Measure at index ${index} must be an object.`);
    }
    for (const field of REQUIRED_STRINGS) {
      if (typeof measure[field] !== "string" || !measure[field].trim()) {
        throw new TypeError(`Measure at index ${index} has invalid ${field}.`);
      }
    }
    if (ids.has(measure.id))
      throw new TypeError(`Duplicate measure id: ${measure.id}.`);
    ids.add(measure.id);
    if (!MEASURE_UNITS.has(measure.unit)) {
      throw new TypeError(`Measure ${measure.id} has invalid unit.`);
    }
    if (!MEASURE_DIRECTIONS.has(measure.direction)) {
      throw new TypeError(`Measure ${measure.id} has invalid direction.`);
    }
    if (!MEASURE_TIMING.has(measure.leadingOrLagging)) {
      throw new TypeError(
        `Measure ${measure.id} has invalid leadingOrLagging.`,
      );
    }
    for (const field of ["capabilityRefs", "frameworkRefs"]) {
      if (
        !Array.isArray(measure[field]) ||
        measure[field].length === 0 ||
        measure[field].some(
          (value) => typeof value !== "string" || !value.trim(),
        )
      ) {
        throw new TypeError(`Measure ${measure.id} has invalid ${field}.`);
      }
    }
    for (const field of ["target", "threshold"]) {
      const value = measure[field];
      if (
        value !== null &&
        (typeof value !== "number" || !Number.isFinite(value))
      ) {
        throw new TypeError(
          `Measure ${measure.id} has invalid ${field}; use null when not recorded.`,
        );
      }
      if (
        measure.unit === "percent" &&
        value !== null &&
        (value < 0 || value > 100)
      ) {
        throw new TypeError(
          `Measure ${measure.id} ${field} must be between 0 and 100.`,
        );
      }
    }
    if (
      measure.target !== null &&
      (typeof measure.targetSource !== "string" || !measure.targetSource.trim())
    ) {
      throw new TypeError(
        `Measure ${measure.id} needs targetSource for its recorded target.`,
      );
    }
  }
  return true;
}

validateMeasureRegistry(SCORECARD_MEASURES);
