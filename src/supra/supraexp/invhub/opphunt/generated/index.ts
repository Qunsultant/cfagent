/**
 * InvHub opphunt generated sections (#7838): descriptor only — form,
 * table and run wiring derive from the backing operation schema +
 * SupraReg pickers in invhub/surface.ts. Operation not published yet
 * (operation: null): derivation yields no invented fields; publishing
 * the operation and naming it here lights the surface up.
 */
import type { GeneratedSectionDescriptor } from "../../surface";

export const OPPHUNT_GENERATED_SECTIONS: ReadonlyArray<GeneratedSectionDescriptor> = [
  {
    id: "invhub.opphunt.surface",
    area: "opphunt",
    title: "Opportunity Hunt",
    kind: "generated",
    operation: { path: "/api/opportunity-hunt/run", method: "post" },
    form: {
      submitLabel: "Run Opportunity Hunt",
      pickProperties: [],
    },
    table: {
      rowProperty: "setups",
      ariaLabel: "Opportunity Hunt results",
      emptyText: "No Opportunity Hunt results yet.",
    },
  },
];
