/** #8470/#8444: tenant research reads/config/artifacts in Worker (explicit login, D1/R2). Binding stays for turn/ledger/A2A/discovery; ledger async-cast remainder #8472. */
import { resolveAgentDbBinding } from "../data/d1RetentionAdapters";
import { createResearchStorePorts } from "../data/createResearchStorePorts";
import { createResearchStorePortsFromD1 } from "../data/createResearchStoreD1Ports";
import { RESEARCH_CONFIG_DEFAULTS, loadResearchConfig, saveResearchConfig, type ResearchConfig } from "./researchConfig";
import type { ResearchReport, TriggerSource } from "./researchPipeline";
import type { Env } from "../types";

export interface ResearchRunSummary { runId: string; trigger: TriggerSource; userLogin: string; createdAt: string; rulesVersion: string; ideas: number; watchlist: number; rejected: number; summary: string; }
export function parseResearchReportJson(value: unknown): ResearchReport | null {
  try { const parsed = typeof value === "string" ? JSON.parse(value) as unknown : value;
    if (!parsed || typeof parsed !== "object") return null;
    const report = parsed as ResearchReport;
    return typeof report.runId === "string" && report.runId.length > 0 ? report : null;
  } catch { return null; }
}
export function researchRunSummaryFromReport(report: ResearchReport): ResearchRunSummary {
  return { runId: report.runId, trigger: report.trigger, userLogin: report.userLogin, createdAt: report.createdAt, rulesVersion: report.rulesVersion, ideas: report.ideas?.length ?? 0, watchlist: report.watchlist?.length ?? 0, rejected: report.rejected?.length ?? 0, summary: report.summary };
}
function explicitLogin(v: string | undefined | null): string | null {
  if (typeof v !== "string") return null; const t = v.trim();
  return t.length === 0 || t === "default" ? null : v;
}
export async function loadResearchConfigForEnv(env: Env): Promise<ResearchConfig> {
  const ports = createResearchStorePortsFromD1(env);
  return ports ? loadResearchConfig(ports.settings) : { ...RESEARCH_CONFIG_DEFAULTS };
}
export async function saveResearchConfigForEnv(env: Env, patch: Partial<ResearchConfig>): Promise<{ config: ResearchConfig; errors: string[] }> {
  const ports = createResearchStorePortsFromD1(env);
  if (!ports) return { config: { ...RESEARCH_CONFIG_DEFAULTS }, errors: ["research store unavailable: AGENT_DB is not bound"] };
  return saveResearchConfig(ports.settings, patch);
}
export async function getResearchLatestForUser(env: Env, userLogin: string): Promise<ResearchReport | null> {
  const login = explicitLogin(userLogin); if (!login) return null;
  try { const values = await createResearchStorePorts(resolveAgentDbBinding(env)).runs.listReportJsonValuesForUser(login, 1);
    return values.length === 0 ? null : parseResearchReportJson(values[0]); } catch { return null; }
}
export async function getResearchHistoryForUser(env: Env, userLogin: string): Promise<ResearchRunSummary[]> {
  const login = explicitLogin(userLogin); if (!login) return [];
  try { const values = await createResearchStorePorts(resolveAgentDbBinding(env)).runs.listReportJsonValuesForUser(login, 20);
    return values.map(parseResearchReportJson).filter((r): r is ResearchReport => r !== null).map(researchRunSummaryFromReport); } catch { return []; }
}
export async function getResearchArtifactForUser(env: Env, userLogin: string, kind: "pdf" | "xlsx" | "csv", key: string): Promise<{ bytes: Uint8Array; fileName: string } | null> {
  if (!explicitLogin(userLogin)) return null;
  try {
    if (kind === "pdf") { const { getReportPdf } = await import("@supra/doc/storage");
      return await getReportPdf(env, key === "latest" ? "research:pdf:latest" : key); }
    const { fetchSupraDocArtifact } = await import("@supra/doc");
    const found = await fetchSupraDocArtifact({ env }, key);
    return found ? { bytes: found.bytes, fileName: found.fileName } : null;
  } catch { return null; }
}
