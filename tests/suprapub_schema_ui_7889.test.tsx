/** @vitest-environment jsdom */
/**
 * #7889 (#7579 slice D) — schema-driven SupraPub UI, CPO
 * coordination 2026-12-18: register operation/surface in
 * SupraReg, the SupraExp generated section renders it, no
 * second generator.
 *
 * Pins, in order:
 * 1. Catalogue drift: every SUPRAPUB_DOOR_OPERATIONS registry
 *    operation is in the catalogue with method/path/scope/
 *    inputLocation and an input JSON Schema equal to the one
 *    derivation `z.toJSONSchema(registry Zod)` (minus $schema).
 * 2. SupraReg registration: SUPRAPUB_OPERATION_REGISTRATIONS
 *    equals the registry mechanically, on the generated
 *    surface; the parallel SchemaOperationForm/SupraPubPanel
 *    files are deleted and the surface consumes @supra/exp.
 * 3. Surface drift: fed the REAL catalogue, the surface renders
 *    a SupraExp generated section (Run button + schema fields)
 *    for every operation; submitting invokes that operation
 *    with the form values; required fields block submit.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { z } from "zod";
import {
  SUPRAPUB_DOOR_OPERATIONS,
  SUPRAPUB_GENERATED_SURFACE,
  SUPRAPUB_OPERATION_REGISTRATIONS,
  supraPubDoorCatalogue,
  supraPubOperationInputJsonSchema,
} from "@supra/pub/doors";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const catalogue = supraPubDoorCatalogue();
const invokeMock = vi.fn(async () => ({ ok: true, status: "delivered" }));

vi.mock("../src/client/suprapubApi", () => ({
  fetchSupraPubDoorCatalogue: async () => catalogue,
  invokeSupraPubOperation: (...args: unknown[]) =>
    invokeMock(...(args as [never, never])),
  isSupraPubUnauthenticated: () => false,
}));

import { SupraPubGeneratedSurface } from "../src/client/SupraPubGeneratedSurface";

describe("catalogue operations drift (#7889)", () => {
  it("every registry operation is in the catalogue with derived JSON Schema", () => {
    expect(catalogue.operations.map((op) => op.name)).toEqual(
      SUPRAPUB_DOOR_OPERATIONS.map((op) => op.name),
    );
    for (const op of SUPRAPUB_DOOR_OPERATIONS) {
      const entry = catalogue.operations.find((o) => o.name === op.name);
      expect(entry, op.name).toBeDefined();
      expect(entry?.method, op.name).toBe(op.method);
      expect(entry?.path, op.name).toBe(op.path);
      expect(entry?.scope, op.name).toBe(op.scope);
      expect(entry?.description, op.name).toBe(op.description);
      expect(entry?.inputLocation, op.name).toBe(
        op.method === "post"
          ? "body"
          : op.inputLocation === "query"
            ? "query"
            : "none",
      );
      const { $schema: _dialect, ...expected } = z.toJSONSchema(
        op.inputSchema,
      ) as Record<string, unknown>;
      expect(entry?.inputSchema, op.name).toEqual(expected);
      expect(entry?.inputSchema, op.name).toEqual(
        supraPubOperationInputJsonSchema(op),
      );
      expect(entry?.inputSchema, op.name).not.toHaveProperty("$schema");
    }
  });

  it("send operation schema carries the enum + required fields the section renders", () => {
    const send = catalogue.operations.find((op) => op.name === "pub_send");
    expect(send).toBeDefined();
    const schema = send!.inputSchema as {
      properties: Record<string, { enum?: string[] }>;
      required?: string[];
    };
    expect(schema.properties.channel.enum).toEqual([
      "slack",
      "email",
      "webhook",
      "social",
    ]);
    expect(schema.required).toContain("channel");
    expect(schema.required).toContain("text");
    expect(schema.required).toContain("deliveryKey");
    expect(schema.required).not.toContain("destination");
    expect(schema.required).not.toContain("subject");
  });
});

describe("SupraReg registration + one generator (#7889)", () => {
  it("registrations equal the registry mechanically, on the generated surface", () => {
    expect(SUPRAPUB_GENERATED_SURFACE).toEqual({
      id: "platform-admin:suprapub",
      kind: "generated",
      renderer: "@supra/exp GeneratedFormSection",
    });
    expect(SUPRAPUB_OPERATION_REGISTRATIONS).toEqual(
      SUPRAPUB_DOOR_OPERATIONS.map((op) => ({
        name: op.name,
        capability: "suprapub",
        alias: "@supra/pub",
        method: op.method,
        path: op.path,
        mcpTool: op.name,
        scope: op.scope,
        surface: "platform-admin:suprapub",
      })),
    );
    const via = readFileSync(
      join(process.cwd(), "src/supra/supravia/doorCatalogue.ts"),
      "utf8",
    );
    expect(via).toContain("SUPRAPUB_REGISTRY_ENTRY");
    expect(via).toContain('"generated-section"');
    expect(via).toContain('generatedSurface: "platform-admin:suprapub"');
  });

  it("parallel generator deleted; surface consumes the SupraExp section", () => {
    expect(existsSync(join(process.cwd(), "src/client/SchemaOperationForm.tsx"))).toBe(false);
    expect(existsSync(join(process.cwd(), "src/client/SupraPubPanel.tsx"))).toBe(false);
    const surface = readFileSync(
      join(process.cwd(), "src/client/SupraPubGeneratedSurface.tsx"),
      "utf8",
    );
    expect(surface).toContain('from "@supra/exp"');
    expect(surface).toContain("GeneratedFormSection");
    expect(surface).not.toContain('from "@rjsf');
    expect(surface).not.toContain('from "@fluentui');
    expect(surface).not.toContain("sendSupraPubTest");
  });
});

describe("generated surface drift (#7889)", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    invokeMock.mockClear();
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
  });

  async function render() {
    await act(async () => {
      root.render(<SupraPubGeneratedSurface />);
    });
  }

  function sectionFor(name: string): Element {
    const section = container.querySelector(`[data-section-id="suprapub.${name}"]`);
    expect(section, name).not.toBeNull();
    return section!;
  }

  function setValue(
    el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
    value: string,
  ) {
    const proto =
      el instanceof HTMLTextAreaElement
        ? window.HTMLTextAreaElement.prototype
        : el instanceof HTMLSelectElement
          ? window.HTMLSelectElement.prototype
          : window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
    el.dispatchEvent(
      new Event(el instanceof HTMLSelectElement ? "change" : "input", {
        bubbles: true,
      }),
    );
  }

  it("renders a generated section for every catalogue operation, no hand form/badges", async () => {
    await render();
    for (const op of catalogue.operations) {
      const section = sectionFor(op.name);
      expect(container.textContent, op.name).toContain(op.name);
      expect(section.textContent, op.name).toContain(`Run ${op.name}`);
      const properties = (
        op.inputSchema as { properties?: Record<string, unknown> }
      ).properties ?? {};
      for (const field of Object.keys(properties)) {
        const control =
          section.querySelector(`#root_${field}`) ??
          section.querySelector(`[id^="root_${field}_"]`);
        // Record/array fields render an Add control + label
        // rather than a root_<field> input.
        expect(
          control ?? (section.textContent?.includes(field) ? section : null),
          `${op.name}.${field}`,
        ).not.toBeNull();
      }
    }
    expect(container.querySelector("#suprapub-test-channel")).toBeNull();
    expect(container.textContent).not.toContain("Send a test");
    expect(container.textContent).not.toContain("Cloudflare email binding");
  });

  it("submitting the generated pub_send section invokes it with form values", async () => {
    await render();
    const section = sectionFor("pub_send");
    const channel = section.querySelector("#root_channel") as HTMLSelectElement;
    const destination = section.querySelector("#root_destination") as HTMLInputElement;
    const text = section.querySelector("#root_text") as HTMLTextAreaElement;
    const deliveryKey = section.querySelector("#root_deliveryKey") as HTMLInputElement;
    const slackOption = Array.from(channel.options).find(
      (option) => option.textContent?.trim() === "slack",
    );
    expect(slackOption).toBeDefined();
    await act(async () => {
      setValue(channel, slackOption!.value);
      setValue(destination, "#ops");
      setValue(text, "hello from the generated section");
      setValue(deliveryKey, "ux-test:7889");
    });
    const button = Array.from(section.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Run pub_send"),
    ) as HTMLButtonElement;
    await act(async () => {
      button.click();
    });
    expect(invokeMock).toHaveBeenCalledTimes(1);
    const [operation, values] = invokeMock.mock.calls[0] as unknown as [
      { name: string },
      Record<string, unknown>,
    ];
    expect(operation.name).toBe("pub_send");
    expect(values).toEqual({
      channel: "slack",
      destination: "#ops",
      text: "hello from the generated section",
      deliveryKey: "ux-test:7889",
    });
    expect(container.textContent).toContain("Server result");
    expect(container.textContent).toContain("delivered");
  });

  it("required fields block submit with a field error, no invocation", async () => {
    await render();
    const section = sectionFor("pub_social_approval_decide");
    const form = section.querySelector("form") as HTMLFormElement;
    expect(form).not.toBeNull();
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(invokeMock).not.toHaveBeenCalled();
    expect(section.textContent?.toLowerCase()).toContain("required");
  });
});
