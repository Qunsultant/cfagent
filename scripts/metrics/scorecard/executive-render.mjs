import {
  SCORECARD_FRAMEWORKS,
  SCORECARD_MEASURES,
  validateMeasureRegistry,
} from "./measures.mjs";
import { escapeHtml } from "./core.mjs";

const NOT_RECORDED = "not recorded";
const htmlJson = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const printable = (value) =>
  value === null || value === undefined ? NOT_RECORDED : value;

function formatMeasureValue(value, unit) {
  if (value === null || value === undefined) return NOT_RECORDED;
  if (unit === "percent") return `${Number(value).toFixed(1)}%`;
  if (unit === "hours") return `${Number(value).toFixed(1)} hours`;
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return Object.entries(value)
      .map(([key, count]) => `${key}: ${count}`)
      .join("; ");
  }
  return String(value);
}

function readMeasure(measure, readings) {
  const reading = readings.find((item) => item.id === measure.id);
  return {
    ...measure,
    value: reading?.value ?? null,
    numerator: reading?.numerator ?? null,
    denominator: reading?.denominator ?? null,
    reason: reading
      ? reading.reason ||
        (reading.value === null
          ? "Source evidence is not recorded."
          : "Collected.")
      : "Collector did not return a reading.",
    collectedAt: reading?.collectedAt ?? null,
    evidence: reading?.evidence ?? null,
  };
}

function frameworkRows(measures) {
  const byFramework = new Map();
  for (const measure of measures) {
    for (const ref of measure.frameworkRefs) {
      const [framework, reference] = ref.split(":", 2);
      const row = byFramework.get(framework) || {
        framework,
        references: new Set(),
        unclassifiedReferences: new Set(),
        measures: new Set(),
      };
      const catalogue = SCORECARD_FRAMEWORKS[framework];
      if (catalogue?.references.includes(reference))
        row.references.add(reference);
      else row.unclassifiedReferences.add(reference || "not specified");
      row.measures.add(measure.id);
      byFramework.set(framework, row);
    }
  }
  return [...byFramework.values()].map((row) => ({
    framework: row.framework,
    label: SCORECARD_FRAMEWORKS[row.framework]?.label || row.framework,
    mappedReferences: row.references.size,
    registeredMeasures: row.measures.size,
    objectiveTotal:
      SCORECARD_FRAMEWORKS[row.framework]?.references.length ?? null,
    coverage: SCORECARD_FRAMEWORKS[row.framework]
      ? (row.references.size * 100) /
        SCORECARD_FRAMEWORKS[row.framework].references.length
      : null,
    unclassifiedReferences: [...row.unclassifiedReferences],
    source: SCORECARD_FRAMEWORKS[row.framework]?.source || NOT_RECORDED,
    reason: row.unclassifiedReferences.size
      ? `Broad or unknown references are not counted as objective coverage: ${[...row.unclassifiedReferences].join(", ")}.`
      : null,
  }));
}

function goalsDistance(measures) {
  return measures.map((measure) => {
    if (measure.target === null) {
      return { ...measure, distance: null, goalState: NOT_RECORDED };
    }
    if (measure.value === null) {
      return { ...measure, distance: null, goalState: NOT_RECORDED };
    }
    const distance =
      measure.direction === "higher"
        ? measure.target - measure.value
        : measure.direction === "lower"
          ? measure.value - measure.target
          : measure.value - measure.target;
    return {
      ...measure,
      distance,
      goalState: distance <= 0 ? "achieved" : "not achieved",
    };
  });
}

function goalVerdictCounts(model) {
  return model.goalsDistance.reduce(
    (counts, measure) => {
      if (measure.goalState === "achieved") counts.achieved += 1;
      else if (measure.goalState === "not achieved") counts.notAchieved += 1;
      else counts.notRecorded += 1;
      return counts;
    },
    { achieved: 0, notAchieved: 0, notRecorded: 0 },
  );
}

function collectorProvenanceCounts(model) {
  const counts = new Map();
  for (const measure of model.measures) {
    const row = counts.get(measure.collector) || {
      recorded: 0,
      notRecorded: 0,
    };
    row[measure.value === null ? "notRecorded" : "recorded"] += 1;
    counts.set(measure.collector, row);
  }
  return [...counts.entries()].map(([collector, values]) => ({
    collector,
    ...values,
  }));
}

