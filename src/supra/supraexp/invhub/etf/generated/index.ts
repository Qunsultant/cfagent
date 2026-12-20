/**
 * InvHub etf generated sections (#7838): descriptor only — form,
 * table and run wiring derive from the backing operation schema +
 * SupraReg pickers in invhub/surface.ts. Operation not published yet
 * (operation: null): derivation yields no invented fields; publishing
 * the operation and naming it here lights the surface up.
 */
import type { GeneratedSectionDescriptor } from "../../surface";

export const ETF_GENERATED_SECTIONS: ReadonlyArray<GeneratedSectionDescriptor> = [
  {
    id: "invhub.etf.surface",
    area: "etf",
    title: "ETF",
    kind: "generated",
    operation: null,
    form: {
      submitLabel: "Run ETF",
      pickers: [{ property: "providerId", kind: "provider" }],
    },
    table: {
      rowProperty: "rows",
      ariaLabel: "ETF results",
      emptyText: "No ETF results yet.",
    },
  },
];
