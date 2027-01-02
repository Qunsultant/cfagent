/**
 * Issue #6926 — lazy breaker hydration.
 *
 * The feed run hung to the 240s deadline on a cross-request
 * promise: the durable breaker started its D1 load in the
 * constructor, so a request that built an ETradeService without
 * calling execute() (e.g. a provider-status read) cancelled the
 * load, leaving a dead promise the feed run then awaited. These
 * tests pin the fix: construction starts NO store load, the load
 * starts on first execute (once, shared by concurrent executes),
 * and an operator reset before first execute still persists.
 */
import { describe, it, expect } from "vitest";
import { BREAKER_PROVIDER_IDS, type BreakerPolicy } from "../src/supra/suprabrk/ports/breakerPorts";
import { DurableCircuitBreaker } from "../src/supra/suprabrk/adapters/durableBreakerAdapter";
import { createDurableBreakerRegistry } from "../src/supra/suprabrk/ports/createBreakerPorts";
import { InMemoryBreakerStateStoreAdapter } from "../src/data/inMemoryBreakerStateStoreAdapter";
import type { BreakerStateStore } from "../src/supra/suprabrk/ports/breakerStateStorePorts";

const policy: BreakerPolicy = {
  failureThreshold: 3,
  resetTimeoutMs: 30_000,
  halfOpenMaxProbes: 1,
};

function clock(startMs = 1_000_000) {
  let now = startMs;
  return {
    nowMs: () => now,
    advance: (ms: number) => {
      now += ms;
    },
  };
}

const noSleep = async () => {};
/** Single-attempt retry: one fn invocation per execute (default policy retries 3x). */
const once = { maxAttempts: 1, baseDelayMs: 0, maxDelayMs: 0, jitterRatio: 0 };
const boom = () => Promise.reject(new Error("provider down"));
const ok = () => Promise.resolve("live");

/** Counting wrapper over a backing store; reads through the inner adapter keep counts clean. */
function countingStore(
  inner: BreakerStateStore,
): BreakerStateStore & { loads: number; saves: number } {
  let loads = 0;
  let saves = 0;
  return {
    get loads() {
      return loads;
    },
    get saves() {
      return saves;
    },
    load: async (providerId: string) => {
      loads += 1;
      return inner.load(providerId);
    },
    save: async (row) => {
      saves += 1;
      return inner.save(row);
    },
    claimTripAlert: (transitionId: string, atMs: number, token: string) =>
      inner.claimTripAlert(transitionId, atMs, token),
  };
}

/** Yield past the fire-and-forget hydration + persist chain, then drain the queue. */
async function flushPersist(breaker: DurableCircuitBreaker): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await breaker.drain();
}

describe("breaker lazy hydration (#6926)", () => {
  it("hydration does NOT start at construction; first execute loads once and completes", async () => {
    const inner = new InMemoryBreakerStateStoreAdapter();
    const store = countingStore(inner);
    const c = clock();
    const b = new DurableCircuitBreaker("etrade", policy, store, { nowMs: c.nowMs });

    // Construction — plus a full macrotask flush — starts no load.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.loads).toBe(0);

    await expect(b.execute(ok, { sleep: noSleep })).resolves.toEqual({
      status: "success",
      value: "live",
      state: "closed",
    });
    expect(store.loads).toBe(1);

    // A second execute reuses the settled load; it does not reload.
    await expect(b.execute(ok, { sleep: noSleep })).resolves.toEqual({
      status: "success",
      value: "live",
      state: "closed",
    });
    expect(store.loads).toBe(1);
  });

  it("an operator reset before first execute persists (closed, sequence preserved)", async () => {
    const inner = new InMemoryBreakerStateStoreAdapter();
    const store = countingStore(inner);
    const c = clock();

    // Pre-seed a tripped row: breaker A trips, persists, and is discarded.
    const a = new DurableCircuitBreaker("etrade", policy, store, { nowMs: c.nowMs });
    for (let i = 0; i < 3; i++) {
      await expect(a.execute(boom, { sleep: noSleep, retryPolicy: once })).rejects.toThrow(
        "provider down",
      );
    }
    await a.drain();
    const seeded = await inner.load("etrade");
    expect(seeded?.state).toBe("open");
    const seededSeq = seeded?.transitionSeq ?? 0;
    expect(seededSeq).toBeGreaterThan(0);

    // Breaker B is constructed (no load yet) and reset with NO execute.
    const loadsBefore = store.loads;
    const b = new DurableCircuitBreaker("etrade", policy, store, { nowMs: c.nowMs });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.loads).toBe(loadsBefore);
    b.reset();
    // The reset itself starts the load; the persist lands after it.
    await flushPersist(b);

    const row = await inner.load("etrade");
    expect(row?.state).toBe("closed");
    expect(row?.consecutiveFailures).toBe(0);
    // The reset never rewinds the sequence: the tripped row's seq survives.
    expect(row?.transitionSeq).toBe(seededSeq);

    // A fresh instance stays closed after the reset, as before.
    const d = new DurableCircuitBreaker("etrade", policy, store, { nowMs: c.nowMs });
    await expect(d.execute(ok, { sleep: noSleep })).resolves.toEqual({
      status: "success",
      value: "live",
      state: "closed",
    });
  });

  it("registry construction starts no load; snapshots stay load-free; resetAll persists resets", async () => {
    const inner = new InMemoryBreakerStateStoreAdapter();
    const store = countingStore(inner);
    const c = clock();
    const registry = createDurableBreakerRegistry(store, { nowMs: c.nowMs });

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.loads).toBe(0);

    // Materializing one breaker still starts no load.
    const etrade = registry.breakerFor("etrade");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.loads).toBe(0);

    // snapshots() lists every provider without touching the store.
    const snaps = registry.snapshots();
    expect(snaps.map((s) => s.providerId).sort()).toEqual([...BREAKER_PROVIDER_IDS].sort());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.loads).toBe(0);

    // First execute loads once, for that provider only.
    await expect(etrade.execute(ok, { sleep: noSleep })).resolves.toEqual({
      status: "success",
      value: "live",
      state: "closed",
    });
    expect(store.loads).toBe(1);

    // resetAll() starts the (fire-and-forget) load for every
    // not-yet-hydrated breaker, so an operator reset persists
    // even for breakers that never executed.
    registry.resetAll();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(store.loads).toBe(BREAKER_PROVIDER_IDS.length);
  });
});
