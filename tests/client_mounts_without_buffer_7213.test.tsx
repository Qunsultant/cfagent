/** @vitest-environment jsdom */
/**
 * Issue #7213 — the whole app went blank: the client bundle threw
 * `ReferenceError: Buffer is not defined` at import time because the
 * Node-oriented `csv-stringify` library was dragged into the client chunk
 * via the trading barrel (`src/trading/index.ts` re-exports the report
 * modules, which import `src/supra/supradoc/tabular.ts`, which imports
 * `csv-stringify/sync` — whose module top level calls `Buffer.from`).
 * Vitest runs in Node, where `Buffer` exists, so the suite never saw it.
 *
 * This test deletes the global first, then dynamically imports the client
 * root — the same throw that blanked the production app fails this test.
 * Everything (React, the renderer, Chat) is imported dynamically AFTER
 * `vi.resetModules()` so all of it comes from one fresh module registry.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { ErrorBoundary } from "../src/client/ErrorBoundary";
import { TEST_TIMEOUTS } from "../config/timeouts";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const realBuffer = (globalThis as any).Buffer;
const realFetch = globalThis.fetch;
let root: { unmount(): void } | undefined;

afterEach(async () => {
  try {
    root?.unmount();
  } catch {
    // Unmount may throw if the render never completed; the restore below matters.
  }
  root = undefined;
  document.body.innerHTML = "";
  (globalThis as any).Buffer = realBuffer;
  globalThis.fetch = realFetch;
  vi.resetModules();
});

describe("client mounts without Buffer (#7213)", () => {
  // 60s: the test imports the whole client root (Chat + panels), which is
  // slow under parallel load; the 25s default flaked on a loaded runner.
  // (Same reason the boundary test gives its heavy index import 120s.)
  it(
    "imports and mounts Chat with globalThis.Buffer deleted",
    { timeout: TEST_TIMEOUTS.clientMountsWithoutBufferMs },
    async () => {
      // Simulate the browser: no Node Buffer global.
      delete (globalThis as any).Buffer;
      expect((globalThis as any).Buffer).toBeUndefined();
      vi.resetModules();

      const React = (await import("react")).default;
      const { act } = await import("react");
      const { createRoot } = await import("react-dom/client");
      // RED before the fix: csv-stringify's top level calls Buffer.from at
      // import time, so this import throws `ReferenceError: Buffer is not defined`.
      const { Chat } = await import("../src/client/Chat");

      // Restore Buffer before rendering so unrelated Node paths in the test
      // doubles keep working; the import above is what this test pins.
      (globalThis as any).Buffer = realBuffer;

      window.history.replaceState({}, "", "/?tab=docs&view=stocks");
      (window as any).__FEATURES__ = { screener: true };
      globalThis.fetch = vi.fn(async (input: any) => {
        const url = String(input);
        if (url.includes("/api/runs")) {
          return Response.json({
            count: 1,
            runs: [
              {
                kind: "screener",
                id: "rep-1",
                runId: "screener:2026-10-27T12:00:00.000Z",
                title: "Market screen — NASDAQ100",
                summary: "Scanned 100 symbols, 12 matched.",
                trigger: "scheduled",
                createdAt: "2026-10-27T12:00:00.000Z",
                status: "completed",
                resultCount: 12,
                reportUrl: "/api/v2/screener/reports.pdf?key=screener%3Apdf%3Arep-1",
                xlsxUrl: null,
                csvUrl: null,
                source: "screener",
                runSource: "stock",
              },
            ],
          });
        }
        return Response.json({});
      }) as any;

      const container = document.createElement("div");
      document.body.appendChild(container);
      root = createRoot(container);
      await act(async () => {
        root!.render(
          React.createElement(Chat, {
            user: { login: "tester", name: "Tester", avatar: "" },
          }),
        );
      });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });

      // Something mounted: the production symptom was a wholly empty page.
      // The docs tab is used for the mount proof (same harness as the #2078
      // docs-tab mount pin); the import above is what pins the Buffer fix.
      expect(container.firstElementChild).not.toBeNull();
      expect(container.textContent ?? "").toContain("Docs & Reports");
    },
  );

  it("root ErrorBoundary shows the fallback instead of a blank page on a render throw", async () => {
    function Thrower(): React.ReactElement {
      throw new Error("boom");
    }
    const container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(
        React.createElement(ErrorBoundary, { label: "app" }, React.createElement(Thrower)),
      );
    });
    const text = container.textContent ?? "";
    expect(text).toContain("hit a problem and was stopped so the rest of the app keeps working");
    expect(text).toContain("Retry");
    expect(text).toContain("Technical details");
  });
});
