// @deprecated superseded-by: tests/supra/supraexp/component/equityhub-consumption.generated.contract.small.i2.test.tsx (#9075)
/** @vitest-environment jsdom */
/** Persona selector composition (#7838): renders 4 personas,
 * default admin, session-only selection, nothing stored. */
(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRoot, type Root } from "react-dom/client";
import { PersonaSelector } from "../src/client/components/PersonaSelector";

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
  it("renders all personas, default admin, stores nothing", async () => {
    await act(async () => root.render(<PersonaSelector />));
    const select = container.querySelector("select")!;
    expect([...select.options].map((o) => o.value)).toEqual([
      "consumer",
      "tenant",
      "platform",
      "admin",
    ]);
    expect(select.value).toBe("admin");
    await act(async () => {
      select.value = "consumer";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(select.value).toBe("consumer");
    expect(localStorage.length).toBe(0);
  });
});
