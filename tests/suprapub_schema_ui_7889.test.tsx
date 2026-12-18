/** @vitest-environment jsdom */
/**
 * #7889 (#7579 slice D) — schema-driven SupraPub UI.
 *
 * Pins, in order:
 * 1. Catalogue drift: every SUPRAPUB_DOOR_OPERATIONS registry
 *    operation is in the catalogue with method/path/scope/
 *    inputLocation and an input JSON Schema equal to the one
 *    derivation `z.toJSONSchema(registry Zod)` (minus $schema).
 * 2. Renderer: enum/string/boolean/number/required/JSON
 *    fallback kinds, coercion (optional omitted, number parsed,
 *    integer enforced, JSON parsed, required enforced).
 * 3. Panel drift: fed the REAL catalogue, the panel renders a
 *    generated form (Run button + schema fields) for every
 *    operation, with no hand form and no badges; submitting a
 *    generated form invokes that operation with coerced values.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { z } from "zod";
import {
  SUPRAPUB_DOOR_OPERATIONS,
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

import { SupraPubPanel } from "../src/client/SupraPubPanel";
import {
  SchemaFormError,
  coerceSchemaFormValues,
  schemaFieldKind,
  schemaFields,
} from "../src/client/SchemaOperationForm";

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

  it("send operation schema carries the enum + required fields the form renders", () => {
    const send = catalogue.operations.find((op) => op.name === "pub_send");
    expect(send).toBeDefined();
    const fields = schemaFields(send!.inputSchema as Record<string, unknown>);
    const byName = Object.fromEntries(fields.map((f) => [f.name, f]));
    expect(schemaFieldKind(byName.channel.schema)).toBe("enum");
    expect(byName.channel.schema.enum).toEqual([
      "slack",
      "email",
      "webhook",
      "social",
    ]);
    expect(byName.channel.required).toBe(true);
    expect(byName.text.required).toBe(true);
    expect(byName.deliveryKey.required).toBe(true);
    expect(byName.destination.required).toBe(false);
    expect(byName.subject.required).toBe(false);
  });
});

describe("schema form renderer (#7889)", () => {
  const schema = {
    type: "object",
    properties: {
      channel: { type: "string", enum: ["slack", "email"] },
      text: { type: "string" },
      count: { type: "integer" },
      ratio: { type: "number" },
      flag: { type: "boolean" },
      draft: {
        type: "object",
        properties: { symbol: { type: "string" } },
        required: ["symbol"],
      },
      headers: { type: "object", additionalProperties: { type: "string" } },
      maybe: { type: ["number", "string"] },
      note: { type: "string" },
    },
    required: ["channel", "text", "count", "flag", "draft"],
  };

  it("classifies enum/string/boolean/number/json kinds", () => {
    const kinds = Object.fromEntries(
      schemaFields(schema).map((f) => [f.name, schemaFieldKind(f.schema)]),
    );
    expect(kinds).toEqual({
      channel: "enum",
      text: "string",
      count: "number",
      ratio: "number",
      flag: "boolean",
      draft: "json",
      headers: "json",
      maybe: "json",
      note: "string",
    });
  });

  it("coerces values and omits empty optionals", () => {
    expect(
      coerceSchemaFormValues(schema, {
        channel: "slack",
        text: "hello",
        count: "3",
        ratio: "1.5",
        flag: true,
        draft: '{"symbol":"ACME"}',
        headers: "",
        maybe: "",
        note: "  ",
      }),
    ).toEqual({
      channel: "slack",
      text: "hello",
      count: 3,
      ratio: 1.5,
      flag: true,
      draft: { symbol: "ACME" },
    });
  });

  it("enforces required, integer, number, and JSON validity by field", () => {
    let caught: unknown;
    try {
      coerceSchemaFormValues(schema, {
        channel: "",
        text: "x",
        count: "1.5",
        ratio: "abc",
        flag: false,
        draft: "{nope",
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SchemaFormError);
    expect((caught as SchemaFormError).fieldErrors).toEqual({
      channel: "required",
      count: "must be an integer",
      ratio: "must be a number",
      draft: "must be valid JSON",
    });
  });
});

describe("panel generated forms drift (#7889)", () => {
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
      root.render(<SupraPubPanel />);
    });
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

  it("renders a generated form for every catalogue operation, no hand form/badges", async () => {
    await render();
    for (const op of catalogue.operations) {
      expect(container.textContent, op.name).toContain(op.name);
      expect(container.textContent, op.name).toContain(`Run ${op.name}`);
      for (const field of schemaFields(
        op.inputSchema as Record<string, unknown>,
      )) {
        const control = container.querySelector(
          `#suprapub-op-${op.name}-${field.name}`,
        );
        expect(control, `${op.name}.${field.name}`).not.toBeNull();
        if (field.required) {
          expect(
            container.textContent,
            `${op.name}.${field.name} required marker`,
          ).toContain(`${field.name} *`);
        }
      }
    }
    // Hand form + badge sections are deleted.
    expect(container.querySelector("#suprapub-test-channel")).toBeNull();
    expect(container.querySelector("#suprapub-test-destination")).toBeNull();
    expect(container.textContent).not.toContain("Send a test");
    expect(container.textContent).not.toContain("Cloudflare email binding");
    const panelSource = readFileSync(
      join(process.cwd(), "src/client/SupraPubPanel.tsx"),
      "utf8",
    );
    expect(panelSource).not.toContain("Badge");
    expect(panelSource).not.toContain("sendSupraPubTest");
  });

  it("submitting the generated pub_send form invokes it with coerced values", async () => {
    await render();
    const channel = container.querySelector(
      "#suprapub-op-pub_send-channel",
    ) as HTMLSelectElement;
    const destination = container.querySelector(
      "#suprapub-op-pub_send-destination",
    ) as HTMLInputElement;
    const text = container.querySelector(
      "#suprapub-op-pub_send-text",
    ) as HTMLTextAreaElement;
    const deliveryKey = container.querySelector(
      "#suprapub-op-pub_send-deliveryKey",
    ) as HTMLInputElement;
    await act(async () => {
      setValue(channel, "slack");
      setValue(destination, "#ops");
      setValue(text, "hello from the generated form");
      setValue(deliveryKey, "ux-test:7889");
    });
    const button = Array.from(container.querySelectorAll("button")).find(
      (b) => b.textContent?.includes("Run pub_send"),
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
      text: "hello from the generated form",
      deliveryKey: "ux-test:7889",
    });
    expect(container.textContent).toContain("Server result");
    expect(container.textContent).toContain("delivered");
  });

  it("required fields block submit with a field error, no invocation", async () => {
    await render();
    const form = container
      .querySelector("#suprapub-op-pub_social_approval_decide-date")
      ?.closest("form") as HTMLFormElement;
    expect(form).not.toBeNull();
    await act(async () => {
      form.dispatchEvent(
        new Event("submit", { bubbles: true, cancelable: true }),
      );
    });
    expect(invokeMock).not.toHaveBeenCalled();
    expect(container.textContent).toContain("required");
  });
});
