// @vitest-environment node
/**
 * Issue #2433 (#1976 step 5b) — session/identity family port
 * conformance. #7385: the DO adapter and the
 * SESSION_PORTS_ENABLED flag are deleted with the DO; the
 * family's one production composition is D1
 * (d1SessionFamilyPorts / listSessionFamilyEntries in
 * src/supra/suprasec/core/sessions/session.ts).
 *
 * The SAME suite runs against (a) the D1 adapter over a fresh
 * MockD1Database and (b) the in-memory adapter (the remaining
 * test double). The family's 5a characterization leg (§3.6,
 * plus the registry listing rule) also runs through the REAL
 * family factories (session.ts / iaaaLogin.ts), which serve D1
 * unconditionally — an unbound AGENT_DB throws, never a
 * fallback.
 *
 * One named divergence between the compositions: binding
 * removal. The IdentityBindingStore contract
 * (src/supra/suprasec/core/identity/identityBinding.ts) describes
 * removeByUserAndIssuer as removing only the reverse
 * (user, issuer) index entry, and the in-memory double does
 * exactly that (the provider lookup survives). The D1 store
 * keeps one row per binding, so its removal deletes the row
 * and the provider lookup goes with it. The suite pins each
 * composition's actual behaviour explicitly (see
 * providerLookupAfterReverseRemoval) rather than papering over
 * the difference.
 *
 * Sabotage pins: an update extending absolute expiry, and a
 * listing leaking a non-UUID key as a session each turn this
 * suite red.
 */
import { describe, it, expect } from "vitest";
import { InMemorySessionFamilyAdapter } from "../src/data/inMemorySessionFamilyAdapter";
import type { SessionFamilyPorts } from "../src/data/sessionPorts";
import { createSession, d1SessionFamilyPorts, deleteSession, getSession, listSessionFamilyEntries, updateSession, wiredAccessRequestStore, wiredMembershipStore, SESSION_TTL } from "@supra/sec/sessions/session";
import { createWiredBindingStore } from "@supra/sec/identity/iaaaLogin";
import type { Membership } from "@supra/sec/authz/authorization";
import { MockD1Database } from "./mock-d1";
import type { Env, SessionData } from "../src/types";

function sessionData(createdAt: number, name = "Octo Cat"): SessionData {
  return {
    githubLogin: "octocat",
    githubAvatar: "https://avatars.example/4242",
    githubName: name,
    createdAt,
  };
}

function membership(id: string, user: string): Membership {
  return {
    membershipId: id,
    internalUserId: user,
    tenantId: "tenant-1",
    roleBindings: [],
    createdBy: "bootstrap",
    createdAtMs: 1_000,
  };
}

interface Composition {
  ports: SessionFamilyPorts;
  /** Seed a raw (possibly corrupt / non-UUID) session record. */
  seedRawSession(id: string, value: string): void;
  /** Seed a non-session family record sharing the store. */
  seedNonSessionRecords(): Promise<void>;
  /**
   * What getByProvider returns after removeByUserAndIssuer —
   * the named D1-vs-double divergence in the header.
   */
  providerLookupAfterReverseRemoval: "binding" | "null";
}

function d1Composition(): Composition {
  const d1 = new MockD1Database();
  const env = { AGENT_DB: d1 as unknown as D1Database } as unknown as Env;
  const ports = d1SessionFamilyPorts(env);
  return {
    ports,
    seedRawSession(id, value) {
      const now = Date.now();
      d1.sqlite
        .prepare(
          "INSERT INTO iaaa_sessions (id, created_at_ms, expires_at_ms, status, session_json) VALUES (?, ?, ?, 'active', ?)",
        )
        .run(id, now, now + SESSION_TTL * 1000, value);
    },
    async seedNonSessionRecords() {
      await ports.memberships.put(membership("m-9", "user-9"));
      await ports.bindings.put({
        internalUserId: "x",
        providerIssuer: "https://github.com",
        providerSubject: "4242",
        linkedAt: 1_000,
        proofOfControl: "oidc",
      });
    },
    providerLookupAfterReverseRemoval: "null",
  };
}

