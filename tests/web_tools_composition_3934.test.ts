/**
 * Issue #3934 / #8143 — web tools on the headless surfaces.
 * BrowserAgent/SandboxAgent DO classes are retired (#8143); their
 * Worker executors carry web_fetch/web_search behind the same
 * capability gate (isSurfaceCapabilityEnabled), refusing by name
 * when withdrawn by configuration.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { createBrowserWorkerExecutor } from "../src/agents/browserA2aDispatch";
import { createSandboxWorkerExecutor } from "../src/agents/sandboxA2aDispatch";
import { resolveAgentCapabilityManifest } from "../src/actors/capabilityManifest";
import type { Env } from "../src/types";

afterEach(() => {
  vi.unstubAllGlobals();
});

const browser = (env: Record<string, unknown> = {}) =>
  createBrowserWorkerExecutor(env as unknown as Env);
const sandbox = (env: Record<string, unknown> = {}) =>
  createSandboxWorkerExecutor(env as unknown as Env);

const stubPage = (body = "plain body") =>
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(body, { status: 200, headers: { "content-type": "text/plain" } }),
  );

describe("headless Worker surfaces carry the web tools (#3934, #8143)", () => {
  it("both executors expose fetchWeb and searchWeb", () => {
    expect(typeof browser().fetchWeb).toBe("function");
    expect(typeof browser().searchWeb).toBe("function");
    expect(typeof sandbox().fetchWeb).toBe("function");
    expect(typeof sandbox().searchWeb).toBe("function");
  });

  it("web_fetch executes real content through the browser executor", async () => {
    stubPage("browser path body");
    const out = await browser().fetchWeb("https://example.com/b");
    expect(JSON.stringify(out)).toContain("browser path body");
  });

  it("web_fetch executes real content through the sandbox executor", async () => {
    stubPage("sandbox path body");
    const out = await sandbox().fetchWeb("https://example.com/s");
    expect(JSON.stringify(out)).toContain("sandbox path body");
  });

  it("web_search keeps its named failure on both surfaces", async () => {
    for (const agent of [
      browser({ WEB_SEARCH_PROVIDERS: "" }),
      sandbox({ WEB_SEARCH_PROVIDERS: "" }),
    ]) {
      const out = await agent.searchWeb("aapl");
      expect(out).toMatchObject({ ok: false, error: "web_search_provider_not_configured" });
    }
  });

  it("the capability gate withdraws each operation per surface, by name", async () => {
    await expect(
      browser({ AGENT_CAPABILITIES_DISABLED: "*:webSearch" }).searchWeb("aapl"),
    ).rejects.toThrow(/webSearch.*disabled by configuration/);
    await expect(
      sandbox({ AGENT_CAPABILITIES_DISABLED: "*:webFetch" }).fetchWeb("https://example.com"),
    ).rejects.toThrow(/webFetch.*disabled by configuration/);
    // Independent gates: disabling webFetch leaves web_search serving
    // (named provider failure, not a capability refusal).
    const out = await browser({
      AGENT_CAPABILITIES_DISABLED: "*:webFetch",
      WEB_SEARCH_PROVIDERS: "",
    }).searchWeb("aapl");
    expect(out).toMatchObject({ ok: false, error: "web_search_provider_not_configured" });
  });

  it("the manifest describes the composed reality for both headless surfaces", () => {
    for (const className of ["BrowserAgent", "SandboxAgent"]) {
      const manifest = resolveAgentCapabilityManifest(className, { env: {} });
      expect(manifest.tools.webFetch.state).toBe("enabled");
      expect(manifest.tools.webFetch.note).toContain("execution surface");
      expect(manifest.tools.webSearch.note).toContain("execution surface");
    }
  });
});
