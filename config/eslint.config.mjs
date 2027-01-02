/**
 * Issue #3926 (slice: lint + coverage) — the lint ratchet.
 *
 * The repository had no linter. A repo-wide ESLint adoption would arrive as a
 * four-figure error backlog and block every PR until it was cleared, so the
 * decision recorded in docs/agents/gitops.md §7 is a **ratchet**:
 *
 *   - this config enables only defect-class rules — never style, never naming,
 *     never formatting — so a finding is always something worth fixing;
 *   - the gate lints **only the files a PR changes** (scripts/ci/lint-changed.mjs),
 *     so untouched legacy files never block anyone;
 *   - new code must be clean; the backlog is paid down by touching it.
 *
 * Type-aware rules are deliberately absent: they need a program build and take
 * minutes, which is the wrong trade for a fast gate. `tsc --noEmit` already owns
 * type correctness.
 */
import tsParser from "@typescript-eslint/parser";
import tsPlugin from "@typescript-eslint/eslint-plugin";
import drizzlePlugin from "eslint-plugin-drizzle";
import boundariesPlugin from "eslint-plugin-boundaries";
import importXPlugin from "eslint-plugin-import-x";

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
 * Issue #7146 — drizzle: an unguarded `.delete()` / `.update()` on a
 * Drizzle table is a defect (a missing `.where()` wipes or rewrites
 * the whole table), so the plugin's two rules are defect-class and
 * belong in the ratchet. They are scoped to the D1 adapters
 * (src/data/d1*.ts) — the Drizzle query-builder sites — because the
 * plugin cannot tell a Drizzle `.delete()` from an in-memory
 * `Map.delete()` / `Set.delete()`, and the engine's live-unit
 * bookkeeping (`src/supra/supraflo/core/jobPipelineEngine.ts`) deletes from
 * Maps, not tables.
 */
const DRIZZLE_RULES = {
  "drizzle/enforce-delete-with-where": "error",
  "drizzle/enforce-update-with-where": "error",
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
  "src/server/routes/queue.ts",
  "src/server/routes/brokerOrdersWorkerApi.ts",
  "src/server/routes/enrichmentWorkerApi.ts",
  "src/server/routes/messaging.ts",
  "src/server/routes/core.ts",
  "src/server/routes/handlers/payments.ts",
];

/**
 * #7412 (+ #7188, feed boundary only) — the SupraTap feed barrel boundary.
 *
 * Outside code imports the feed capability only through the @supra/tap
 * barrel (src/supra/supratap/index.ts, the capability barrel since
 * #7523; feed/ is its current client-safe surface). Deep imports into the
 * capability's internals — by path, including type-only imports (the barrel
 * re-exports every type, so no deep type import is ever needed) — are a
 * defect: a move would silently break the importer instead of changing one
 * registry entry. This is the #7188 enforcement for this boundary only;
 * platform-wide enforcement stays open on #7188 itself.
 *
 * The two server-only entries (@supra/tap/commands, @supra/tap/registry)
 * are the only sanctioned exceptions: the commands pull the Workers-only
 * door graph, so they cannot live in the client-safe barrel (see the
 * barrel header). Deep imports through the alias
 * (@supra/tap/<directory>/…) are banned the same way — use the barrel or
 * one of the two server entries, never a directory under the alias.
 */
const FEED_BOUNDARY_PATTERNS = [
  {
    group: ["**/supra/supratap/feed", "**/supra/supratap/feed/**"],
    message:
      "Feed boundary (#7412): import the feed capability only through the @supra/tap barrel; no deep imports into src/supra/supratap/feed/.",
  },
  {
    group: [
      "@supra/tap/catalog/*",
      "@supra/tap/pipeline/*",
      "@supra/tap/config/*",
      "@supra/tap/ports/*",
      "@supra/tap/adapters/*",
      "@supra/tap/commands/*",
      "@supra/tap/registry/*",
    ],
    message:
      "Feed boundary (#7412): no deep imports through the @supra/tap alias — use the @supra/tap barrel, @supra/tap/commands, or @supra/tap/registry.",
  },
];
const FEED_BOUNDARY_FILES = ["src/**/*.ts", "src/**/*.tsx", "tests/**/*.ts", "tests/**/*.tsx"];

