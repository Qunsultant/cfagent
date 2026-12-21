/**
 * InvHub trading generated sections (#7838): descriptor only — form,
 * table and run wiring derive from the backing operation schema +
 * SupraReg pickers in invhub/surface.ts. Operation not published yet
 * (operation: null): derivation yields no invented fields; publishing
 * the operation and naming it here lights the surface up.
 */
import type { GeneratedSectionDescriptor } from "../../surface";

export const TRADING_GENERATED_SECTIONS: ReadonlyArray<GeneratedSectionDescriptor> = [
  {
    id: "invhub.trading.surface",
    area: "trading",
    title: "Trading",
    kind: "generated",
    operation: null,
    form: {
      submitLabel: "Run Trading",
      pickers: [{ property: "providerId", kind: "provider" }],
    },
    table: {
      rowProperty: "rows",
      ariaLabel: "Trading results",
      emptyText: "No Trading results yet.",
    },
  },
];
