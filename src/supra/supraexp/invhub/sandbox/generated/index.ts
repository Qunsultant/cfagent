/**
 * InvHub sandbox generated sections (#7838): descriptor only — form,
 * table and run wiring derive from the backing operation schema +
 * SupraReg pickers in invhub/surface.ts. Operation not published yet
 * (operation: null): derivation yields no invented fields; publishing
 * the operation and naming it here lights the surface up.
 */
import type { GeneratedSectionDescriptor } from "../../surface";

export const SANDBOX_GENERATED_SECTIONS: ReadonlyArray<GeneratedSectionDescriptor> = [
  {
    id: "invhub.sandbox.surface",
    area: "sandbox",
    title: "Sandbox",
    kind: "generated",
    operation: null,
    form: {
      submitLabel: "Run Sandbox",
      pickers: [{ property: "providerId", kind: "provider" }],
    },
    table: {
      rowProperty: "rows",
      ariaLabel: "Sandbox results",
      emptyText: "No Sandbox results yet.",
    },
  },
];
