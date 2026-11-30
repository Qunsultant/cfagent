// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { handleAccountBindingRoutes } from "../src/server/routes/handlers/accountBindings";
import { AccountBindingSelector } from "../src/client/AccountBindingSelector";
import { ActiveBindingBadge } from "../src/client/ActiveBindingBadge";
import { InlineAccountBindingSelector } from "../src/client/InlineAccountBindingSelector";
import {
  adoptAccountBinding,
  invalidateAccountBindings,
  switchAccountBinding,
  useActiveAccountBinding,
} from "../src/client/accountBindingStore";
import type { Env } from "../src/types";

// #6874 (jsdom, #6102 pattern): this file MUST NOT import
// tests/mock-d1.ts — it imports node:sqlite, which cannot bundle in
// jsdom and fails the whole file at collection. Instead the
// account-binding port module is mocked with an in-memory stub store
// implementing the same five methods the service calls
// (listBindings / upsertBinding / removeBinding / getRegistryJson /
// putRegistryJson); the real D1 store is covered by the
// node-environment binding tests. Login keys are lowercased, bindings
// sort by broker/mode/accountType/scope, and upsert replaces the slot
// — exactly as D1AccountBindingStore does.
const { stubBindings, stubRegistries } = vi.hoisted(() => ({
  stubBindings: new Map<string, Array<Record<string, unknown>>>(),
  stubRegistries: new Map<string, string>(),
}));
vi.mock("../src/data/createAccountBindingPorts", () => ({
  getAccountBindingStore: async (env: { AGENT_DB?: unknown }) => {
    if (!env.AGENT_DB) return null;
    const key = (login: string) => login.trim().toLowerCase();
    const slotOf = (b: Record<string, unknown>) =>
      `${b.broker}\n${b.mode}\n${b.accountType}\n${b.scope}`;
    return {
      async listBindings(userLogin: string) {
        if (!key(userLogin)) return [];
        return [...(stubBindings.get(key(userLogin)) ?? [])].sort((a, b) =>
          slotOf(a) < slotOf(b) ? -1 : slotOf(a) > slotOf(b) ? 1 : 0,
        );
      },
      async upsertBinding(binding: Record<string, unknown>, userLogin: string) {
        const login = key(userLogin);
        const rows = stubBindings.get(login) ?? [];
        const idx = rows.findIndex((r) => slotOf(r) === slotOf(binding));
        if (idx >= 0) rows[idx] = { ...binding };
        else rows.push({ ...binding });
        stubBindings.set(login, rows);
      },
      async removeBinding(userLogin: string, k: Record<string, unknown>) {
        const login = key(userLogin);
        if (!login) return false;
        const rows = stubBindings.get(login) ?? [];
        const idx = rows.findIndex((r) => slotOf(r) === slotOf(k));
        if (idx < 0) return false;
        rows.splice(idx, 1);
        return true;
      },
      async getRegistryJson(userLogin: string) {
        if (!key(userLogin)) return null;
        return stubRegistries.get(key(userLogin)) ?? null;
      },
      async putRegistryJson(userLogin: string, registryJson: string) {
        stubRegistries.set(key(userLogin), registryJson);
      },
    };
  },
}));

let mountedContainer: HTMLDivElement | null = null;

beforeEach(() => {
  stubBindings.clear();
  stubRegistries.clear();
});

afterEach(() => {
  if (mountedContainer) {
    mountedContainer.remove();
    mountedContainer = null;
  }
  vi.restoreAllMocks();
});

