/**
 * InvHub commodities generated sections (#7838): descriptor only — form,
 * table and run wiring derive from the backing operation schema +
 * SupraReg pickers in invhub/surface.ts. Operation not published yet
 * (operation: null): derivation yields no invented fields; publishing
 * the operation and naming it here lights the surface up.
 */
import type { GeneratedSectionDescriptor } from "../../surface";

export const COMMODITIES_GENERATED_SECTIONS: ReadonlyArray<GeneratedSectionDescriptor> = [
  {
    id: "invhub.commodities.surface",
    area: "commodities",
    title: "Commodities",
    kind: "generated",
    operation: null,
    form: {
      submitLabel: "Run Commodities",
      pickers: [{ property: "providerId", kind: "provider" }],
    },
    table: {
      rowProperty: "rows",
      ariaLabel: "Commodities results",
      emptyText: "No Commodities results yet.",
    },
  },
];
