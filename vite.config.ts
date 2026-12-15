import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { TEST_TIMEOUTS } from "./config/timeouts";

const configPath = (relativePath: string) =>
  fileURLToPath(new URL(relativePath, import.meta.url));

function rawSqlPlugin() {
  return {
    name: "raw-sql-loader",
    enforce: "pre" as const,
    transform(code: string, id: string) {
      if (!id.split("?")[0].endsWith(".sql")) return null;
      return {
        code: `export default ${JSON.stringify(code)};`,
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [rawSqlPlugin(), react()],
  define: {
    // Issue #3891 — build marker: the short commit sha this bundle was
    // built from. main.tsx exposes it on window.__BUILD_COMMIT__ so
    // post-deploy QA can prove the live bundle is the one this deploy
    // built (a stale deploy serves an older sha). Locally, with no
    // GITHUB_SHA in the environment, it is "dev".
    __BUILD_COMMIT__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 8) ?? "dev"),
  },
  build: {
    outDir: "dist",
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      // mppx/server is node-only (imports node:util) and is only ever loaded
      // lazily inside server-side MPP payment flows (see
      // src/services/agenticPayments.ts). Keep it out of the browser bundle;
      // the worker build (wrangler/esbuild) ignores this config and bundles
      // it normally. (Issue #290: the trading boundary index is imported by
      // client code, which would otherwise drag mppx into the client graph.)
      // The mppx root is external for the same reason: Credential.fromRequest
      // is loaded lazily from it in the same flows (issue #700).
      external: ["mppx/server", "mppx"],
    },
  },
  resolve: {
    alias: [
      { find: /^(\.\/|\.\.\/.*\/)TradeExecutionPreview$/, replacement: configPath("./src/client/TradeExecutionPreview.tsx") },
      { find: /^(\.\/|\.\.\/.*\/)tradeExecutionPreview$/, replacement: configPath("./src/client/tradeExecutionPreview.ts") },
      { find: /^(\.\/|\.\.\/.*\/)SchedulesHome$/, replacement: configPath("./src/client/SchedulesHome.tsx") },
      { find: /^(\.\/|\.\.\/.*\/)schedulesHome$/, replacement: configPath("./src/client/schedulesHome.ts") },
      { find: "@supra/via", replacement: configPath("./src/supra/supravia/index.ts") },
      { find: "@supra/tap/commands", replacement: configPath("./src/supra/supratap/feed/commands/feedJobCommands.ts") },
      { find: "@supra/tap/registry", replacement: configPath("./src/supra/supratap/feed/registry.ts") },
      { find: "@supra/tap/seeds", replacement: configPath("./src/supra/supratap/seeds/index.ts") },
      { find: "@supra/tap", replacement: configPath("./src/supra/supratap/index.ts") },
      { find: "@supra/flo", replacement: configPath("./src/supra/supraflo/index.ts") },
      { find: "@supra/exp", replacement: configPath("./src/supra/supraexp/index.ts") },
      { find: "@supra/res", replacement: configPath("./src/supra/suprares/index.ts") },
      { find: "@supra/pub/doors", replacement: configPath("./src/supra/suprapub/doors/deliveryDoors.ts") },
      { find: "@supra/pub/edge", replacement: configPath("./src/supra/suprapub/doors/webhookDoors.ts") },
      { find: "@supra/pub", replacement: configPath("./src/supra/suprapub/index.ts") },
      { find: "@supra/tik", replacement: configPath("./src/supra/supratik/index.ts") },
      { find: "@supra/rec", replacement: configPath("./src/supra/suprarec/index.ts") },
      { find: "@supra/res/taxonomy", replacement: configPath("./src/supra/suprares/taxonomy/index.ts") },
      { find: "@supra/reg/client", replacement: configPath("./src/supra/suprareg/client/index.ts") },
      { find: "@supra/reg/seeding", replacement: configPath("./src/supra/suprareg/seeding/index.ts") },
      { find: "@supra/reg", replacement: configPath("./src/supra/suprareg/index.ts") },
      { find: "@supra/set", replacement: configPath("./src/supra/supraset/index.ts") },
      { find: "@supra/who", replacement: configPath("./src/supra/suprawho/index.ts") },
      { find: "@supra/sec", replacement: configPath("./src/supra/suprasec/index.ts") },
      { find: "@supra/pay", replacement: configPath("./src/supra/suprapay/index.ts") },
      { find: "@supra/sku", replacement: configPath("./src/supra/suprasku/index.ts") },
      { find: "@supra/que", replacement: configPath("./src/supra/supraque/index.ts") },
      { find: "@supra/cap", replacement: configPath("./src/supra/supracap/index.ts") },
      { find: "@supra/sim", replacement: configPath("./src/supra/suprasim/index.ts") },
      { find: "@supra/box", replacement: configPath("./src/supra/suprabox/index.ts") },
      { find: "@supra/kno", replacement: configPath("./src/supra/suprakno/index.ts") },
      { find: "@supra/lin", replacement: configPath("./src/supra/supralin/index.ts") },
      { find: "@supra/rev", replacement: configPath("./src/supra/suprarev/index.ts") },
      { find: "@supra/sub", replacement: configPath("./src/supra/suprasub/index.ts") },
      { find: "@supra/soc", replacement: configPath("./src/supra/suprasoc/index.ts") },
      { find: "@supra/mkt", replacement: configPath("./src/supra/supramkt/index.ts") },
      { find: "@supra/exe", replacement: configPath("./src/supra/supraexe/index.ts") },
      { find: "@supra/syn", replacement: configPath("./src/supra/suprasyn/index.ts") },
      { find: "@supra/pre", replacement: configPath("./src/supra/suprapre/index.ts") },
      { find: "@supra/aud", replacement: configPath("./src/supra/supraaud/index.ts") },
      { find: "@supra/doc", replacement: configPath("./src/supra/supradoc/index.ts") },
      { find: "@", replacement: configPath("./src") },
    ],
  },
  // @ts-expect-error vitest configuration options
  test: {
    // Issue #7446 — the global default + hook budget come from the timeouts
    // catalogue (config/timeouts.ts), never a literal: the operator changes
    // them with TEST_TIMEOUT_DEFAULT_MS / TEST_TIMEOUT_HOOK_MS, no code edit.
    testTimeout: TEST_TIMEOUTS.defaultMs,
    hookTimeout: TEST_TIMEOUTS.hookMs,
    exclude: ["**/node_modules/**", "**/.git/**", "**/.worktrees/**", "dist/**", "e2e/**", "archive/**"],
    // #411: hermetic suite — block outbound fetch in tests by default;
    // suites stub the exact responses they need.
    setupFiles: ["./tests/netblock.setup.ts"],
    // `src/server.ts` exports Durable Object classes, so importing the Worker
    // under Node resolves `cloudflare:workers` — a scheme the ESM loader cannot
    // load. The stub only provides the base class; tests never instantiate one.
    alias: {
      "@supra/via": configPath("./src/supra/supravia/index.ts"),
      "@supra/tap/commands": configPath("./src/supra/supratap/feed/commands/feedJobCommands.ts"),
      "@supra/tap/registry": configPath("./src/supra/supratap/feed/registry.ts"),
      "@supra/tap/seeds": configPath("./src/supra/supratap/seeds/index.ts"),
      "@supra/tap": configPath("./src/supra/supratap/index.ts"),
      "@supra/flo": configPath("./src/supra/supraflo/index.ts"),
      "@supra/exp": configPath("./src/supra/supraexp/index.ts"),
      "@supra/pub/doors": configPath("./src/supra/suprapub/doors/deliveryDoors.ts"),
      "@supra/pub/edge": configPath("./src/supra/suprapub/doors/webhookDoors.ts"),
      "@supra/pub": configPath("./src/supra/suprapub/index.ts"),
      "@supra/tik": configPath("./src/supra/supratik/index.ts"),
      "@supra/rec": configPath("./src/supra/suprarec/index.ts"),
      "@supra/res/taxonomy": configPath("./src/supra/suprares/taxonomy/index.ts"),
      "@supra/reg/client": configPath("./src/supra/suprareg/client/index.ts"),
      "@supra/reg/seeding": configPath("./src/supra/suprareg/seeding/index.ts"),
      "@supra/reg": configPath("./src/supra/suprareg/index.ts"),
      "@supra/set": configPath("./src/supra/supraset/index.ts"),
      "@supra/who": configPath("./src/supra/suprawho/index.ts"),
      "@supra/sec": configPath("./src/supra/suprasec/index.ts"),
      "@supra/pay": configPath("./src/supra/suprapay/index.ts"),
      "@supra/sku": configPath("./src/supra/suprasku/index.ts"),
      "@supra/que": configPath("./src/supra/supraque/index.ts"),
      "@supra/cap": configPath("./src/supra/supracap/index.ts"),
      "@supra/sim": configPath("./src/supra/suprasim/index.ts"),
      "@supra/box": configPath("./src/supra/suprabox/index.ts"),
      "@supra/kno": configPath("./src/supra/suprakno/index.ts"),
      "@supra/lin": configPath("./src/supra/supralin/index.ts"),
      "@supra/rev": configPath("./src/supra/suprarev/index.ts"),
      "@supra/sub": configPath("./src/supra/suprasub/index.ts"),
      "@supra/soc": configPath("./src/supra/suprasoc/index.ts"),
      "@supra/mkt": configPath("./src/supra/supramkt/index.ts"),
      "@supra/exe": configPath("./src/supra/supraexe/index.ts"),
      "@supra/syn": configPath("./src/supra/suprasyn/index.ts"),
      "@supra/pre": configPath("./src/supra/suprapre/index.ts"),
      "@supra/aud": configPath("./src/supra/supraaud/index.ts"),
      "@supra/doc": configPath("./src/supra/supradoc/index.ts"),
      "cloudflare:workers": configPath("./tests/stubs/cloudflareWorkers.ts"),
      // The /workflows alias stays: both workflow classes are
      // still ThinkWorkflow by ADR 0004 W13.
      "@cloudflare/think/workflows": configPath("./tests/stubs/cloudflareThinkWorkflows.ts"),
      // Issue #2003 (tracker #1951): TEST-ONLY bare alias, fully
      // replacing "@cloudflare/think" under Node vitest. The real
      // package's runtime graph reaches workerd-only imports
      // (`cloudflare:email` / `cloudflare:workflows`-adjacent code)
      // the Node ESM loader rejects, which failed 58 suites at load
      // with 0 tests each (Research #1953 / PR #1990 narrowed cause).
      // The stub (tests/stubs/cloudflareThink.ts) imports nothing,
      // so the failing graph never loads; its turn methods throw
      // rather than fake a turn. This is test config only — the
      // production Worker build ignores it and resolves the real
      // package. It restores the bare alias #1738 removed, as a
      // test-only alias, because foundation #1962 reintroduced a
      // bare Think import through src/actors/thinkAdapter.ts.
      "@cloudflare/think": configPath("./tests/stubs/cloudflareThink.ts"),
    },
  },
});