describe("Issue #5113 (Sub-issue 4 of #5094) — Account binding API route & UX", () => {
  it("handles GET, PUT, DELETE /broker/account-binding with auth & validation", async () => {
    const env = { AGENT_DB: {} } as unknown as Env;

    const unauth = await handleAccountBindingRoutes(
      new Request("https://example.com/broker/account-binding"),
      new URL("https://example.com/broker/account-binding"),
      "/broker/account-binding",
      "",
      { env },
    );
    expect(unauth?.status).toBe(401);

    const putRes = await handleAccountBindingRoutes(
      new Request("https://example.com/broker/account-binding", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          broker: "ibkr",
          mode: "live",
          accountType: "forex",
          scope: "autopilot",
          accountId: "U555-FX",
        }),
      }),
      new URL("https://example.com/broker/account-binding"),
      "/broker/account-binding",
      "trader@example.com",
      { env },
    );
    expect(putRes?.status).toBe(200);
    expect(await putRes?.json()).toMatchObject({
      ok: true,
      binding: { broker: "ibkr", mode: "live", accountType: "forex", scope: "autopilot", accountId: "U555-FX" },
    });

    const getRes = await handleAccountBindingRoutes(
      new Request("https://example.com/broker/account-binding?accountType=forex"),
      new URL("https://example.com/broker/account-binding?accountType=forex"),
      "/broker/account-binding",
      "trader@example.com",
      { env },
    );
    expect(getRes?.status).toBe(200);
    const getBody = (await getRes?.json()) as { bindings: Array<{ accountId: string }> };
    expect(getBody.bindings).toHaveLength(1);
    expect(getBody.bindings[0].accountId).toBe("U555-FX");

    const delRes = await handleAccountBindingRoutes(
      new Request(
        "https://example.com/broker/account-binding?broker=ibkr&mode=live&accountType=forex&scope=autopilot",
        { method: "DELETE" },
      ),
      new URL("https://example.com/broker/account-binding?broker=ibkr&mode=live&accountType=forex&scope=autopilot"),
      "/broker/account-binding",
      "trader@example.com",
      { env },
    );
    expect(delRes?.status).toBe(200);
    expect(await delRes?.json()).toEqual({ ok: true, removed: true });
  });

  it("renders active bindings and submits a new binding in AccountBindingSelector", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        ok: true,
        binding: {
          broker: "alpaca",
          mode: "paper",
          accountType: "stock",
          scope: "tenant",
          accountId: "PA-888",
          updatedAt: new Date().toISOString(),
          updatedBy: "user",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    mountedContainer = document.createElement("div");
    document.body.appendChild(mountedContainer);
    const root = createRoot(mountedContainer);

    await act(async () => {
      root.render(
        <AccountBindingSelector
          broker="alpaca"
          mode="paper"
          initialBindings={[
            {
              broker: "alpaca",
              mode: "paper",
              accountType: "stock",
              scope: "tenant",
              accountId: "PA-100",
              updatedAt: "2026-11-17T00:00:00.000Z",
              updatedBy: "user",
            },
          ]}
        />,
      );
    });

    expect(mountedContainer.textContent).toContain("PA-100");
    expect(mountedContainer.textContent).toContain("Bind Account");

    await act(async () => {
      root.unmount();
    });
  });
});

