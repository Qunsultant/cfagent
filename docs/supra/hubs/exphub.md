# ExpHub — Experience platform (CPO lane)

Owner lane: CPO-dhmp (`lane:cpo-dhmp`). Companion to the fleet operating plan
(`docs/plans/agentic-fleet-operating-plan.md`); this doc holds the CPO lane's substance so the
overall plan holds no lane's work.

## 1. What SupraHub platform this lane owns

**The Experience platform (ExpHub).** The owned capability is **SupraExp**
(`docs/supra/supraexp.md`): the UX platform — shell, primitives, tokens,
control plane, every surface a person sees, steers, and approves through.
Plan: `docs/plans/supraexp-platform-plan.md`. Design:
`docs/architecture/design/supraexp-design.md`. Ways:
`docs/supra/supraways/supraexp-supraway.md`. SupraSku is BizHub/CBO-owned;
ExpHub consumes it. No other capability is owned by this lane.

## 2. Capabilities, runtime, dependencies

**Consumed through doors/ports only:** every capability, via the typed v2
client (request/response), WebSocket (chat/state), signed events. MCP and
A2A are server-side; the UX never speaks them. Identity and platform
context resolve once per request (SupraSec, `resolvePlatformContext`).
**Runtime:** Docker today; end state SupraExp as its own independently
deployable Docker platform (#6946). No deterministic code in agents or
Durable Objects; agents thin with every slice.

## 3. Areas building / optimizing / retiring

- **Building:** One-Way Register whole-platform census (#7610, PR #7662) —
  one canonical implementation per slot, machine-enforced.
- **Building:** deep links slice 2 (#7494) — typed route tree as source,
  registry generated, every action addressable.
- **Optimizing:** Wave 2 shell migration W2-3 → W2-6 (#5268) — one
  template, one inset, one vocabulary on every route.
- **Optimizing:** whole-platform rendered-page tracking (#3837 follow-on) —
  recorded, configurable, never blocking.
- **Retiring:** bespoke CSS, second transports, duplicate tab/error/toast
  implementations — deprecate in place, shrink-only baselines in the
  register.

## 4. Gaps and prioritized plan

Sequence and status live in `docs/plans/supraexp-platform-plan.md`, updated
every slice PR. Standing gaps: library adoption decision after Wave 2;
#6946 slices to file, build awaits owner go; deploy freeze #7431 holds
merged work from deploying.
