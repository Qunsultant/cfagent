/**
 * InvHub market-screen generated sections (#7838): descriptor only — form,
 * table and run wiring derive from the backing operation schema +
 * SupraReg pickers in invhub/surface.ts. Operation not published yet
 * (operation: null): derivation yields no invented fields; publishing
 * the operation and naming it here lights the surface up.
 */
import type { GeneratedSectionDescriptor } from "../../surface";

export const MARKET_SCREEN_GENERATED_SECTIONS: ReadonlyArray<GeneratedSectionDescriptor> = [
  {
    id: "invhub.market-screen.surface",
    area: "market-screen",
    title: "Market Screen",
    kind: "generated",
    operation: null,
    form: {
      submitLabel: "Run Market Screen",
      pickers: [{ property: "providerId", kind: "provider" }],
    },
    table: {
      rowProperty: "rows",
      ariaLabel: "Market Screen results",
      emptyText: "No Market Screen results yet.",
    },
  },
];
