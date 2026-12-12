# SupraSet — SupraWays

Ways owned by SupraSet. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`supraset-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../supraset.md`](../supraset.md). Catalogue index: [`../supraway.md`](../supraway.md).

### The resolution way (supraset-SW-1)


Env, exec mode, context, and selections all resolve through the one platform resolver — no second resolver, no direct env reads in business code, no hand-built context. The resolver (`resolvePlatformContext`) runs once per session/request and yields platform → tenant → user → subscription/tier → role; missing config is a named refusal, never a silent default.

**Intent:** one resolver for env, exec mode, context, and selections. **Determinism:** deterministic — the same session/request resolves to the same context on every call; a pin test fails the build on a second resolver or a direct env read in business code. **Dispatch:** any door. **Residency:** as the resolver's. **Exec mode:** as the caller's. **Attendance:** n/a. **Evidence:** the one resolver, the resolved context on the run record, the pin test, named refusals.

The way is defined by #7320; its mechanism is `resolvePlatformContext` (session-cached, re-resolves only on sign-in / subscription-change / role-change / tenant-change) + SupraSet value resolution + SupraReg canonical-id resolution. CEO owns env / exec / context / resolvers. Added 2026-12-10 by #3837.