describe("Issue #5099 (F2 of #5094) — active-binding store, badge, validated saves", () => {
  const bindingsFixture = [
    {
      broker: "alpaca",
      mode: "paper",
      accountType: "stock",
      scope: "tenant",
      accountId: "PA-100",
      updatedAt: "2026-11-17T00:00:00.000Z",
      updatedBy: "user",
    },
    {
      broker: "alpaca",
      mode: "paper",
      accountType: "stock",
      scope: "schedule",
      accountId: "PA-200",
      updatedAt: "2026-11-17T00:00:00.000Z",
      updatedBy: "user",
    },
  ];

  function stubBindingsFetch(bindings: unknown[]) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (String(url).includes("/api/broker/account-binding")) {
          return Response.json({ ok: true, bindings });
        }
        return Response.json({ ok: true, bindings: [] });
      }),
    );
  }

  async function flush() {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }

  function Probe({ broker, mode, accountType, scope }: { broker: string; mode: "paper" | "live"; accountType: "stock" | "options"; scope: "tenant" | "schedule" | "autopilot" }) {
    const { found, binding, resolvedFromScope, loaded } = useActiveAccountBinding({ broker, mode, accountType, scope });
    return (
      <div>
        {loaded ? "loaded" : "loading"}|{found ? "found" : "missing"}|{binding?.accountId ?? "none"}|{resolvedFromScope ?? "none"}
      </div>
    );
  }

  function mount(node: React.ReactNode) {
    mountedContainer = document.createElement("div");
    document.body.appendChild(mountedContainer);
    const root = createRoot(mountedContainer);
    return { root, container: mountedContainer };
  }

  it("resolves the exact scope, falls back to the tenant default, and reports a missing slot", async () => {
    invalidateAccountBindings();
    stubBindingsFetch(bindingsFixture);

    const { root, container } = mount(
      <Probe broker="alpaca" mode="paper" accountType="stock" scope="schedule" />,
    );
    await act(async () => {
      root.render(<Probe broker="alpaca" mode="paper" accountType="stock" scope="schedule" />);
    });
    await flush();
    expect(container.textContent).toBe("loaded|found|PA-200|schedule");

    await act(async () => {
      root.render(<Probe broker="alpaca" mode="paper" accountType="stock" scope="autopilot" />);
    });
    await flush();
    expect(container.textContent).toBe("loaded|found|PA-100|tenant");

    await act(async () => {
      root.render(<Probe broker="alpaca" mode="paper" accountType="options" scope="tenant" />);
    });
    await flush();
    expect(container.textContent).toBe("loaded|missing|none|none");

    await act(async () => {
      root.unmount();
    });
  });

  it("re-renders subscribed surfaces when a binding is adopted", async () => {
    invalidateAccountBindings();
    stubBindingsFetch(bindingsFixture);

    const { root, container } = mount(
      <Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
    );
    await act(async () => {
      root.render(<Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />);
    });
    await flush();
    expect(container.textContent).toContain("PA-100");

    await act(async () => {
      adoptAccountBinding({
        broker: "alpaca",
        mode: "paper",
        accountType: "stock",
        scope: "tenant",
        accountId: "PA-999",
        updatedAt: new Date().toISOString(),
        updatedBy: "user",
      });
    });
    await flush();
    expect(container.textContent).toContain("PA-999");

    await act(async () => {
      root.unmount();
    });
  });

  it("badge shows the masked account, the unbound state, and the override; no Change outside Settings (#6248)", async () => {
    invalidateAccountBindings();
    stubBindingsFetch(bindingsFixture);

    const { root, container } = mount(
      <ActiveBindingBadge broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
    );
    await act(async () => {
      root.render(
        <ActiveBindingBadge broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
      );
    });
    await flush();
    expect(container.textContent).toContain("Stock ••••-100");
    // #6248: no onChangeRequest → no Change button, nothing dispatches.
    const changeButton = [...container.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Change"),
    );
    expect(changeButton).toBeUndefined();

    const dispatched: string[] = [];
    const listener = () => dispatched.push("open-settings-menu");
    window.addEventListener("open-settings-menu", listener);
    await flush();
    expect(dispatched).toEqual([]);
    window.removeEventListener("open-settings-menu", listener);

    await act(async () => {
      root.render(
        <ActiveBindingBadge
          broker="alpaca"
          mode="paper"
          accountType="stock"
          scope="tenant"
          override={{ accountId: "PA-777", accountType: "options" }}
        />,
      );
    });
    await flush();
    expect(container.textContent).toContain("Options ••••-777");

    await act(async () => {
      root.unmount();
    });

    // Unbound: no bindings at all.
    invalidateAccountBindings();
    stubBindingsFetch([]);
    const second = mount(
      <ActiveBindingBadge broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
    );
    await act(async () => {
      second.root.render(
        <ActiveBindingBadge broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
      );
    });
    await flush();
    expect(second.container.textContent).toContain("No account bound");
    await act(async () => {
      second.root.unmount();
    });
  });

  it("selector save includes availableAccounts when the accounts read serves the saved broker, and omits them on mismatch", async () => {
    const putBodies: Record<string, unknown>[] = [];
    const stubFor = (accountsBroker: string) =>
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes("/api/broker/accounts")) {
          return Response.json({
            broker: accountsBroker,
            environment: "TEST",
            result: [{ accountId: "PA-100", accountType: "stock", accountName: "Alpaca Paper" }],
          });
        }
        if (String(url).includes("/api/broker/account-binding") && init?.method === "PUT") {
          putBodies.push(JSON.parse(String(init.body)));
          return Response.json({
            ok: true,
            binding: {
              broker: "alpaca",
              mode: "paper",
              accountType: "stock",
              scope: "tenant",
              accountId: "PA-100",
              updatedAt: new Date().toISOString(),
              updatedBy: "user",
            },
          });
        }
        return Response.json({ ok: true, bindings: [], registry: undefined });
      });

    async function saveOnce(accountsBroker: string) {
      putBodies.length = 0;
      vi.stubGlobal("fetch", stubFor(accountsBroker));
      const { root, container } = mount(
        <AccountBindingSelector broker="alpaca" mode="paper" />,
      );
      await act(async () => {
        root.render(<AccountBindingSelector broker="alpaca" mode="paper" />);
      });
      await flush();
      const input = container.querySelector('input[placeholder="e.g. U1234567"]') as HTMLInputElement;
      expect(input).not.toBeNull();
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")!.set!;
        setter.call(input, "PA-100");
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });
      const saveButton = [...container.querySelectorAll("button")].find((b) =>
        b.textContent?.includes("Bind Account"),
      );
      expect(saveButton).toBeDefined();
      await act(async () => {
        saveButton!.click();
      });
      await flush();
      await flush();
      expect(container.textContent).toContain("Bound alpaca");
      const body = putBodies[0];
      await act(async () => {
        root.unmount();
      });
      return body;
    }

    const matched = await saveOnce("alpaca");
    expect(matched).toMatchObject({ broker: "alpaca", accountId: "PA-100" });
    expect(matched?.availableAccounts).toEqual([
      { accountId: "PA-100", accountType: "stock", accountName: "Alpaca Paper", broker: "alpaca" },
    ]);

    const mismatched = await saveOnce("etrade");
    expect(mismatched).toMatchObject({ broker: "alpaca", accountId: "PA-100" });
    expect("availableAccounts" in (mismatched ?? {})).toBe(false);
  });

  it("switchAccountBinding adopts on success and reverts on a server refusal", async () => {
    // Success path.
    invalidateAccountBindings();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes("/api/broker/account-binding") && init?.method === "PUT") {
          return Response.json({
            ok: true,
            binding: {
              broker: "alpaca",
              mode: "paper",
              accountType: "stock",
              scope: "tenant",
              accountId: "PA-300",
              updatedAt: new Date().toISOString(),
              updatedBy: "user",
            },
          });
        }
        return Response.json({ ok: true, bindings: [] });
      }),
    );
    const okResult = await switchAccountBinding({
      broker: "alpaca",
      mode: "paper",
      accountType: "stock",
      accountId: "PA-300",
    });
    expect(okResult.ok).toBe(true);
    const { root, container } = mount(
      <Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
    );
    await act(async () => {
      root.render(<Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />);
    });
    await flush();
    expect(container.textContent).toContain("PA-300");

    // Refusal path: the previous binding survives.
    invalidateAccountBindings();
    stubBindingsFetch(bindingsFixture);
    await act(async () => {
      root.render(<Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />);
    });
    await flush();
    expect(container.textContent).toContain("PA-100");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes("/api/broker/account-binding") && init?.method === "PUT") {
          return Response.json(
            { ok: false, code: "FAILURE_ACCOUNT_UNKNOWN", error: "[FAILURE_ACCOUNT_UNKNOWN] Unknown account." },
            { status: 400 },
          );
        }
        return Response.json({ ok: true, bindings: bindingsFixture });
      }),
    );
    const refused = await switchAccountBinding(
      { broker: "alpaca", mode: "paper", accountType: "stock", accountId: "PA-999" },
      [{ accountId: "PA-100", broker: "alpaca" }],
    );
    expect(refused.ok).toBe(false);
    await flush();
    expect(container.textContent).toContain("PA-100");
    expect(container.textContent).not.toContain("PA-999");

    await act(async () => {
      root.unmount();
    });

  });

  // Issue #6153 — inline account selector on the order ticket.
  const inlineAccountsFixture = [
    { accountId: "PA-100", accountType: "stock", accountName: "Alpaca Paper" },
    { accountId: "PA-200", accountType: "stock", accountName: "Alpaca Paper 2" },
  ];

  function stubInlineFetch(opts: {
    bindings: unknown[];
    accounts?: unknown[] | null;
    accountsBroker?: string;
    putStatus?: number;
    putBody?: unknown;
  }) {
    const putBodies: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).includes("/api/broker/accounts")) {
          if (opts.accounts === null || opts.accounts === undefined) {
            return new Response("unavailable", { status: 503 });
          }
          return Response.json({
            broker: opts.accountsBroker ?? "alpaca",
            environment: "TEST",
            result: opts.accounts,
          });
        }
        if (String(url).includes("/api/broker/account-binding") && init?.method === "PUT") {
          putBodies.push(JSON.parse(String(init.body)));
          if (opts.putStatus && opts.putStatus >= 400) {
            return Response.json(
              opts.putBody ?? { ok: false, error: "Account switch failed." },
              { status: opts.putStatus },
            );
          }
          const body = putBodies[putBodies.length - 1];
          return Response.json({
            ok: true,
            binding: {
              broker: body.broker,
              mode: body.mode,
              accountType: body.accountType,
              scope: "tenant",
              accountId: body.accountId,
              updatedAt: new Date().toISOString(),
              updatedBy: "user",
            },
          });
        }
        if (String(url).includes("/api/broker/account-binding")) {
          return Response.json({ ok: true, bindings: opts.bindings });
        }
        return Response.json({ ok: true, bindings: [] });
      }),
    );
    return putBodies;
  }

  function setSelectValue(select: HTMLSelectElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLSelectElement.prototype,
      "value",
    )!.set!;
    setter.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  }

  it("6153-P01 renders the enumerated accounts masked with the bound one selected", async () => {
    invalidateAccountBindings();
    stubInlineFetch({ bindings: bindingsFixture, accounts: inlineAccountsFixture });

    const { root, container } = mount(
      <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
    );
    await act(async () => {
      root.render(
        <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
      );
    });
    await flush();
    await flush();
    const select = container.querySelector("select");
    expect(select).not.toBeNull();
    expect(select!.value).toBe("PA-100");
    expect(container.textContent).toContain("Alpaca Paper (••••-100)");
    expect(container.textContent).toContain("Alpaca Paper 2 (••••-200)");
    expect(container.textContent).not.toContain("No account bound");

    await act(async () => {
      root.unmount();
    });
  });

  it("6153-P02 selecting another account PUTs with availableAccounts and adopts it", async () => {
    invalidateAccountBindings();
    const putBodies = stubInlineFetch({ bindings: bindingsFixture, accounts: inlineAccountsFixture });

    const { root, container } = mount(
      <>
        <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
        <Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
      </>,
    );
    await act(async () => {
      root.render(
        <>
          <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
          <Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
        </>,
      );
    });
    await flush();
    await flush();
    const select = container.querySelector("select") as HTMLSelectElement;
    expect(select.value).toBe("PA-100");
    await act(async () => {
      setSelectValue(select, "PA-200");
    });
    await flush();
    await flush();
    expect(putBodies).toHaveLength(1);
    expect(putBodies[0]).toMatchObject({
      broker: "alpaca",
      mode: "paper",
      accountType: "stock",
      accountId: "PA-200",
      scope: "tenant",
    });
    expect(putBodies[0]?.availableAccounts).toEqual([
      { accountId: "PA-100", accountType: "stock", accountName: "Alpaca Paper", broker: "alpaca" },
      { accountId: "PA-200", accountType: "stock", accountName: "Alpaca Paper 2", broker: "alpaca" },
    ]);
    expect(select.value).toBe("PA-200");
    // The Probe proves the store adopted the switch (the masked option
    // labels never carry the raw id).
    expect(container.textContent).toContain("PA-200");

    await act(async () => {
      root.unmount();
    });
  });

  it("6153-P03 unbound shows the placeholder and selecting an account binds it", async () => {
    invalidateAccountBindings();
    const putBodies = stubInlineFetch({ bindings: [], accounts: inlineAccountsFixture });

    const { root, container } = mount(
      <>
        <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
        <Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
      </>,
    );
    await act(async () => {
      root.render(
        <>
          <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
          <Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
        </>,
      );
    });
    await flush();
    await flush();
    const select = container.querySelector("select") as HTMLSelectElement;
    expect(select.value).toBe("");
    expect(container.textContent).toContain("No account bound — select an account");
    await act(async () => {
      setSelectValue(select, "PA-100");
    });
    await flush();
    await flush();
    expect(putBodies).toHaveLength(1);
    expect(putBodies[0]).toMatchObject({ accountId: "PA-100" });
    expect(select.value).toBe("PA-100");
    expect(container.textContent).toContain("PA-100");

    await act(async () => {
      root.unmount();
    });
  });

  it("6153-P04 renders nothing when the accounts read is unavailable or empty", async () => {
    invalidateAccountBindings();
    stubInlineFetch({ bindings: bindingsFixture, accounts: null });

    const { root, container } = mount(
      <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
    );
    await act(async () => {
      root.render(
        <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
      );
    });
    await flush();
    await flush();
    expect(container.querySelector("select")).toBeNull();
    expect(container.textContent).toBe("");

    await act(async () => {
      root.unmount();
    });

    // Empty enumeration: the same absence.
    invalidateAccountBindings();
    stubInlineFetch({ bindings: bindingsFixture, accounts: [] });
    const second = mount(
      <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
    );
    await act(async () => {
      second.root.render(
        <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />,
      );
    });
    await flush();
    await flush();
    expect(second.container.querySelector("select")).toBeNull();

    await act(async () => {
      second.root.unmount();
    });
  });

  it("6153-P05 a server refusal shows the error and keeps the previous binding", async () => {
    invalidateAccountBindings();
    stubInlineFetch({
      bindings: bindingsFixture,
      accounts: inlineAccountsFixture,
      putStatus: 400,
      putBody: {
        ok: false,
        code: "FAILURE_ACCOUNT_UNKNOWN",
        error: "[FAILURE_ACCOUNT_UNKNOWN] Unknown account.",
      },
    });

    const { root, container } = mount(
      <>
        <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
        <Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
      </>,
    );
    await act(async () => {
      root.render(
        <>
          <InlineAccountBindingSelector broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
          <Probe broker="alpaca" mode="paper" accountType="stock" scope="tenant" />
        </>,
      );
    });
    await flush();
    await flush();
    const select = container.querySelector("select") as HTMLSelectElement;
    expect(select.value).toBe("PA-100");
    await act(async () => {
      setSelectValue(select, "PA-200");
    });
    await flush();
    await flush();
    expect(container.textContent).toContain("FAILURE_ACCOUNT_UNKNOWN");
    // The store reverted: the Select and the Probe agree on the old account.
    expect(select.value).toBe("PA-100");
    expect(container.textContent).toContain("PA-100");

    await act(async () => {
      root.unmount();
    });
  });
});