/**
 * #7534 (+ #7188, SupraExp boundary) — the SupraExp barrel boundary.
 *
 * Outside code imports SupraExp only through the @supra/exp barrel
 * (src/supra/supraexp/index.ts). Deep imports into the capability's
 * internals — by path, including type-only imports (the barrel
 * re-exports the registry data, so no deep import is ever needed) — are
 * a defect: a move would silently break the importer instead of
 * changing one registry entry. This is the #7412 enforcement pattern
 * for this boundary; platform-wide enforcement stays open on #7188.
 *
 * Deep imports through the alias are banned the same way, except the
 * declared @supra/exp/doors entry (#8514 sign-in experience door).
 */
const SUPRAEXP_BOUNDARY_PATTERNS = [
  {
    group: ["**/supra/supraexp", "**/supra/supraexp/**"],
    message:
      "SupraExp boundary (#7534): import SupraExp only through the @supra/exp barrel; no deep imports into src/supra/supraexp/.",
  },
  {
    // Leaf exceptions only: @supra/exp/config (nav registry data —
    // module-init consumers must not read it through the barrel, whose
    // resident surfaces chain back into navConfig, startup cycle
    // #7838) and @supra/exp/doors (sign-in vocabulary, #8514; expires
    // when doors deprecation #8523 lands). Every other alias subpath
    // stays banned.
    regex: "^@supra/exp/(?!(config|doors)$)",
    message:
      "SupraExp boundary (#7534): no deep imports through the @supra/exp alias — use the @supra/exp barrel (leaf exceptions: @supra/exp/config, @supra/exp/doors).",
  },
];
/**
 * #7579 (+ #7188, delivery boundary) — the SupraPub barrel boundary.
 *
 * Outside code imports the delivery capability only through the
 * @supra/pub barrel (src/supra/suprapub/index.ts), mirroring the feed
 * boundary above. Deep imports into the capability's internals — by
 * path or through the alias — are a defect. Slice 1 scopes this to
 * src/**: two pin tests intercept internal adapter modules
 * (gated_slack_delivery_3177, slack_cfpay_a2a_delivery) and keep their
 * internal mock/spy paths until the doors slice; tightening to tests/**
 * is a #7579 loose end.
 */
const PUB_BOUNDARY_PATTERNS = [
  {
    group: ["**/supra/suprapub", "**/supra/suprapub/**"],
    message:
      "Delivery boundary (#7579): import the delivery capability only through the @supra/pub barrel; no deep imports into src/supra/suprapub/.",
  },
  {
    group: [
      "@supra/pub/core/*",
      "@supra/pub/ports/*",
      "@supra/pub/adapters/*",
      "@supra/pub/doors/*",
    ],
    message:
      "Delivery boundary (#7579): no deep imports through the @supra/pub alias — use the @supra/pub barrel.",
  },
];
/**
 * #7631 (+ #7188) — barrel boundary for the capability homes whose
 * structure landed in #7631 (plus SupraDoc, which gained its alias
 * there): outside code imports each capability only through its
 * @supra/<alias> barrel, never deep by path or alias.
 */