function memoryComposition(): Composition {
  const adapter = new InMemorySessionFamilyAdapter();
  // The double's raw row map is its test seam for corrupt /
  // non-UUID records (the D1 composition seeds its table).
  const rows = (
    adapter as unknown as {
      rows: Map<string, { value: string; expiresAtMs: number | null }>;
    }
  ).rows;
  return {
    ports: adapter,
    seedRawSession(id, value) {
      rows.set(id, { value, expiresAtMs: null });
    },
    async seedNonSessionRecords() {
      rows.set(
        "iaaa-membership:m-9",
        { value: JSON.stringify(membership("m-9", "user-9")), expiresAtMs: null },
      );
      rows.set(
        "iaaa-binding:https://github.com\u00004242",
        { value: JSON.stringify({ internalUserId: "x" }), expiresAtMs: null },
      );
    },
    providerLookupAfterReverseRemoval: "binding",
  };
}

const compositions: Array<[string, () => Composition]> = [
  ["D1 adapter", () => d1Composition()],
  ["in-memory adapter", () => memoryComposition()],
];

describe.each(compositions)("session family conformance — %s", (_name, make) => {
  const makePorts = () => make().ports;
  it("declares legacyFallback: false (KV is not part of the store)", () => {
    expect(makePorts().legacyFallback).toBe(false);
  });

  it("session create → get round-trips; corrupt value reads null; delete ends it", async () => {
    const { ports, seedRawSession } = make();
    const data = sessionData(Date.now());
    const id = await ports.sessions.create(data);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await ports.sessions.get(id)).toEqual(data);

    const corruptId = "22222222-3333-4444-5555-666666666666";
    seedRawSession(corruptId, "{not json");
    expect(await ports.sessions.get(corruptId)).toBeNull();

    await ports.sessions.delete(id);
    expect(await ports.sessions.get(id)).toBeNull();
  });

  it("update writes at the remaining absolute TTL and never extends expiry", async () => {
    const ports = makePorts();
    const now = Date.now();
    const id = await ports.sessions.create(sessionData(now, "Before"));
    const res = await ports.sessions.update(id, sessionData(now, "After"), now + 5_000);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.remainingTtlSeconds).toBe(SESSION_TTL - 5);
    }
    expect((await ports.sessions.get(id))?.githubName).toBe("After");
  });

  it("update refuses at/past absolute expiry and stores nothing; invalid createdAt refused", async () => {
    const ports = makePorts();
    const now = Date.now();
    const expiredId = "33333333-4444-5555-6666-777777777777";
    const expiredData = sessionData(now - (SESSION_TTL + 60) * 1000, "Old");
    const res = await ports.sessions.update(expiredId, expiredData, now);
    expect(res).toMatchObject({ ok: false, code: "SESSION_ABSOLUTE_EXPIRED" });
    expect(await ports.sessions.get(expiredId)).toBeNull();

    const bad = await ports.sessions.update(
      expiredId,
      { ...sessionData(now), createdAt: Number.NaN },
      now,
    );
    expect(bad).toMatchObject({ ok: false, code: "SESSION_INVALID_CREATED_AT" });
  });

  it("renew slides only when due", async () => {
    const ports = makePorts();
    const now = Date.now();
    const fresh = await ports.sessions.create(sessionData(now));
    expect(await ports.sessions.renew(fresh, sessionData(now), now)).toBe(false);

    // Inside the renew window: created near the end of the absolute TTL.
    const dueData = sessionData(now - (SESSION_TTL - 60) * 1000);
    const dueId = await ports.sessions.create(dueData);
    expect(await ports.sessions.renew(dueId, dueData, now)).toBe(true);
    expect((await ports.sessions.get(dueId))?.createdAt).toBe(now);
  });

  it("bindings: put, both lookups, reverse removal (provider lookup per composition)", async () => {
    const { ports, providerLookupAfterReverseRemoval } = make();
    const binding = {
      internalUserId: "v1:abc",
      providerIssuer: "https://github.com",
      providerSubject: "4242",
      linkedAt: 1_000,
      proofOfControl: "oidc" as const,
    };
    await ports.bindings.put(binding);
    expect(await ports.bindings.getByProvider("https://github.com", "4242")).toEqual(binding);
    expect(await ports.bindings.getByUserAndIssuer("v1:abc", "https://github.com")).toEqual(binding);
    await ports.bindings.removeByUserAndIssuer("v1:abc", "https://github.com");
    expect(await ports.bindings.getByUserAndIssuer("v1:abc", "https://github.com")).toBeNull();
    // Named divergence (see header): the double removes only
    // the reverse index; the D1 row deletion takes the provider
    // lookup with it.
    if (providerLookupAfterReverseRemoval === "binding") {
      expect(await ports.bindings.getByProvider("https://github.com", "4242")).toEqual(binding);
    } else {
      expect(await ports.bindings.getByProvider("https://github.com", "4242")).toBeNull();
    }
  });

  it("memberships: put / by-user / by-id / revoke / listAll agree", async () => {
    const ports = makePorts();
    const m = membership("m-1", "user-1");
    await ports.memberships.put(m);
    expect((await ports.memberships.getMembershipsByUser("user-1")).map((x) => x.membershipId)).toEqual(["m-1"]);
    expect((await ports.memberships.readById("m-1"))?.internalUserId).toBe("user-1");
    expect((await ports.memberships.listAll())?.map((x) => x.membershipId)).toEqual(["m-1"]);
    expect(await ports.memberships.revokeMembership("m-1", 2_000)).toBe(true);
    expect((await ports.memberships.readById("m-1"))?.revokedAtMs).toBe(2_000);
    expect(await ports.memberships.revokeMembership("missing", 2_000)).toBe(false);
  });

  it("access requests: create / pending dedupe / decide state machine", async () => {
    const ports = makePorts();
    const created = await ports.accessRequests.create({
      requesterInternalUserId: "user-1",
      requestedRole: "tenant-admin",
      tenantId: "tenant-1",
      nowMs: 1_000,
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error("unreachable");
    const dup = await ports.accessRequests.create({
      requesterInternalUserId: "user-1",
      requestedRole: "tenant-admin",
      tenantId: "tenant-1",
      nowMs: 1_100,
    });
    expect(dup).toMatchObject({ ok: false, code: "ALREADY_PENDING" });
    const badRole = await ports.accessRequests.create({
      requesterInternalUserId: "user-2",
      requestedRole: "platform-admin",
      tenantId: "tenant-1",
      nowMs: 1_200,
    });
    expect(badRole).toMatchObject({ ok: false, code: "INVALID_ROLE" });
    expect((await ports.accessRequests.list()).map((r) => r.requestId)).toEqual([created.request.requestId]);
    const decided = await ports.accessRequests.decide(created.request.requestId, "approved", "admin-1", 2_000);
    expect(decided).toMatchObject({ ok: true, request: { status: "approved" } });
    const again = await ports.accessRequests.decide(created.request.requestId, "denied", "admin-1", 3_000);
    expect(again).toMatchObject({ ok: false, code: "NOT_PENDING" });
  });

  it("bulk-revocation listing surfaces ONLY UUID-shaped session keys", async () => {
    const { ports, seedRawSession, seedNonSessionRecords } = make();
    const data = sessionData(Date.now());
    const id = await ports.sessions.create(data);
    await seedNonSessionRecords();
    seedRawSession(
      "not-a-session",
      JSON.stringify({ githubLogin: "octocat", internalUserId: "user-1" }),
    );
    const listed = await ports.sessions.listSessionsForRevocation();
    expect(listed).not.toBeNull();
    expect(listed?.map((e) => e.sessionId)).toEqual([id]);
    expect(listed?.[0].githubLogin).toBe("octocat");
  });
});

