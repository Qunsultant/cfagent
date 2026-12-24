/** #8470 DO exit batch: Trading 4->3, Research slice, IdP regression. */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
const read=(p:string)=>readFileSync(p,"utf8");
describe("do exit batch #8470",()=>{
 it("bound DO expected=actual 3; v22 deletes TradingAgent only",()=>{
  const w=read("wrangler.jsonc");
  const bound=[...w.matchAll(/"name": "([A-Z_]+_AGENT)", "class_name": "(\w+)"/g)].map(m=>m[2]);
  expect(bound.sort()).toEqual(["OrchestratorAgent","ResearchAgent","ScheduledAgent"].sort());
  expect(w).toContain('{ "tag": "v22", "deleted_classes": ["TradingAgent"] }');
  expect(w).not.toContain('"name": "TRADING_AGENT"');
 });
 it("no TradingAgent DO class/export/stub in src",()=>{
  expect(read("src/agents/trading-agent.ts")).not.toMatch(/class TradingAgent|getTradingAgentStub|TRADING_AGENT/);
  expect(read("src/server/exports.ts")).not.toMatch(/export \{ TradingAgent \}/);
  expect(read("src/a2a/resolution.ts")).toContain('workerHandler: "trading"');
 });
 it("research capture off ctx.storage (8 sites -> R2)",()=>{
  const s=read("src/agents/research-agent.ts");
  expect(s).not.toContain("this.ctx.storage");
  expect(s).toContain("createR2CaptureBlobStorage");
 });
 it("IdP route uses D1 resolveSupraSec, no missing RPC",()=>{
  const s=read("src/supra/suprasec/doors/authHandlers.ts");
  expect(s).not.toContain("getIdpProfileConfig()");
  expect(s).not.toContain("setIdpProfileConfig(");
  expect(s).toContain("readIdpProfileConfig");
 });
});