const STRUCTURE_BOUNDARY_PATTERNS = [
  {
    group: [
      "**/supra/suprarec",
      "**/supra/suprarec/**",
      "**/supra/suprawho",
      "**/supra/suprawho/**",
      "**/supra/suprapay",
      "**/supra/suprapay/**",
      "**/supra/suprasku",
      "**/supra/suprasku/**",
      "**/supra/supraque",
      "**/supra/supraque/**",
      "**/supra/supracap",
      "**/supra/supracap/**",
      "**/supra/suprasim",
      "**/supra/suprasim/**",
      "**/supra/suprabox",
      "**/supra/suprabox/**",
      "**/supra/suprakno",
      "**/supra/suprakno/**",
      "**/supra/supralin",
      "**/supra/supralin/**",
      "**/supra/suprarev",
      "**/supra/suprarev/**",
      "**/supra/suprasub",
      "**/supra/suprasub/**",
      "**/supra/suprasoc",
      "**/supra/suprasoc/**",
      "**/supra/supramkt",
      "**/supra/supramkt/**",
      "**/supra/supraexe",
      "**/supra/supraexe/**",
      "**/supra/suprasyn",
      "**/supra/suprasyn/**",
      "**/supra/suprapre",
      "**/supra/suprapre/**",
      "**/supra/supraaud",
      "**/supra/supraaud/**",
      "**/supra/supradoc",
      "**/supra/supradoc/**",
    ],
    message:
      "Capability boundary (#7631): import a capability only through its @supra/<alias> barrel; no deep imports into src/supra/<capability>/.",
  },
  {
    group: [
      // @supra/rec/ports is a named light entry (#7890,
      // @supra/pub/doors precedent): the outcome-record port
      // without the adapter graph. Deep paths stay banned.
      "@supra/rec/core/*",
      "@supra/rec/ports/*",
      "@supra/rec/adapters/*",
      "@supra/rec/doors/*",
      "@supra/who/*",
      // @supra/pay/client is a named browser-safe entry (#8328,
      // @supra/doc/client precedent): pure x402 display vocabulary
      // without the server graph. @supra/pay/seeds is the named
      // SupraReg seeding entry. Deep paths stay banned.
      "@supra/pay/core/*",
      "@supra/pay/ports/*",
      "@supra/pay/adapters/*",
      "@supra/pay/config/*",
      "@supra/pay/modes",
      "@supra/pay/x402-verifier",
      "@supra/sku/*",
      // @supra/que/consumers is a named composition entry (#7665
      // slice 1, @supra/rec/ports precedent): event consumers
      // compose SupraFlo/SupraPub, so barrel export cycles through
      // SupraFlo barrel consumers. Deep paths stay banned.
      "@supra/que/core/*",
      "@supra/que/ports/*",
      "@supra/que/adapters/*",
      "@supra/cap/*",
      "@supra/sim/*",
      "@supra/box/*",
      "@supra/kno/*",
      "@supra/lin/*",
      // @supra/rev/client is a named browser-safe entry (#8328,
      // @supra/doc/client precedent): pure monetization gate
      // vocabulary without the server graph. Deep paths stay banned.
      "@supra/rev/core/*",
      "@supra/rev/ports/*",
      "@supra/rev/adapters/*",
      "@supra/rev/config/*",
      // @supra/sub/tier-plans is a named light entry (#9125,
      // @supra/exe/scheduled precedent): tier-plan seed definitions
      // without the commercial-route graph (barrel export TDZ-fails
      // through the SupraReg catalogue cycle). Deep paths stay banned.
      "@supra/sub/core/*",
      "@supra/sub/ports/*",
      "@supra/sub/adapters/*",
      "@supra/sub/doors/*",
      "@supra/sub/seeds/*",
      "@supra/soc/*",
      "@supra/mkt/*",
      // @supra/exe/scheduled is a named light entry (#7614,
      // @supra/rec/ports precedent): scheduled token renewal
      // without the trading-door graph (barrel export TDZ-fails
      // leaf entries through the screener workflow cycle).
      // Deep paths stay banned.
      "@supra/exe/core/*",
      "@supra/exe/ports/*",
      "@supra/exe/adapters/*",
      "@supra/exe/doors/*",
      "@supra/syn/*",
      "@supra/pre/*",
      "@supra/aud/*",
      // @supra/doc/client is a named light entry (#7800): browser
      // export helpers without the server graph.
      // @supra/doc/publish is a named composition entry (#7579
      // slice 5, @supra/pub/edge precedent), not a deep import.
      "@supra/doc/core/*",
      "@supra/doc/ports/*",
      "@supra/doc/adapters/*",
      "@supra/doc/doors/*",
      "@supra/doc/config/*",
    ],
    message:
      "Capability boundary (#7631): no deep imports through a @supra/<alias> alias — use the barrel.",
  },
];
const PUB_BOUNDARY_FILES = ["src/**/*.ts", "src/**/*.tsx"];
/**
 * #7627 (+ #7188, configuration boundary) — the SupraSet barrel
 * boundary, mirroring SupraPub above. Outside code imports the
 * configuration capability only through the @supra/set barrel
 * (src/supra/supraset/index.ts); deep imports by path or alias
 * are a defect.
 */
