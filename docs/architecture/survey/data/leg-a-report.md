---
type: survey
status: snapshot
domains: [data, platform]
capabilities: [SupraSet, SupraTap]
issue: null
adr: []
---

# Leg A survey — the ONE defaults home for broker/mode

**Tree:** `~/workspace/platform-default/cfagent-main` (fresh main tarball, tree `f7b55d2`, as supplied).
**Date:** Mon 2026-11-23. **Method:** read-only grep + file reads. No file in the tree was modified.
**Scope note:** "the one home" = `config/vocabulary.json` `defaults` block, read through `src/config/vocabulary.ts` (`vocabularyDefaults()` / `defaultFor()`). A resolver is **one-home** when its fallback value is read from that block on every call (directly or via `defaultBrokerId()` / `defaultTradingMode()` / `DEFAULT_TENANT_PROVIDERS` getters); **own-literal** when it hard-codes the value itself (even if the value agrees); **refuses** when an unspecified value is a named refusal, not a default.

---

## 1. `config/vocabulary.json` `defaults` block

`config/vocabulary.json:4-10`:

```json
"defaults": {
  "provider": "alpaca",
  "broker": "alpaca",
  "mode": "paper",
  "asset": "equity",
  "universe": "nasdaq100"
}
```

The file's own note (`config/vocabulary.json:3`) declares this block the one home: *"Issue #5516 — the `defaults` block is the ONE home for every run-level default: a surface with no selection resolves here (src/config/vocabulary.ts), never from its own literal."*

**Verdict: one-home. Platform default is alpaca/paper (broker `alpaca`, mode `paper`; provider `alpaca`, asset `equity`, universe `nasdaq100`).**

---

## 2. `src/config/vocabulary.ts` — `vocabularyDefaults()`

`src/config/vocabulary.ts:336-344`:

```ts
export function vocabularyDefaults(): Record<DefaultedAxis, string> {
  return {
    provider: defaultFor("provider"),
    broker: defaultFor("broker"),
    mode: defaultFor("mode"),
    asset: defaultFor("asset"),
    universe: defaultFor("universe"),
  };
}
```

`defaultFor()` (`src/config/vocabulary.ts:354-358`) reads `getVocabulary().defaults[axis]` and canonicalises it through `resolveValue()`; if resolution fails it returns the declared raw string (no invented value). The config is a static import (`src/config/vocabulary.ts:34`, `import raw from "../../config/vocabulary.json"`, bound as `SOURCE` at line 135) and validated at module load (`src/config/vocabulary.ts:269`, `let current: Vocabulary = validateVocabulary(SOURCE)`).

Absent/partial config: **throws at load, never falls back.** `validateVocabulary()` (`src/config/vocabulary.ts:252-258`):

```ts
const defaults = candidate.defaults ?? {};
for (const axis of DEFAULTED_AXES) {
  const value = defaults[axis];
  if (!value) throw new Error(`[vocabulary] default for "${axis}" is missing`);
  if (!axes[axis].some((e) => canon(e.id) === canon(value))) {
    throw new Error(`[vocabulary] default "${axis}=${value}" names a value the registry does not hold`);
  }
}
```

**Verdict: one-home. No fallback literal of any kind in this module — a missing or unregistered default is a load-time throw, not a silent default.**

---

## 3. `src/trading/brokerCatalog.ts` — `defaultBrokerId()` / `defaultTradingMode()`

`defaultBrokerId()` (`src/trading/brokerCatalog.ts:539-548`):

