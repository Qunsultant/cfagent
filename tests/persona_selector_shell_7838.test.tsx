/** @vitest-environment jsdom */
/** Persona selector composition (#7838): renders 4 personas,
 * default consumer, persists selection. */
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { PersonaSelector } from "../src/client/components/PersonaSelector";
import { PERSONA_STORAGE_KEY } from "../src/client/persona";

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  localStorage.clear();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

describe("persona selector shell (#7838)", () => {
  it("renders all personas, default consumer, persists change", async () => {
    await act(async () => root.render(<PersonaSelector />));
    const select = container.querySelector("select")!;
    expect([...select.options].map((o) => o.value)).toEqual([
      "consumer", "tenant", "platform", "admin",
    ]);
    expect(select.value).toBe("consumer");
    await act(async () => {
      select.value = "admin";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(localStorage.getItem(PERSONA_STORAGE_KEY)).toBe("admin");
  });
});
