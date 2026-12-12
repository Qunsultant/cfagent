/** @vitest-environment jsdom */
import { describe, it, expect, vi, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { WorkflowJobsPanel, type WorkflowJobRow } from "../src/client/WorkflowJobsPanel";
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
export function jobRow(over: Partial<WorkflowJobRow> = {}): WorkflowJobRow {
  return { jobId:"yahoo-nasdaq100-quotes", name:"Quotes", family:"feed", providerId:"yahoo", dataset:"quotes",
    runInputs:[], consumers:[], universeLabel:"Nasdaq-100", state:"idle", stuck:false, runStartedAt:null,
    currentRunId:null, lastRun:null, output:null, schedule:null, nextScheduledRun:null, chain:null, ...over };
}
let container: HTMLDivElement; let root: Root;
export const calls: Array<{url:string;method:string;body?:string}> = [];
export async function renderJobs(jobs: WorkflowJobRow[], runResult: unknown = {jobId:jobs[0]?.jobId,runId:"r1",state:"completed",error:null}, runStatus=200) {
  calls.length=0;
  vi.stubGlobal("fetch", vi.fn(async (input: unknown, init?: RequestInit) => {
    const url=String(input); const method=(init?.method??"GET").toUpperCase();
    calls.push({url,method,body:typeof init?.body==="string"?init.body:undefined});
    if (url.includes("/api/workflow-runs/catalogue")) return Response.json({count:jobs.length,jobs});
    if (url.includes("/api/workflow-runs/run")) return Response.json(runResult,{status:runStatus});
    if (url.includes("/api/workflow-runs/control")) return Response.json({state:"cancelled"});
    throw new Error(`unstubbed ${method} ${url}`);
  }));
  container=document.createElement("div"); document.body.appendChild(container);
  root=createRoot(container);
  await act(async()=>{ root.render(<WorkflowJobsPanel/>); });
  await act(async()=>{ await new Promise(r=>setTimeout(r,30)); });
  return container;
}
export function cleanupJobs(){ act(()=>root?.unmount()); container?.remove(); vi.unstubAllGlobals(); }
