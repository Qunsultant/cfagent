# SupraBrk — SupraWays

Ways owned by SupraBrk. Capability doc: [`../suprabrk.md`](../suprabrk.md).
Catalogue index: [`../supraway.md`](../supraway.md).

SupraBrk follows the catalogue ways through the resilience lens:
singular responsibility means breaker policy/state/decision live
here while SupraVia executes transport and SupraObs alerts;
one-way building means consumers depend on the breaker port, the
breaker depends on no consumer; split-on-touch keeps trip,
half-open and fallback decisions separately testable.

SupraBrk owns no capability-specific way yet; a new way joins this file
as `suprabrk-SW-1` with pattern and enforcement defined.