export function buildExecutiveDashboardModel(input = {}) {
  validateMeasureRegistry(SCORECARD_MEASURES);
  const dashboard = input.dashboard || {};
  const rawMeasures = dashboard.measures || input.measures || [];
  const measures = SCORECARD_MEASURES.map((measure) =>
    readMeasure(measure, rawMeasures),
  );
  const byId = new Map(measures.map((measure) => [measure.id, measure]));
  const goals = goalsDistance(measures);
  const evaluableGoals = goals.filter(
    (measure) => measure.target !== null && measure.value !== null,
  );
  const verdict =
    evaluableGoals.length === 0
      ? NOT_RECORDED
      : evaluableGoals.some((measure) => measure.goalState === "not achieved")
        ? "not achieved"
        : "achieved";
  const framework = frameworkRows(measures);
  const backlogSource = dashboard.backlog || {
    openIssues: null,
    openPullRequests: null,
    total: null,
    inflow: null,
    outflow: null,
    ageBands: null,
    blocked: null,
    reason: "GitHub open-work data was not supplied to this collector.",
  };
  const backlog = {
    ...backlogSource,
    openIssues: byId.get("backlog.open-issues")?.value ?? null,
    openPullRequests: byId.get("backlog.open-pull-requests")?.value ?? null,
    total: byId.get("backlog.open-work")?.value ?? null,
    inflow: byId.get("backlog.inflow")?.value ?? null,
    outflow: byId.get("backlog.outflow")?.value ?? null,
    ageBands: byId.get("backlog.age-distribution")?.value ?? null,
    blocked: byId.get("backlog.blocked-work")?.value ?? null,
  };
  const gapInventory = (dashboard.gapInventory || []).map((gap) => {
    const measure = byId.get(gap.measureId);
    return {
      ...gap,
      value: measure?.value ?? null,
      reason:
        measure?.reason || gap.reason || "Source evidence is not recorded.",
    };
  });
  const residencyEvidence = byId.get(
    "capability.resident-source-files",
  )?.evidence;
  const residentCounts = new Map(
    (Array.isArray(residencyEvidence) ? residencyEvidence : []).map((entry) => [
      entry.name,
      entry.residentSourceFiles,
    ]),
  );
  const capabilityDeliveryEvidence = byId.get(
    "delivery.capability-attributed-prs",
  )?.evidence;
  const capabilityDelivery = new Map(
    (Array.isArray(capabilityDeliveryEvidence)
      ? capabilityDeliveryEvidence
      : []
    ).map((entry) => [entry.name, entry.delivery]),
  );
  return {
    schema: "orghub-scorecard/2",
    title: "OrgHub Operational Excellence Dashboard",
    owner: "CEO / OrgHub",
    asOf: dashboard.asOf || input.windowEnd || null,
    window: { start: input.windowStart || null, end: input.windowEnd || null },
    verdict: {
      value: verdict,
      reason:
        evaluableGoals.length === 0
          ? "No recorded target has a current reading."
          : `${evaluableGoals.length} registered target(s) have current readings.`,
      evaluatedTargets: evaluableGoals.length,
    },
    goalsDistance: goals,
    goalVerdictCounts: goalVerdictCounts({ goalsDistance: goals }),
    gapInventory,
    capabilities: (dashboard.capabilityScorecard || []).map((capability) => ({
      ...capability,
      residentSourceFiles: residentCounts.get(capability.name) ?? null,
      delivery: capabilityDelivery.get(capability.name) ?? NOT_RECORDED,
    })),
    delivery: {
      mergedPrs: byId.get("delivery.merged-prs")?.value ?? null,
      firstPass: {
        pass: byId.get("delivery.first-pass-pass-count")?.value ?? null,
        fail: byId.get("delivery.first-pass-fail-count")?.value ?? null,
        unknown: byId.get("delivery.first-pass-unknown-count")?.value ?? null,
      },
      medianHours: byId.get("delivery.median-time-to-merge")?.value ?? null,
      measures: measures.filter((measure) =>
        measure.id.startsWith("delivery."),
      ),
      provenance: "GitHub pull request records in the reporting window.",
    },
    backlog,
    framework,
    trend: dashboard.trend || [],
    measures,
    provenance: measures.map((measure) => ({
      id: measure.id,
      label: measure.label,
      source: measure.source,
      collector: measure.collector,
      freshness: measure.freshness,
      collectedAt: measure.collectedAt,
      evidence: measure.evidence,
      reason: measure.reason,
    })),
    provenanceCounts: collectorProvenanceCounts({ measures }),
  };
}

