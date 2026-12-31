// superseded-by: tests/supra/supraexp/component/url-synced-tabs.generated.contract.small.i2.test.tsx (preserved assertions generated from this archive copy by scripts/generate/generate-preserved-contract-tests.mjs, #9096)
// Evidence record (#9096 successor): approver CEO defects review
// 2026-12-30; observation: flat manual suite retired into the
// generated mirrored suite with titles and assertions preserved,
// generated mechanically from this archive copy by
// scripts/generate/generate-preserved-contract-tests.mjs and
// drift-checked in gen:check. The shared hook it covers moved to
// its SupraExp shell home in the same PR; this archive copy's
// import resolves to that home. Successor proof: generated suite
// passes with the same describe/it titles; manual census falls
// by one in this diff. No caller imports this archive copy.
/** @vitest-environment jsdom */
/**
 * Shared URL-synced-tabs hook (#1804 S2, issue #2027): one behavior for
 * every tabbed surface — URL read (param, then legacy aliases, then hash),
 * pushState write, back/forward sync, visited-set retention.
 */
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { useUrlSyncedTabs } from "../../src/supra/supraexp/shell/useUrlSyncedTabs";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

type Tab = "stocks" | "options" | "summary";
const isValid = (v: unknown): v is Tab =>
  typeof v === "string" && ["stocks", "options", "summary"].includes(v);

let seen: {
  active: Tab;
  visited: Tab[];
  change: (t: string) => void;
  unknownView: string | null;
} | null = null;

function Probe(props: { param?: string; aliases?: string[]; initialTab?: Tab | null }) {
  const tabs = useUrlSyncedTabs<Tab>({
    param: props.param ?? "view",
    aliases: props.aliases,
    isValid,
    defaultTab: "stocks",
    initialTab: props.initialTab ?? null,
  });
  seen = {
    active: tabs.activeTab,
    visited: [...tabs.visitedTabs],
    change: tabs.handleTabChange,
    unknownView: tabs.unknownView,
  };
  return null;
}

describe("useUrlSyncedTabs", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  const render = (props: React.ComponentProps<typeof Probe>) => {
    act(() => {
      root?.render(React.createElement(Probe, props));
    });
  };

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    window.history.replaceState(null, "", "/screeners");
    seen = null;
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
    }
    if (container && container.parentNode) container.parentNode.removeChild(container);
    root = null;
    container = null;
  });

  it("starts from the ?view= param when valid", () => {
    window.history.replaceState(null, "", "/screeners?view=options");
    render({});
    expect(seen?.active).toBe("options");
    expect(seen?.visited).toEqual(["options"]);
  });

  it("falls back to a legacy alias param", () => {
    window.history.replaceState(null, "", "/screeners?screenerTab=summary");
    render({ aliases: ["screenerTab"] });
    expect(seen?.active).toBe("summary");
  });

  it("lets a valid initialTab prop win at mount and adopts prop changes", () => {
    window.history.replaceState(null, "", "/screeners?view=summary");
    render({ initialTab: "options" });
    expect(seen?.active).toBe("options");
    act(() => {
      seen?.change("summary");
    });
    expect(seen?.active).toBe("summary");
    render({ initialTab: "stocks" });
    expect(seen?.active).toBe("stocks");
  });

  it("falls back to a bare hash tab", () => {
    window.history.replaceState(null, "", "/screeners#options");
    render({});
    expect(seen?.active).toBe("options");
  });

  it("ignores an alias param it was not given and uses the default", () => {
    window.history.replaceState(null, "", "/screeners?screenerTab=summary");
    render({});
    expect(seen?.active).toBe("stocks");
  });

  it("writes pushState on change and grows the visited set", () => {
    render({});
    expect(seen?.active).toBe("stocks");
    act(() => {
      seen?.change("options");
    });
    expect(seen?.active).toBe("options");
    expect(seen?.visited).toEqual(["stocks", "options"]);
    expect(window.location.search).toBe("?view=options");
  });

  it("ignores invalid tab changes", () => {
    render({});
    act(() => {
      seen?.change("bogus");
    });
    expect(seen?.active).toBe("stocks");
    expect(window.location.search).toBe("");
  });

  it("syncs on back/forward (popstate)", () => {
    render({});
    act(() => {
      seen?.change("options");
    });
    expect(seen?.active).toBe("options");
    window.history.replaceState(null, "", "/screeners?view=summary");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(seen?.active).toBe("summary");
    expect(seen?.visited).toEqual(["stocks", "options", "summary"]);
  });

  it("syncs on left-nav navigation (pushState + routechange, issue 2896)", () => {
    render({});
    expect(seen?.active).toBe("stocks");
    act(() => {
      window.history.pushState(null, "", "/screeners?view=options");
      window.dispatchEvent(new Event("routechange"));
    });
    expect(seen?.active).toBe("options");
    expect(seen?.visited).toEqual(["stocks", "options"]);
  });

  it("back/forward to a URL with no tab param adopts the default (#3978)", () => {
    render({});
    act(() => {
      seen?.change("options");
    });
    expect(seen?.active).toBe("options");
    window.history.replaceState(null, "", "/screeners");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(seen?.active).toBe("stocks");
    expect(seen?.visited).toEqual(["stocks", "options"]);
  });

  it("reports an unknown canonical ?view= value and resolves to the default (#7320)", () => {
    window.history.replaceState(null, "", "/screeners?view=bogus");
    render({});
    expect(seen?.active).toBe("stocks");
    expect(seen?.unknownView).toBe("bogus");
  });

  it("reports an unknown canonical ?view= value on route sync (#7320)", () => {
    render({});
    expect(seen?.unknownView).toBeNull();
    window.history.replaceState(null, "", "/screeners?view=bogus");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(seen?.active).toBe("stocks");
    expect(seen?.unknownView).toBe("bogus");
    window.history.replaceState(null, "", "/screeners");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(seen?.unknownView).toBeNull();
  });

  it("does NOT report an invalid alias value as an unknown view (#7320)", () => {
    // The `tab` alias collides with the route param: on a canonical
    // URL `/?tab=<route-id>` it reads the route id, which is never a
    // valid view — reporting it would show the unknown state on the
    // route's own landing URL. A stale alias value is "no tab given".
    window.history.replaceState(null, "", "/screeners?tab=not-a-tab");
    render({ aliases: ["screenerTab", "tab"] });
    expect(seen?.active).toBe("stocks");
    expect(seen?.unknownView).toBeNull();
    window.history.replaceState(null, "", "/screeners?screenerTab=bogus");
    render({ aliases: ["screenerTab", "tab"] });
    expect(seen?.active).toBe("stocks");
    expect(seen?.unknownView).toBeNull();
  });

  it("still adopts a valid alias value with no unknown view (#7320)", () => {
    window.history.replaceState(null, "", "/screeners?screenerTab=summary");
    render({ aliases: ["screenerTab", "tab"] });
    expect(seen?.active).toBe("summary");
    expect(seen?.unknownView).toBeNull();
  });
});