const SET_BOUNDARY_PATTERNS = [
  {
    group: ["**/supra/supraset", "**/supra/supraset/**"],
    message:
      "Configuration boundary (#7627): import SupraSet only through the @supra/set barrel; no deep imports into src/supra/supraset/.",
  },
  {
    group: [
      "@supra/set/core/*",
      "@supra/set/ports/*",
      "@supra/set/adapters/*",
      "@supra/set/doors/*",
    ],
    message:
      "Configuration boundary (#7627): no deep imports through the @supra/set alias — use the @supra/set barrel.",
  },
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
    plugins: { "@typescript-eslint": tsPlugin, drizzle: drizzlePlugin },
    rules: {
      ...DEFECT_RULES,
      // Declared so the file-local disable directives stay valid; the rule
      // itself is intentionally off until the pay-down slice decides on it.
      "@typescript-eslint/no-unused-vars": "off",
    },
  },
  {
    // #7412 — the feed-boundary block below matches tests/** but sets no
    // parser, so flat-config falls back to espree and every .ts test file
    // fails to parse (main regression from the feed-registry move). Give
    // tests the TypeScript parser; no rules here, so only the boundary
    // blocks' rules apply to tests. linterOptions mirrors the src block.
    files: ["tests/**/*.ts", "tests/**/*.tsx"],
    languageOptions: {
      parser: tsParser,
      ecmaVersion: 2023,
      sourceType: "module",
      parserOptions: {
        ecmaFeatures: { jsx: true },
      },
    },
    linterOptions: { reportUnusedDisableDirectives: "off" },
  },
  {
    // Issue #7146 — the drizzle rules, scoped to the D1 adapters.
    files: ["src/data/d1*.ts"],
    plugins: { drizzle: drizzlePlugin },
    rules: { ...DRIZZLE_RULES },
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
          patterns: [
            DO_BOUNDARY_AGENT_ROUTES,
            DO_BOUNDARY_AGENT_CLASSES,
            DO_BOUNDARY_AGENT_ROUTE_HANDLERS,
          ],
        },
      ],
    },
  },
  {
    // #7412 (+ #7188, feed boundary) and #7534 (SupraExp boundary) —
    // outside files must not deep-import either capability; each
    // capability's own files are exempt (they import each other
    // relatively behind the barrel). One block, one rule: a second
    // block setting no-restricted-imports would override this one.
    files: FEED_BOUNDARY_FILES,
    ignores: ["src/supra/supratap/**", "src/supra/supraexp/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            ...FEED_BOUNDARY_PATTERNS,
            ...SUPRAEXP_BOUNDARY_PATTERNS,
            ...STRUCTURE_BOUNDARY_PATTERNS,
          ],
        },
      ],
    },
  },
  {
    // #7579 (+ #7188, delivery boundary) — same rule for SupraPub.
    files: PUB_BOUNDARY_FILES,
    ignores: ["src/supra/suprapub/**", "src/supra/supraset/**"],
    rules: {
      // Flat config replaces (not merges) a rule for overlapping files,
      // so this entry carries the feed patterns as well.
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            ...FEED_BOUNDARY_PATTERNS,
            ...SUPRAEXP_BOUNDARY_PATTERNS,
            ...PUB_BOUNDARY_PATTERNS,
            ...SET_BOUNDARY_PATTERNS,
            ...STRUCTURE_BOUNDARY_PATTERNS,
          ],
        },
      ],
    },
  },
  {
    // Architectural conformance (#8163): boundaries + import-x own
    // layer/import rules; dependency-cruiser owns graph rules.
    files: ["src/**/*.ts", "src/**/*.tsx"],
    plugins: { boundaries: boundariesPlugin, "import-x": importXPlugin },
    settings: {
      "boundaries/elements": [
        { type: "capability", pattern: "src/supra/*" },
        { type: "data", pattern: "src/data" },
        { type: "server", pattern: "src/server" },
        { type: "client", pattern: "src/client" },
      ],
    },
    rules: {
      "boundaries/element-types": [
        "warn",
        { default: "allow", rules: [{ from: "client", disallow: ["data", "server"] }] },
      ],
      "import-x/no-cycle": ["warn", { maxDepth: 1 }],
    },
  },
];