```ts
export function defaultBrokerId(): BrokerId {
  const configured = vocabularyDefaults().broker;
  if (isBrokerId(configured)) return configured;
  throw new Error(
    `[brokerCatalog] configured default broker "${configured}" is not a broker (#5516). ` +
      `Brokers: ${Object.keys(BROKER_CATALOG).join(", ")}.`,
  );
}
```

`defaultTradingMode()` (`src/trading/brokerCatalog.ts:560-574`):

```ts
export function defaultTradingMode(): TradingType {
  const configured = vocabularyDefaults().mode;
  // The TradingType guard, kept local: isTradingType lives in
  // accountBindings, which imports this module — importing it here
  // would cycle. The check is a type guard on the closed union,
  // not a default.
  if (configured === "paper" || configured === "live") return configured;
  throw new Error(
    `[brokerCatalog] configured default mode "${configured}" is not a trading type (#5516). ` +
      `Modes: paper, live.`,
  );
}
```

**Verdict: one-home, fail-closed.** Both read the vocabulary block on every call; an uncatalogued configured default throws by name (#5516) instead of substituting another broker/mode. No literal `alpaca`/`paper` appears in either function (the `"paper" || "live"` check is a type guard on the closed union, explicitly not a default).

---

## 4. `src/data/commercialPorts.ts:209` — `DEFAULT_TENANT_PROVIDERS`

`src/data/commercialPorts.ts:209-216`:

```ts
export const DEFAULT_TENANT_PROVIDERS: TenantProviders = {
  get dataProviderId() {
    return vocabularyDefaults().provider;
  },
  get brokerId() {
    return vocabularyDefaults().broker;
  },
};
```

Getters, not literals — a config change moves them on every access (comment at lines 205-207, #5516). The comment above (lines 196-205) states the tenant broker default is Alpaca and adds: *"Paper is not stored here: it is the mode default (TEST) applied by the trade-environment resolver, so live remains an explicit act."* The D1 adapter honours it: absent row → `{ ...DEFAULT_TENANT_PROVIDERS }` (`src/data/d1CommercialAdapter.ts:433-444`), and blank stored fields fall back to the same getters.

**Verdict: one-home. Tenant default broker is `alpaca` (via the vocabulary getter). Tenant mode `paper` is NOT carried by this object — it arrives separately via `defaultTradingMode()` / the TEST→paper environment mapping.**

---

## 5. `src/client/tenantProviders.ts:80` — `DEFAULT_TENANT_PROVIDERS_STATE`

`src/client/tenantProviders.ts:80-91`:

```ts
export const DEFAULT_TENANT_PROVIDERS_STATE: TenantProvidersState = {
  // Issue #5516: what a fresh browser shows before the server row loads is
  // read from the one externalized block (`config/vocabulary.json`), the same
  // reader the server default uses — no second copy to drift, and a config
  // change moves both.
  get dataProviderId() {
    return vocabularyDefaults().provider;
  },
  get brokerId() {
    return vocabularyDefaults().broker;
  },
};
```

`readTenantProvidersState()` (`src/client/tenantProviders.ts:176-180`) returns the in-memory state, else the localStorage mirror (`readMirrorState()`, lines 155-160: `readStored(key) ?? DEFAULT_TENANT_PROVIDERS_STATE.<field>`). `useTenantProviders()` (lines 247+) initialises from that and then loads the server row. `labelForBroker()` (lines 139-142) prefers the server's served display name when the id is the current selection, else the catalog-derived `brokerOptions()` label, else the raw id; `currentBrokerLabel()` (lines 184-186) is `labelForBroker` over the current state.

**Verdict: one-home. A fresh browser with no stored selection resolves to provider `alpaca` / broker `alpaca` (vocabulary getters), then the server row replaces it when loaded.**

---

## 6. `src/services/tenantProviders.ts` — `resolveTenantBrokerSelection` / `resolveTenantBroker`

`resolveTenantBrokerSelection()` (`src/services/tenantProviders.ts:132-147`): env override first (`TENANT_BROKER_ID ?? BROKER_ID`, validated by `isBrokerId`), then the stored selection via `adapter.getTenantBrokerSelection()`, else `null`. No literal anywhere — presence-aware, never a default.

`resolveTenantBroker()` (`src/services/tenantProviders.ts:169-177`):

```ts
export async function resolveTenantBroker(env: unknown): Promise<BrokerId> {
  const stored = await resolveTenantBrokerSelection(env);
  // The default is declared as a plain string (TenantProviders is built
  // from DB rows), so the same guard as the stored selection applies:
  // a default that is not a known broker id falls back to the platform default.
  const fallback = DEFAULT_TENANT_PROVIDERS.brokerId;
  return stored ?? (isBrokerId(fallback) ? fallback : "alpaca");
}
```

Exact chain: **stored selection ?? vocabulary default (`DEFAULT_TENANT_PROVIDERS.brokerId` getter) ?? literal `"alpaca"`**. The literal only fires if the vocabulary default itself is not a known broker id — i.e. the config is broken in a way `defaultBrokerId()` would have thrown on; it agrees in value with the one home but is a second literal. Sibling resolvers in the same file route through the one home with no literal: `resolveTenantProviders()` (lines 111-121, no adapter / throw → `{ ...DEFAULT_TENANT_PROVIDERS }`) and `resolveEffectiveTenantProviders()` (lines 306-313, `stored ?? DEFAULT_TENANT_PROVIDERS.<field>`).

**Verdict: one-home with a literal backstop.** The effective default is the vocabulary value; the `"alpaca"` literal at line 176 is a last-resort guard, not the operative default.

---

## 7. `src/services/runBrokerContext.ts` — `resolveRunBrokerContext()`

`src/services/runBrokerContext.ts:86-...` (full function, lines 86-133):

```ts
export async function resolveRunBrokerContext(input: ResolveRunBrokerContextInput): Promise<RunBrokerContext> {
  const selection = input.selection ?? {};
  const explicitBroker = isBrokerId(selection.brokerId) ? selection.brokerId : null;
  const brokerId = explicitBroker ?? (await resolveTenantBroker(input.env));
  const source: RunBrokerContext["source"] = explicitBroker ? selection.source ?? "caller" : "tenant";

  const explicitMode = asMode(selection.mode);
  let mode = explicitMode;
  let modeSource: EffectiveModeSource = "selection";
  if (!mode) {
    const effective = await resolveScheduledEffectiveMode({
      env: input.env,
      brokerId,
      environment: input.environment,
    });
    if (!effective) {
      throw new Error(
        codedMessage(
          "FAILURE_BROKER_UNAVAILABLE",
          `the trading mode for ${brokerId} could not be resolved (environment: ${input.environment ?? "unset"}); the run was not started`,
        ),
      );
    }
    mode = effective.mode;
    modeSource = effective.modeSource;
  }

  if (input.requireCapability) {
    const declared = BROKER_CATALOG[brokerId]?.supports?.[input.requireCapability];
    if (declared !== true) {
      throw new Error(
        codedMessage(
          "FAILURE_BROKER_UNAVAILABLE",
          `${brokerId} does not declare ${input.requireCapability}; choose a broker that does`,
        ),
      );
    }
  }
  ...
}
```

Exact chain: **broker = explicit selection (validated) ?? `resolveTenantBroker(env)`** (which is §6's chain); **mode = explicit `live`/`paper` ?? `resolveScheduledEffectiveMode()`**; unresolvable mode **throws** `FAILURE_BROKER_UNAVAILABLE` — never guessed. `resolveScheduledEffectiveMode()` (`src/services/scheduledEffectiveMode.ts`): for Alpaca, `resolveAlpacaTradingBase()` — pin `ALPACA_TRADING_TYPE` → selection TEST/PROD → inference from the base-URL host (paper host when unconfigured, `src/trading/alpaca/optionsData.ts:127-180`); for non-Alpaca, the catalog mapping TEST→paper / PROD→live, and `undefined` when the environment is missing. Capability gate: the broker must declare `BROKER_CATALOG[brokerId].supports[requireCapability]`, else the run is refused before any stage runs.

**Verdict: one-home for the broker; refuses for the mode.** No literal broker/mode default in this module — the broker comes from §6, the mode from the environment/pin/inference chain, and a missing mode fails closed (except the Alpaca inference leg, which always resolves, defaulting to paper on an unconfigured base URL).

---

## 8. `src/services/providerConnections.ts` — `resolveScreenSelection()`

`src/services/providerConnections.ts:294-...` (unconfigured leg, lines 321-337):

```ts
  if (brokerRead.status === "unconfigured") {
    brokerId = defaultBrokerId();
    mode = defaultTradingMode();
    const defaultEnvironment = environmentForTradingType(brokerId, mode);
    if (!defaultEnvironment) {
      throw new Error(
        `[providerConnections] the configured default broker "${brokerId}" cannot trade in the ` +
          `configured default mode "${mode}" (#5104). No environment maps to that mode.`,
      );
    }
    environment = defaultEnvironment;
  } else {
```

Failure modes are all named refusals: no login → `UNCONFIGURED`; store failure → `STORE_UNAVAILABLE` (`readTenantBrokerSelection()`, lines 237-292, never defaults — absent ⇒ `unconfigured`, unreadable ⇒ `store_unavailable`); defaulted broker without a credential → `CONNECTION_NOT_BOUND`. A stored selection uses the settings environment + `tradingTypeFor()`.

**Verdict: one-home.** Unconfigured → `defaultBrokerId()` + `defaultTradingMode()` + catalog-inverse environment. No other literal default.

---

## 9. `src/trading/options/unifiedOptionsService.ts` — `resolveEngineClient()`

`src/trading/options/unifiedOptionsService.ts:662-...` (lines 662-700):

```ts
  async resolveEngineClient(): Promise<{ engineClient: ETradeRestClient | OptionChainSource; platformRunId?: string }> {
    // Issue #5104 (DEFAULT part of B1): the manual entry reads the
    // broker through the presence-aware seam — an unconfigured tenant
    // falls back to the EXISTING vocabulary default:
    // the configured default broker in its configured default mode,
    // in the environment the catalog maps that mode to. A genuine
    // store failure still refuses with the named reason — it is
    // never masked by a fallback.
    const brokerRead = await readTenantBrokerSelection(this.env);
    if (brokerRead.status === "store_unavailable") {
      throw new Error(brokerRead.error);
    }
    const broker =
      brokerRead.status === "unconfigured" ? defaultBrokerId() : brokerRead.brokerId;
    let platformEnv = this.overrideEnv;
    if (brokerRead.status === "unconfigured") {
      const fallbackMode = defaultTradingMode();
      const defaultEnvironment = environmentForTradingType(broker, fallbackMode);
      if (!defaultEnvironment) {
        throw new Error(
          `[unifiedOptionsService] the configured default broker "${broker}" cannot trade in the ` +
            `configured default mode "${fallbackMode}" (#5104). No environment maps to that mode.`,
        );
      }
      platformEnv = defaultEnvironment;
    }
    if (broker !== "etrade") {
      const platform = TradingPlatformRegistry.getPlatform(
        broker, this.env, this.orm, this.userLogin, platformEnv,
      );
      const chainSource = platformChainSource(platform);
      if (chainSource) {
        return { engineClient: chainSource };
      }
      // Issue #3460: the selected broker's platform has no options
      // chain source — refuse with a named error. Falling through
      // here used to screen E*TRADE data under another broker's name.
      throw new Error(
        `provider_unsupported: broker "${broker}" does not provide an options chain source ...`,
      );
    }
```

**Verdict: one-home.** Unconfigured → `defaultBrokerId()` + `defaultTradingMode()` + catalog-inverse environment; a store failure throws; a broker with no chain source throws `provider_unsupported` — no fallback to E*TRADE data.

---

## 10. Other resolvers that produce a broker/mode default

Sweep: `alpaca` / `public` / `etrade` / `paper` as literal defaults, `DEFAULT_.*BROKER`, `defaultBroker`, `defaultMode` across `src/` (tests excluded). No `?? "public"` / `|| "public"` default exists anywhere; `public` appears only as an explicit selection target and as route `auth: "public"` metadata.

### One-home (route through the vocabulary default)

| Resolver | File:line | Behaviour |
|---|---|---|
| `DEFAULT_BROKER_ID` / `DEFAULT_DATA_PROVIDER_ID` | `src/services/optionsProviderContext.ts:78-79` | `= DEFAULT_TENANT_PROVIDERS.brokerId` (getter) — derived, never a second copy. `resolveTenantProviderContext()` (line 131) normalises unknown stored ids to these. |
| `resolveTenantProviderContext()` | `src/services/optionsProviderContext.ts:131` | Unknown/absent stored id → the one-home default, with `*FellBack` flags. |
| Screener agent screen entry | `src/agents/screener-agent.ts:3202` | `brokerRead.status === "unconfigured" ? defaultBrokerId() : brokerRead.brokerId`, mode `defaultTradingMode()` + catalog-inverse env. |
| Goal-leg host dispatch | `src/services/goalLegHostDispatch.ts:162` | Unconfigured → `{ broker: defaultBrokerId(), mode: defaultTradingMode() }`; store failure → no pair. |
| NLQ options strategy | `src/agents/nlqOptionsStrategy.ts:1564` | `deps?.broker ?? defaultBrokerId()`. |
| Order-cancel ledger stamping | `src/services/orderCancellation.ts:911,940` | `ledger?.broker ?? defaultBrokerId()` (ledger identity for the run record, not a run default). |
| Schedules route, create leg | `src/agents/routes/schedules.ts:2078,2086` | Unconfigured → `defaultBrokerId()` / `defaultTradingMode()`; see the etrade exception below for the unreadable-store leg. |
| Research execution view | `src/services/researchExecutionView.ts:85-91` | Default venue read from `resolveResearchVenue({})` (§10, researchVenue row below). |

### Own-literal (value agrees with the one home, but hard-coded)

| Resolver | File:line | Behaviour |
|---|---|---|
| `COPILOT_BROKER_ID` | `src/agents/copilotTradingMode.ts:52` | `export const COPILOT_BROKER_ID = "alpaca";` Used by `resolveCopilotTradingSelection()` (`storedBrokerId ?? COPILOT_BROKER_ID`, lines ~101-115) and by `src/mcps/openaimp/marketDataCommands.ts:612,787,876` (`broker: COPILOT_BROKER_ID`) and `src/agents/orchestrator/scheduledTasksCopilot.ts:323`. Mode: `STOCK_COPILOT_MODE` / `ALPACA_TRADING_TYPE` / settings, defaulting to TEST/paper. **Own literal — never reads the vocabulary.** |
| `TRADING_AGENT_CONFIG_BASELINE.defaultProvider` | `src/config/tradingAgentConfig.ts:41-46` | `defaultProvider: "alpaca"` (comment cites #3812). `getTradingAgentConfig()` (lines 67-83) lets env `TRADING_AGENT_DEFAULT_PROVIDER` override it. **Own literal.** |
| `resolveResearchVenue()` mode | `src/services/researchVenue.ts:103` | `const effectiveMode = modeCandidate ?? "paper";` — broker leg is one-home (`brokerCandidate ?? DEFAULT_TENANT_PROVIDERS.brokerId`, line 101-102), but the **mode is a literal `"paper"`**, not `defaultTradingMode()`. |
| NLQ binding list / switch | `src/agents/nlq/execution.ts:1842,1911` | `const listMode = mode ?? "paper";` / `const switchMode = mode ?? "paper";` — mode-only literals for account listing/switching. |
| First-run wizard | `src/client/firstRunBrokerStep.ts:50` | `const broker = input.broker === "etrade" ? "etrade" : "alpaca";` — any non-etrade input (including unknown) becomes alpaca. **Own literal.** |
| `modeFromEnvironment()` | `src/agents/routes/brokerOrders.ts:104-106` | `return requestedEnv === "PROD" ? "live" : "paper";` — env→mode mapping, not a stored default; paper is the else-leg. |
| `resolveAlpacaTradingBase()` | `src/trading/alpaca/optionsData.ts:127-180` | Alpaca-specific: pin → selection → inference; an unconfigured base URL infers paper (`ALPACA_PAPER_HOST`, line ~113). Mode inference, not a broker default. |

### Refuses, or defaults to E*TRADE (NOT alpaca/paper)

| Resolver | File:line | Behaviour |
|---|---|---|
| `LEGACY_UNREADABLE_BROKER` | `src/agents/routes/schedules.ts:85` | `const LEGACY_UNREADABLE_BROKER = "etrade";` Used at lines 2078-2086 **only when the store is unreadable** (not when unconfigured — that leg uses `defaultBrokerId()`). A store read failure stamps new schedules as etrade. **Own literal, NOT alpaca.** |
| `guardScheduledBrokerAuth()` | `src/services/scheduledBrokerGuard.ts:79-...` | Unconfigured **or** store-unreadable → `{ brokerId: null, blocked: false, legacy: true }` — the caller then runs the legacy **E*TRADE preflight** (`src/services/scheduledTasks.ts:980-1006`). Scheduled runs for an unconfigured tenant do **not** resolve to the vocabulary default here; they keep pre-#3655 E*TRADE behaviour. **NOT alpaca/paper.** |
| Draft-order broker | `src/agents/routes/brokerOrders.ts:438` | `const draftBroker = ((existingRecord.broker as string | undefined) \|\| "etrade").toLowerCase()` — legacy drafts without a broker read as etrade. Same in `src/agents/routes/etradeBrokerOrders.ts:231`. Deliberate legacy provenance, not a live default. |
| Legacy-run provenance normalisers | `src/data/discoveryRunPorts.ts:192`; `src/data/scanRunPorts.ts:66`; `src/data/ivHistoryPorts.ts:67` | `value === "alpaca" ? "alpaca" : "etrade"` — absent/unrecognised broker on a historical run reads as etrade, because pre-provenance runs were produced by the E*TRADE-wired engine. Deliberate; not a live default. |
| Drizzle column defaults | `src/data/drizzleSchema.ts:356,358,1568` | `agent_tenant_settings.data_provider_id` / `.broker_id` and `iv_history.broker` carry `.default("etrade")`. The schema comments (lines 355, 357) call them pre-#3990/#3937 leftovers: *"reads never see it (the adapter applies the alpaca default); changing it needs a migration slice"*. **A second default home at the DB level, value etrade, reachable only if a row is inserted without the adapter's values.** |
| `resolveTenantBroker()` backstop | `src/services/tenantProviders.ts:176` | Literal `"alpaca"` if the vocabulary default is uncatalogued (§6). Value agrees; still a literal. |

### Not a broker/mode default (checked, excluded)

- `src/agents/nlq/planning.ts:664-671` — NLQ data-provider tri-state defaults to `"hybrid"` (yfinance/alpaca/hybrid), not a broker/mode default.
- `src/client/brokerPortfolio.ts:200` — `fallback === "PROD" ? "live" : "paper"`, an env→mode mapping.
- `src/data/providerConfigPorts.ts:180` — capability routing (`primaryProviderId: "etrade"` for quotes gap-fill), not a default.
- `src/agents/routes/brokerConnect.ts:168` — `"public"` as an explicit broker target in a connect flow, not a default.

### Absent from this tree

- **`repairBlankBrokerSchedules` / the #6301 fire-time blank→alpaca/paper guard: not present.** Grep for `repairBlankBrokerSchedules` and `guardScheduledBrokerAuth`'s blank-repair finds nothing in this tree; `scheduledBrokerGuard.ts` is the older #3655 version above. The blank-schedule repair described for #6301 has not landed on this main.

---

## 11. `environment.config.json` — broker/mode defaults

**None.** Its `defaults` block (`environment.config.json:8-...`) holds etapi screener/strategy numbers (`defaultMaxDte: 90`, `defaultMinDte: 0`, `defaultQuoteAgeSeconds: 60`, `defaultOrderType: "MARKET"`, `defaultOrderQuantity: 1`, model ids) — no broker, mode, provider, or universe key. `"environment": "PROD"` (line 7) selects the active environment section; the only `mode` values are payment-gateway modes (`"mode": "test"` / `"mode": "live"` under `payments`, lines 274/308 etc.), not trading broker/mode.

**Verdict: carries no broker/mode defaults.**

---

## 12. Conclusion

- **Platform default alpaca/paper: YES, in the one home.** `config/vocabulary.json:4-10` declares `broker: "alpaca"`, `mode: "paper"` (with `provider: "alpaca"`, `asset: "equity"`, `universe: "nasdaq100"`), and every mainstream resolver — `defaultBrokerId()` / `defaultTradingMode()` (§3), `resolveScreenSelection()` (§8), `resolveEngineClient()` (§9), the screener agent, goal-leg dispatch, NLQ options strategy, and the schedules create leg — reads it on every call, with fail-closed behaviour on a bad config.
- **Tenant default alpaca/paper: YES for the broker, via the one home; the mode is not stored as a tenant default.** `DEFAULT_TENANT_PROVIDERS.brokerId` (§4) and the client mirror (§5) are getters on the vocabulary block, so the tenant broker default is `alpaca`. Mode `paper` is not a field of the tenant object by design — it is applied per run via `defaultTradingMode()` (§3) or the TEST→paper environment mapping.
- **Places where the platform or tenant default is NOT alpaca/paper:**
  1. **Scheduled-run auth guard** — `src/services/scheduledBrokerGuard.ts`: unconfigured/unreadable tenant → legacy E*TRADE preflight (`legacy: true`), not the vocabulary default.
  2. **Schedules create leg, unreadable store** — `src/agents/routes/schedules.ts:85,2078-2086`: `LEGACY_UNREADABLE_BROKER = "etrade"` stamps etrade when the store cannot be read (unconfigured leg is correctly alpaca/paper).
  3. **DB column defaults** — `src/data/drizzleSchema.ts:356,358,1568`: `agent_tenant_settings` broker/provider and `iv_history.broker` default to `"etrade"` (acknowledged pre-#3990/#3937 leftovers; reads never see them, but a row inserted outside the adapter would).
  4. **Legacy draft orders** — `src/agents/routes/brokerOrders.ts:438`, `src/agents/routes/etradeBrokerOrders.ts:231`: broker-less drafts read as etrade (deliberate legacy provenance).
  5. **Legacy-run provenance normalisers** — `src/data/discoveryRunPorts.ts:192`, `src/data/scanRunPorts.ts:66`, `src/data/ivHistoryPorts.ts:67`: unknown broker on a historical run reads as etrade (deliberate).
  6. **Copilot broker literal** — `src/agents/copilotTradingMode.ts:52`: `COPILOT_BROKER_ID = "alpaca"` is its own literal; it agrees with the one home but does not read it (same for its consumers in `marketDataCommands.ts` and `scheduledTasksCopilot.ts`).
  7. **Trading-agent baseline** — `src/config/tradingAgentConfig.ts:41-46`: `defaultProvider: "alpaca"` is its own literal (env-overridable).
  8. **Research venue mode** — `src/services/researchVenue.ts:103`: `modeCandidate ?? "paper"` is a literal, not `defaultTradingMode()` (broker leg is one-home).
  9. **NLQ binding modes** — `src/agents/nlq/execution.ts:1842,1911`: `mode ?? "paper"` literals (agree in value).
  10. **First-run wizard** — `src/client/firstRunBrokerStep.ts:50`: non-etrade input becomes alpaca by literal.
  11. **`resolveTenantBroker()` backstop** — `src/services/tenantProviders.ts:176`: literal `"alpaca"` if the vocabulary default is uncatalogued (agrees in value; fires only on broken config).
  12. **#6301 blank-broker repair absent** — no `repairBlankBrokerSchedules` / fire-time blank→alpaca/paper guard exists in this tree; a blank stored schedule is not repaired at fire time here.

---

## Conformance table

| Resolver | File:line | Fallback when unspecified | Verdict |
|---|---|---|---|
| `defaults` block | `config/vocabulary.json:4-10` | provider `alpaca`, broker `alpaca`, mode `paper`, asset `equity`, universe `nasdaq100` | **one-home** (the home itself) |
| `vocabularyDefaults()` / `defaultFor()` | `src/config/vocabulary.ts:336,354` | Reads the block; missing/unregistered default throws at load | **one-home** |
| `defaultBrokerId()` | `src/trading/brokerCatalog.ts:539` | Vocabulary `broker`; uncatalogued → throw | **one-home / refuses** |
| `defaultTradingMode()` | `src/trading/brokerCatalog.ts:560` | Vocabulary `mode`; not `paper`/`live` → throw | **one-home / refuses** |
| `DEFAULT_TENANT_PROVIDERS` | `src/data/commercialPorts.ts:209` | Getters → vocabulary `provider`/`broker` (broker `alpaca`; no mode stored) | **one-home** |
| `DEFAULT_TENANT_PROVIDERS_STATE` | `src/client/tenantProviders.ts:80` | Getters → vocabulary `provider`/`broker`; mirror/localStorage first | **one-home** |
| `resolveTenantBrokerSelection()` | `src/services/tenantProviders.ts:132` | Env override → stored → `null` (never a default) | **refuses** (presence-aware) |
| `resolveTenantBroker()` | `src/services/tenantProviders.ts:169` | Stored ?? vocabulary broker ?? literal `"alpaca"` | **one-home + literal backstop** |
| `resolveTenantProviders()` / `resolveEffectiveTenantProviders()` | `src/services/tenantProviders.ts:111,306` | `{ ...DEFAULT_TENANT_PROVIDERS }` / stored ?? that | **one-home** |
| `resolveRunBrokerContext()` | `src/services/runBrokerContext.ts:86` | Explicit ?? `resolveTenantBroker()`; mode explicit ?? `resolveScheduledEffectiveMode()`; unresolvable mode → throw; capability gate → throw | **one-home / refuses** |
| `resolveScreenSelection()` | `src/services/providerConnections.ts:294` | Unconfigured → `defaultBrokerId()` + `defaultTradingMode()` + catalog env; store failure → refusal | **one-home / refuses** |
| `resolveEngineClient()` | `src/trading/options/unifiedOptionsService.ts:662` | Unconfigured → `defaultBrokerId()` + `defaultTradingMode()`; store failure → throw; no chain source → `provider_unsupported` | **one-home / refuses** |
| `DEFAULT_BROKER_ID` / `resolveTenantProviderContext()` | `src/services/optionsProviderContext.ts:78,131` | `DEFAULT_TENANT_PROVIDERS.brokerId` (getter) | **one-home** |
| Screener agent / goal-leg / NLQ options / schedules create / order-cancel ledger | `src/agents/screener-agent.ts:3202`; `src/services/goalLegHostDispatch.ts:162`; `src/agents/nlqOptionsStrategy.ts:1564`; `src/agents/routes/schedules.ts:2078`; `src/services/orderCancellation.ts:911,940` | `defaultBrokerId()` / `defaultTradingMode()` | **one-home** |
| `COPILOT_BROKER_ID` / copilot selection | `src/agents/copilotTradingMode.ts:52` | Literal `"alpaca"`; mode TEST/paper via env/settings | **own-literal** (agrees) |
| `TRADING_AGENT_CONFIG_BASELINE` | `src/config/tradingAgentConfig.ts:41` | Literal `defaultProvider: "alpaca"` (env-overridable) | **own-literal** (agrees) |
| `resolveResearchVenue()` | `src/services/researchVenue.ts:95` | Broker: one-home; mode: literal `"paper"` (line 103) | **one-home (broker) / own-literal (mode)** |
| NLQ binding list/switch | `src/agents/nlq/execution.ts:1842,1911` | Literal `mode ?? "paper"` | **own-literal** (agrees) |
| First-run wizard | `src/client/firstRunBrokerStep.ts:50` | Non-etrade input → literal `"alpaca"` | **own-literal** (agrees) |
| `guardScheduledBrokerAuth()` | `src/services/scheduledBrokerGuard.ts:79` | Unconfigured/unreadable → legacy E*TRADE preflight (`legacy: true`) | **NOT alpaca/paper** |
| `LEGACY_UNREADABLE_BROKER` | `src/agents/routes/schedules.ts:85` | Literal `"etrade"` on unreadable store | **NOT alpaca/paper** |
| Drizzle column defaults | `src/data/drizzleSchema.ts:356,358,1568` | Literal `.default("etrade")` (pre-#3990/#3937 leftovers) | **NOT alpaca/paper** |
| Draft-order broker | `src/agents/routes/brokerOrders.ts:438`; `src/agents/routes/etradeBrokerOrders.ts:231` | Broker-less draft → literal `"etrade"` | **NOT alpaca/paper** (legacy provenance) |
| Legacy-run provenance normalisers | `src/data/discoveryRunPorts.ts:192`; `src/data/scanRunPorts.ts:66`; `src/data/ivHistoryPorts.ts:67` | Unknown broker on historical run → `"etrade"` | **NOT alpaca/paper** (legacy provenance) |
| `resolveAlpacaTradingBase()` | `src/trading/alpaca/optionsData.ts:127` | Pin → selection → inference; unconfigured base URL infers paper | **own-literal** (Alpaca mode inference; paper) |
| `environment.config.json` | `environment.config.json:8` | No broker/mode/provider keys; only etapi numbers + payment-gateway test/live modes | **n/a — carries no broker/mode default** |
