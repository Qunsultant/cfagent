/** @vitest-environment jsdom */
/**
 * Persona composition rendered shell (#7838, ExpHub): the consumer
 * composition, expanded through expandPresetKey and handed to
 * LeftNavBar as visibleTabs, renders the consumer menu and none of
 * the operator surfaces; the admin composition renders them.
 * Pattern follows tests/left_nav_bar.test.tsx.
 */
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { LeftNavBar } from "../../../../src/client/components/LeftNavBar";
import { DEFAULT_LEFT_NAV_CONFIG } from "../../../../src/client/navConfig";
import { expandPresetKey } from "../../../../src/client/navPresets";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  window.history.pushState(null, "", "/?tab=autopilot");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function renderWithPreset(presetKey: string) {
  await act(async () => {
    root.render(
      <LeftNavBar
        config={DEFAULT_LEFT_NAV_CONFIG}
        activeTab="autopilot"
        onSelectTab={vi.fn()}
        collapsed={false}
        visibleTabs={expandPresetKey(presetKey)}
      />,
    );
  });
  return container.textContent ?? "";
}

describe("persona composition shell (#7838)", () => {
  it("consumer composition renders Equity Hub / Chat / Portfolio, no operator surfaces", async () => {
    const text = await renderWithPreset("consumer");
    // Consumer items present (registry labels: chat renders as
    // "Copilot Ideas", portfolio as "Portfolio & Holdings").
    expect(text).toContain("Equity Hub");
    expect(text).toContain("Copilot Ideas");
    expect(text).toContain("Portfolio");
    // Operator surfaces absent from the rendered shell.
    expect(text).not.toContain("Schedules");
    expect(text).not.toContain("Workflows");
    expect(text).not.toContain("Agents");
    expect(text).not.toContain("Platform Admin");
  });

  it("admin composition renders the operator surfaces too", async () => {
    const text = await renderWithPreset("admin");
    expect(text).toContain("Equity Hub");
    expect(text).toContain("Portfolio");
    expect(text).toContain("Schedules");
    expect(text).toContain("Workflows");
    expect(text).toContain("Agents");
    expect(text).toContain("Platform Admin");
  });
});