function table(headers, rows, rowValues) {
  const head = headers
    .map((item) => `<th scope="col">${escapeHtml(item)}</th>`)
    .join("");
  const body = rows.length
    ? rows
        .map(
          (row) =>
            `<tr>${rowValues(row)
              .map((value) => `<td>${escapeHtml(printable(value))}</td>`)
              .join("")}</tr>`,
        )
        .join("")
    : `<tr><td colspan="${headers.length}">${NOT_RECORDED}</td></tr>`;
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

function chartSection(
  id,
  title,
  description,
  rows,
  headers,
  rowValues,
  extraChart = "",
) {
  const fallback = table(headers, rows, rowValues);
  return `<section id="${id}" aria-labelledby="${id}-heading">
    <h2 id="${id}-heading">${escapeHtml(title)}</h2>
    <p>${escapeHtml(description)}</p>
    <div class="chart" id="${id}-chart" aria-hidden="true"></div>
    <div class="chart-status" id="${id}-status" role="status" aria-live="polite">Chart data is also available in the table.</div>
    ${extraChart}
    <div class="table-wrap">${fallback}</div>
  </section>`;
}

export function buildExecutiveChartOptions(model) {
  const goals = model.goalsDistance.filter(
    (measure) => measure.target !== null,
  );
  const knownGaps = model.gapInventory.filter(
    (gap) => typeof gap.value === "number" && Number.isFinite(gap.value),
  );
  const capabilityRows = model.capabilities.filter(
    (capability) => typeof capability.residentSourceFiles === "number",
  );
  const capabilityDeliveryRows = model.capabilities.filter(
    (capability) =>
      typeof capability.mergedPullRequests === "number" ||
      typeof capability.openPullRequests === "number",
  );
  const backlogBands = model.backlog.ageBands;
  const recordedTrend = model.trend.filter(
    (point) => typeof point.value === "number" && Number.isFinite(point.value),
  );
  const delivery = model.delivery.firstPass;
  const verdict = model.goalVerdictCounts;
  const provenance = model.provenanceCounts;
  return {
    verdict: {
      tooltip: { trigger: "item" },
      legend: { data: ["Achieved", "Not achieved", NOT_RECORDED] },
      series: [
        {
          name: "Recorded target outcomes",
          type: "pie",
          radius: ["42%", "72%"],
          data: [
            { name: "Achieved", value: verdict.achieved },
            { name: "Not achieved", value: verdict.notAchieved },
            { name: NOT_RECORDED, value: verdict.notRecorded },
          ],
        },
      ],
    },
    "goals-distance": {
      tooltip: { trigger: "axis" },
      legend: { data: ["Current", "Recorded target"] },
      grid: { containLabel: true },
      xAxis: { type: "value" },
      yAxis: { type: "category", data: goals.map((measure) => measure.label) },
      series: [
        {
          name: "Current",
          type: "bar",
          data: goals.map((measure) => measure.value),
        },
        {
          name: "Recorded target",
          type: "bar",
          data: goals.map((measure) => measure.target),
        },
      ],
    },
    gaps: {
      tooltip: { trigger: "axis" },
      grid: { containLabel: true },
      xAxis: { type: "value" },
      yAxis: { type: "category", data: knownGaps.map((gap) => gap.category) },
      series: [
        {
          name: "Recorded gap evidence",
          type: "bar",
          data: knownGaps.map((gap) => gap.value),
        },
      ],
    },
    "per-capability": {
      tooltip: { trigger: "axis" },
      grid: { containLabel: true },
      xAxis: { type: "value" },
      yAxis: {
        type: "category",
        data: capabilityRows.map((capability) => capability.name),
      },
      series: [
        {
          name: "Source files in capability home",
          type: "bar",
          data: capabilityRows.map(
            (capability) => capability.residentSourceFiles,
          ),
        },
      ],
    },
    "capability-delivery": {
      tooltip: { trigger: "axis" },
      legend: { data: ["Merged PRs", "Open PRs"] },
      grid: { containLabel: true },
      xAxis: { type: "value" },
      yAxis: {
        type: "category",
        data: capabilityDeliveryRows.map((row) => row.name),
      },
      series: [
        {
          name: "Merged PRs",
          type: "bar",
          data: capabilityDeliveryRows.map(
            (row) => row.mergedPullRequests ?? null,
          ),
        },
        {
          name: "Open PRs",
          type: "bar",
          data: capabilityDeliveryRows.map(
            (row) => row.openPullRequests ?? null,
          ),
        },
      ],
    },
    delivery: {
      tooltip: { trigger: "axis" },
      xAxis: {
        type: "category",
        data: ["Merged total", "Passing", "Failing", "Unknown"],
      },
      yAxis: { type: "value" },
      series: [
        {
          name: "Pull requests",
          type: "bar",
          data: [
            model.delivery.mergedPrs,
            delivery.pass,
            delivery.fail,
            delivery.unknown,
          ],
        },
      ],
    },
    backlog: {
      tooltip: { trigger: "axis" },
      xAxis: {
        type: "category",
        data: [
          "Open issues",
          "Open pull requests",
          "Total open work",
          "Inflow",
          "Outflow",
          "Blocked",
          ...(backlogBands ? Object.keys(backlogBands) : []),
        ],
      },
      yAxis: { type: "value" },
      series: [
        {
          name: "Backlog counts",
          type: "bar",
          data: [
            model.backlog.openIssues,
            model.backlog.openPullRequests,
            model.backlog.total,
            model.backlog.inflow,
            model.backlog.outflow,
            model.backlog.blocked,
            ...(backlogBands ? Object.values(backlogBands) : []),
          ],
        },
      ],
    },
    framework: {
      tooltip: { trigger: "axis" },
      xAxis: {
        type: "category",
        data: model.framework.map((row) => row.label),
      },
      yAxis: {
        type: "value",
        min: 0,
        max: 100,
        axisLabel: { formatter: "{value}%" },
      },
      series: [
        {
          name: "Registered reference coverage",
          type: "bar",
          data: model.framework.map((row) => row.coverage),
        },
      ],
    },
    trend: {
      tooltip: { trigger: "axis" },
      xAxis: {
        type: "category",
        data: recordedTrend.map((point) => point.asOf),
      },
      yAxis: { type: "value" },
      series: [
        {
          name: recordedTrend[0]?.label || "Recorded measure",
          type: "line",
          connectNulls: false,
          data: recordedTrend.map((point) => point.value),
        },
      ],
    },
    provenance: {
      tooltip: { trigger: "axis" },
      legend: { data: ["Recorded", NOT_RECORDED] },
      grid: { containLabel: true },
      xAxis: { type: "category", data: provenance.map((row) => row.collector) },
      yAxis: { type: "value" },
      series: [
        {
          name: "Recorded",
          type: "bar",
          data: provenance.map((row) => row.recorded),
        },
        {
          name: NOT_RECORDED,
          type: "bar",
          data: provenance.map((row) => row.notRecorded),
        },
      ],
    },
  };
}

export function buildOrgDashboardSnapshot(input) {
  return buildExecutiveDashboardModel(input);
}

export function buildOrgDashboardHtml(input) {
  const model = buildExecutiveDashboardModel(input);
  const numeric = (measure) => formatMeasureValue(measure.value, measure.unit);
  const target = (measure) => formatMeasureValue(measure.target, measure.unit);
  const sections = [
    `<section id="verdict" aria-labelledby="verdict-heading">
      <h2 id="verdict-heading">Executive verdict</h2>
      <p class="verdict" data-verdict="${escapeHtml(model.verdict.value)}">${escapeHtml(model.verdict.value)}</p>
      <p>${escapeHtml(model.verdict.reason)}</p>
      <p>As of ${escapeHtml(printable(model.asOf))}. Merged is not live; unknown is not recorded.</p>
      <div class="chart" id="verdict-chart" aria-hidden="true"></div>
      <div class="chart-status" id="verdict-status" role="status" aria-live="polite">Verdict counts are also available in the table.</div>
      <div class="table-wrap">${table(
        ["Target outcome", "Measure count"],
        [
          { outcome: "Achieved", count: model.goalVerdictCounts.achieved },
          {
            outcome: "Not achieved",
            count: model.goalVerdictCounts.notAchieved,
          },
          { outcome: NOT_RECORDED, count: model.goalVerdictCounts.notRecorded },
        ],
        (item) => [item.outcome, item.count],
      )}</div>
    </section>`,
    chartSection(
      "goals-distance",
      "Goals-distance",
      "Only targets recorded in the measures registry are compared. A missing target or current value is not recorded.",
      model.goalsDistance,
      ["Measure", "Current", "Recorded target", "Distance", "Goal state"],
      (item) => [
        item.label,
        numeric(item),
        target(item),
        item.distance === null
          ? NOT_RECORDED
          : `${item.distance > 0 ? "+" : ""}${formatMeasureValue(item.distance, item.unit)}`,
        item.goalState,
      ],
    ),
    chartSection(
      "gaps",
      "Gap inventory",
      "Known repository evidence and unrecorded sources are shown separately; unknown gaps are not treated as zero.",
      model.gapInventory,
      ["Gap category", "Evidence", "Value", "Reason"],
      (item) => [item.category, item.evidence, item.value, item.reason],
    ),
    chartSection(
      "per-capability",
      "Per-capability scorecard",
      "Repository identity and delivery evidence are reported per capability. Maturity and goals remain not recorded until assessed and registered.",
      model.capabilities,
      [
        "Capability",
        "Owner",
        "Hub",
        "Source files in home",
        "Maturity",
        "Goals",
        "Merged PRs",
        "Open PRs",
        "Delivery evidence",
      ],
      (item) => [
        item.name,
        item.owner,
        item.hub,
        item.residentSourceFiles,
        item.maturity,
        item.goals,
        item.mergedPullRequests,
        item.openPullRequests,
        item.delivery,
      ],
      `<div class="chart" id="capability-delivery-chart" aria-hidden="true"></div>
      <div class="chart-status" id="capability-delivery-status" role="status" aria-live="polite">Capability-attributed delivery counts are also available in the table.</div>`,
    ),
    chartSection(
      "delivery",
      "Delivery",
      "Merged pull requests and first-pass gate evidence for the reporting window.",
      model.delivery.measures.map((measure) => ({
        measure: measure.label,
        value: formatMeasureValue(measure.value, measure.unit),
        reason: measure.reason,
      })),
      ["Measure", "Value"],
      (item) => [item.measure, item.value],
    ),
    chartSection(
      "backlog",
      "Backlog flow",
      "Open issues, pull requests, work age, and blocked state from GitHub. Missing API evidence is not recorded.",
      [
        { measure: "Open issues", value: model.backlog.openIssues },
        {
          measure: "Open pull requests",
          value: model.backlog.openPullRequests,
        },
        { measure: "Total open work", value: model.backlog.total },
        { measure: "Inflow", value: model.backlog.inflow },
        { measure: "Outflow", value: model.backlog.outflow },
        { measure: "Blocked work", value: model.backlog.blocked },
        ...Object.entries(model.backlog.ageBands || {}).map(
          ([measure, value]) => ({ measure, value }),
        ),
      ],
      ["Measure", "Value"],
      (item) => [item.measure, item.value],
    ),
    chartSection(
      "framework",
      "Framework mapping",
      "Registered framework references and mapped measures are counted. Complete framework reference totals, coverage, and appraisal levels are not recorded.",
      model.framework,
      [
        "Framework",
        "Mapped references",
        "Registered measures",
        "Reference catalogue total",
        "Coverage",
        "Unclassified references",
        "Source",
        "Reason",
      ],
      (item) => [
        item.label,
        item.mappedReferences,
        item.registeredMeasures,
        item.objectiveTotal,
        item.coverage === null ? NOT_RECORDED : `${item.coverage.toFixed(1)}%`,
        item.unclassifiedReferences.join(", ") || NOT_RECORDED,
        item.source,
        item.reason,
      ],
    ),
    chartSection(
      "trend",
      "Trend",
      "Only archived readings with matching measure IDs are plotted; absent historic readings are not interpolated.",
      model.trend,
      ["As of", "Measure", "Value", "Source"],
      (item) => [item.asOf, item.label, item.value, item.source],
    ),
    chartSection(
      "provenance",
      "Provenance",
      "Every registered measure carries a source, collector, freshness statement, and current collection outcome.",
      model.provenance,
      [
        "Measure",
        "Source",
        "Collector",
        "Freshness",
        "Collected at",
        "Evidence",
        "Outcome",
      ],
      (item) => [
        item.label,
        item.source,
        item.collector,
        item.freshness,
        item.collectedAt,
        item.evidence,
        item.reason,
      ],
    ),
  ].join("\n");
  const chartOptions = buildExecutiveChartOptions(model);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><title>${escapeHtml(model.title)}</title>
<style>
:root{font:16px/1.5 system-ui,sans-serif;color-scheme:light dark;--ink:#172536;--paper:#fff;--line:#d6dee7;--accent:#0e7c7b}
@media(prefers-color-scheme:dark){:root{--ink:#edf3f8;--paper:#13202e;--line:#33475c;--accent:#2bb3a3}}
*{box-sizing:border-box}body{margin:0;background:#eef1f5;color:var(--ink)}main{max-width:1200px;margin:auto;padding:1rem}
header,section{background:var(--paper);border:1px solid var(--line);border-radius:.8rem;margin:1rem 0;padding:1.2rem}
h1,h2{line-height:1.2}h2{font-size:1.4rem;margin-top:0}.verdict{font-weight:700;text-transform:uppercase}
nav{display:flex;flex-wrap:wrap;gap:.8rem}a{color:var(--accent)}.chart{width:100%;height:260px}
.chart-status{color:#5b6b7c;font-size:.9rem}.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:.92rem}
th,td{text-align:left;vertical-align:top;padding:.55rem;border-bottom:1px solid var(--line);overflow-wrap:anywhere}
th{font-size:.8rem;text-transform:uppercase}.source{color:#5b6b7c}.small{font-size:.9rem}
@media(max-width:700px){main{padding:.5rem}header,section{padding:.9rem}table{font-size:.82rem}}
</style></head><body><main>
<header><p class="small">OrgHub · CEO-owned · ${escapeHtml(printable(model.asOf))}</p>
<h1>${escapeHtml(model.title)}</h1><p>Measure registry-driven executive scorecard. Unknown values are shown as not recorded.</p>
<nav aria-label="Dashboard sections"><a href="#verdict">Verdict</a><a href="#goals-distance">Goals-distance</a>
<a href="#gaps">Gaps</a><a href="#per-capability">Capabilities</a><a href="#delivery">Delivery</a>
<a href="#backlog">Backlog</a><a href="#framework">Framework</a><a href="#trend">Trend</a><a href="#provenance">Provenance</a></nav>
<p class="source">Window: ${escapeHtml(printable(model.window.start))} to ${escapeHtml(printable(model.window.end))}</p></header>
${sections}
<footer><p class="small">Generated from ${escapeHtml(model.measures.length)} registered measures. ECharts runtime is served from this archive beside the HTML. Merged is not live proof.</p></footer>
<script src="./echarts.min.js"></script>
<script id="scorecard-data" type="application/json">${htmlJson(model)}</script>
<script id="scorecard-chart-options" type="application/json">${htmlJson(chartOptions)}</script>
<script>
(function(){
  const model=JSON.parse(document.getElementById("scorecard-data").textContent);
  const options=JSON.parse(document.getElementById("scorecard-chart-options").textContent);
  if(typeof window.echarts!=="object"){document.querySelectorAll(".chart-status").forEach((node)=>node.textContent="ECharts runtime unavailable; the complete data table remains available.");return;}
  for(const [name,option] of Object.entries(options)){
    const node=document.getElementById(name+"-chart");
    if(!node)continue;
    const chart=window.echarts.init(node,null,{renderer:"canvas"});
    chart.setOption(option);
    window.addEventListener("resize",()=>chart.resize());
    document.getElementById(name+"-status").textContent="ECharts visualization shown; the data table below is the accessible fallback.";
  }
})();
</script>
</main></body></html>`;
}