describe("Sessions family factories over D1 through the real factories (§3.6 + listing) (#6989/#7385)", () => {
  /** A D1-backed env for the session factories (the only composition). */
  function makeD1Env() {
    const d1 = new MockD1Database();
    return { d1, env: { AGENT_DB: d1 as unknown as D1Database } as unknown as Env };
  }

  it("create → get round-trips; corrupt reads null; delete ends it", async () => {
    const { d1, env } = makeD1Env();
    const data = sessionData(Date.now());
    const id = await createSession(env, data);
    expect(id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await getSession(env, id)).toEqual(data);

    // A corrupt stored value reads as null (corrupt the row in place).
    d1.sqlite
      .prepare("UPDATE iaaa_sessions SET session_json = ? WHERE id = ?")
      .run("{not json", id);
    expect(await getSession(env, id)).toBeNull();

    await deleteSession(env, id);
    expect(await getSession(env, id)).toBeNull();
  });

  it("updateSession refuses past absolute expiry (port contract §3.6)", async () => {
    const { env } = makeD1Env();
    const now = Date.now();
    const res = await updateSession(
      env,
      "33333333-4444-5555-6666-777777777777",
      sessionData(now - (SESSION_TTL + 60) * 1000),
      now,
    );
    expect(res).toMatchObject({ ok: false, code: "SESSION_ABSOLUTE_EXPIRED" });
  });

  it("binding + membership + access factories serve the family over D1", async () => {
    const { env } = makeD1Env();

    const bindings = createWiredBindingStore(env);
    const binding = {
      internalUserId: "v1:abc",
      providerIssuer: "https://github.com",
      providerSubject: "4242",
      linkedAt: 1_000,
      proofOfControl: "oidc" as const,
    };
    await bindings.put(binding);
    expect(await bindings.getByProvider("https://github.com", "4242")).toEqual(binding);

    const memberships = wiredMembershipStore(env);
    await memberships.put(membership("m-1", "user-1"));
    expect((await memberships.getMembershipsByUser("user-1")).map((m) => m.membershipId)).toEqual(["m-1"]);

    const requests = wiredAccessRequestStore(env);
    const created = await requests.create({
      requesterInternalUserId: "user-1",
      requestedRole: "tenant-admin",
      tenantId: "tenant-1",
      nowMs: 1_000,
    });
    expect(created.ok).toBe(true);
    expect(await requests.list()).toHaveLength(1);
  });

  it("listSessionFamilyEntries routes each prefix to its D1 family; unknown prefix is null", async () => {
    const { env } = makeD1Env();
    const data = sessionData(Date.now());
    const id = await createSession(env, data);
    await wiredMembershipStore(env).put(membership("m-1", "user-1"));
    await createWiredBindingStore(env).put({
      internalUserId: "v1:abc",
      providerIssuer: "https://github.com",
      providerSubject: "4242",
      linkedAt: 1_000,
      proofOfControl: "oidc",
    });

    const sessions = await listSessionFamilyEntries(env, "");
    expect(sessions?.map((e) => e.key)).toEqual([id]);
    const memberships = await listSessionFamilyEntries(env, "iaaa-membership:");
    expect(memberships?.length).toBeGreaterThan(0);
    expect(memberships?.every((e) => e.key.startsWith("iaaa-membership:"))).toBe(true);
    const bindings = await listSessionFamilyEntries(env, "iaaa-binding:");
    expect(bindings?.map((e) => e.key)).toEqual([
      "iaaa-binding:user:v1:abc\u0000https://github.com",
    ]);
    await expect(listSessionFamilyEntries(env, "no-such-family:")).resolves.toBeNull();
  });

  it("an unbound AGENT_DB throws at the factories (configuration error, no fallback)", () => {
    const env = {} as Env;
    expect(() => d1SessionFamilyPorts(env)).toThrow(/AGENT_DB is not bound/);
    expect(() => wiredMembershipStore(env)).toThrow(/AGENT_DB is not bound/);
    expect(() => wiredAccessRequestStore(env)).toThrow(/AGENT_DB is not bound/);
    expect(() => createWiredBindingStore(env)).toThrow(/AGENT_DB is not bound/);
  });
});
