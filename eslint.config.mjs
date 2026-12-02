/**
 * Issue #3926 (slice: lint + coverage) — the lint ratchet.
 *
 * The repository had no linter. A repo-wide ESLint adoption would arrive as a
 * four-figure error backlog and block every PR until it was cleared, so the
 * decision recorded in docs/agents/gitops.md §7 is a **ratchet**:
 *
 *   - this config enables only defect-class rules — never style, never naming,
 *     never formatting — so a finding is always something worth fixing;
 *   - the gate lints **only the files a PR changes** (scripts/lint-changed.mjs),
 *     so untouched legacy files never block anyone;
 *   - new code must be clean; the backlog is paid down by touching it.
 *
 * Type-aware rules are deliberately absent: they need a program build and take
 * minutes, which is the wrong trade for a fast gate. `tsc --noEmit` already owns
 * type correctness.
 */
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";

/** Defect-class rules only. A rule belongs here if a finding is a bug. */
const DEFECT_RULES = {
  "no-debugger": "error",
  "no-dupe-args": "error",
  "no-dupe-keys": "error",
  "no-duplicate-case": "error",
  "no-unreachable": "error",
  "no-unsafe-negation": "error",
  "no-eval": "error",
  "no-implied-eval": "error",
  "no-new-func": "error",
  "no-cond-assign": ["error", "except-parens"],
  "no-constant-binary-expression": "error",
  "no-self-assign": "error",
  "no-self-compare": "error",
  "no-async-promise-executor": "error",
  "no-template-curly-in-string": "error",
  "no-unmodified-loop-condition": "error",
  "valid-typeof": "error",
  "no-sparse-arrays": "error",
  "no-fallthrough": "error",
};

/** Rules that are correct for plain JS but false-positive on TypeScript. */
const SCRIPT_ONLY_RULES = {
  // Core no-redeclare fires on a TS overload set; tsc owns redeclaration.
  "no-redeclare": "error",
};

/**
 * #6933 — unidirectional Agent -> Platform boundary (program #6928).
 *
 * Platform layers (services, MCPs, workflows, non-conversational API
 * routes) must never value-import the DO-call mechanism
 * (cloudflareActorGateway), an agent DO class module, or an agent route
 * handler. Type-only imports stay allowed (allowTypeImports): they erase
 * at compile time and cannot reach a DO. The AST gate at
 * tests/unidirectional_do_boundary.test.ts is the precise check
 * (including the transitive closure); this rule is the fast local
 * signal for files a PR touches.
 *
 * The allowlisted files below import the gateway / ReportAssetAgent
 * for the documented exceptions the AST gate owns; ESLint still bans
 * everything else for them, so each file gets the ban list minus its
 * own exception. Never widen an exception block to the whole list.
 */
const DO_BOUNDARY_GATEWAY = {
  group: ["**/services/cloudflareActorGateway"],
  allowTypeImports: true,
  message:
    "Unidirectional boundary (#6933): platform code must not call a Durable Object via actorGateway. Route through the owning agent or the D1 port; the documented exceptions live in tests/unidirectional_do_boundary.test.ts.",
};
const DO_BOUNDARY_AGENT_ROUTES = {
  group: ["**/agents/routes/*", "**/agents/routes"],
  allowTypeImports: true,
  message:
    "Unidirectional boundary (#6933): platform code must not import agent route handlers. The handlers live under src/server/routes/handlers/ since #6934.",
};
const DO_BOUNDARY_AGENT_CLASS_NAMES = [
  "orchestrator",
  "trading-agent",
  "ticker-agent",
  "screener-agent",
  "scheduled-agent",
  "research-agent",
  "report-asset-agent",
  "payments-agent",
  "browserAgent",
  "sandbox-agent",
  "aiSearchAgent",
];
/**
 * A `regex` pattern, not a `group` glob: the rule matches groups with
 * gitignore semantics, so a glob for agents/orchestrator also matches
 * every file under the src/agents/orchestrator/ directory (schedule
 * callbacks, mesh doors) — which are NOT the OrchestratorAgent class
 * module. The anchored regex matches only the class file itself.
 */
function agentClassPattern(except = []) {
  const names = DO_BOUNDARY_AGENT_CLASS_NAMES.filter((n) => !except.includes(n));
  return {
    regex: `(^|\\/)agents\\/(${names.join("|")})$`,
    message:
      "Unidirectional boundary (#6933): platform code must not value-import an agent DO class module. Pure helpers live in their own modules (tradingAgentName.ts, tickerAgentName.ts, screenerAgentName.ts); import those instead.",
    allowTypeImports: true,
  };
}
const DO_BOUNDARY_AGENT_CLASSES = agentClassPattern();
const DO_BOUNDARY_AGENT_ROUTE_HANDLERS = {
  group: ["**/agents/meshRegistryRoute", "**/agents/productCatalogRoute"],
  allowTypeImports: true,
  message:
    "Unidirectional boundary (#6933): meshRegistryRoute / productCatalogRoute moved to src/server/routes/handlers/ under #6933; import the moved modules.",
};
const DO_BOUNDARY_PATTERNS = [
  DO_BOUNDARY_GATEWAY,
  DO_BOUNDARY_AGENT_ROUTES,
  DO_BOUNDARY_AGENT_CLASSES,
  DO_BOUNDARY_AGENT_ROUTE_HANDLERS,
];
const DO_BOUNDARY_FILES = [
  "src/services/**/*.ts",
  "src/services/**/*.tsx",
  "src/mcps/**/*.ts",
  "src/mcps/**/*.tsx",
  "src/workflows/**/*.ts",
  "src/workflows/**/*.tsx",
  "src/server/routes/**/*.ts",
  "src/server/routes/**/*.tsx",
];
/** Files the AST gate allowlists for a direct gateway import (#6933). */
const DO_BOUNDARY_GATEWAY_EXCEPTION_FILES = [
  "src/server/routes/platform.ts",
  "src/server/routes/trading.ts",
  "src/server/routes/privacy.ts",
  "src/server/routes/auth.ts",
  "src/server/routes/queue.ts",
  "src/server/routes/brokerOrdersWorkerApi.ts",
  "src/server/routes/enrichmentWorkerApi.ts",
  "src/server/routes/messaging.ts",
  "src/server/routes/core.ts",
  "src/server/routes/handlers/payments.ts",
  "src/server/routes/handlers/schedules.ts",
];
/** Files the AST gate allowlists for ReportAssetAgent (#680, #6933). */
const DO_BOUNDARY_REPORT_ASSET_EXCEPTION_FILES = [
  "src/services/unifiedReportPipeline.ts",
  "src/server/routes/handlers/opportunityHunt.ts",
];
/** Files the AST gate allowlists for BrowserAgent (#6933). */
const DO_BOUNDARY_BROWSER_AGENT_EXCEPTION_FILES = [
  "src/server/routes/handlers/tradingIntegrations.ts",
];

export default [
  {
    ignores: [
      "dist/**",
      "dist-*/**",
      "coverage/**",
      "node_modules/**",
      ".worktrees/**",
      ".wrangler/**",
      "**/*.d.ts",
    ],
  },
  {
    files: ["src/**/*.ts", "src/**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2023,
      sourceType: "module",
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    linterOptions: { reportUnusedDisableDirectives: "off" },
    plugins: { "@typescript-eslint": tsPlugin },
    rules: {
      ...DEFECT_RULES,
      // Declared so the file-local disable directives stay valid; the rule
      // itself is intentionally off until the pay-down slice decides on it.
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    files: ["scripts/**/*.mjs", "scripts/**/*.js"],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: "module",
    },
    linterOptions: { reportUnusedDisableDirectives: "off" },
    rules: { ...DEFECT_RULES, ...SCRIPT_ONLY_RULES },
  },
  {
    // #6933 — the unidirectional boundary, full ban (type imports allowed).
    files: DO_BOUNDARY_FILES,
    rules: {
      "no-restricted-imports": ["error", { patterns: DO_BOUNDARY_PATTERNS }],
    },
  },
  {
    // #6933 — gateway exception files: the AST gate owns their gateway
    // import; ESLint still bans agent routes and agent class modules.
    files: DO_BOUNDARY_GATEWAY_EXCEPTION_FILES,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [DO_BOUNDARY_AGENT_ROUTES, DO_BOUNDARY_AGENT_CLASSES, DO_BOUNDARY_AGENT_ROUTE_HANDLERS],
        },
      ],
    },
  },
  {
    // #6933 — ReportAssetAgent exception files: the AST gate owns that
    // import; ESLint still bans the gateway and the other agent modules.
    files: DO_BOUNDARY_REPORT_ASSET_EXCEPTION_FILES,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            DO_BOUNDARY_GATEWAY,
            DO_BOUNDARY_AGENT_ROUTES,
            agentClassPattern(["report-asset-agent"]),
            DO_BOUNDARY_AGENT_ROUTE_HANDLERS,
          ],
        },
      ],
    },
  },
  {
    // #6933 — BrowserAgent exception file: the AST gate owns that
    // import; ESLint still bans the gateway and the other agent modules.
    files: DO_BOUNDARY_BROWSER_AGENT_EXCEPTION_FILES,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            DO_BOUNDARY_GATEWAY,
            DO_BOUNDARY_AGENT_ROUTES,
            agentClassPattern(["browserAgent"]),
            DO_BOUNDARY_AGENT_ROUTE_HANDLERS,
          ],
        },
      ],
    },
  },
];
