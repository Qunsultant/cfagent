/**
 * InvHub goal-screen generated sections (#7838): descriptor only — form,
 * table and run wiring derive from the backing operation schema +
 * SupraReg pickers in invhub/surface.ts. Operation not published yet
 * (operation: null): derivation yields no invented fields; publishing
 * the operation and naming it here lights the surface up.
 */
import type { GeneratedSectionDescriptor } from "../../surface";

export const GOAL_SCREEN_GENERATED_SECTIONS: ReadonlyArray<GeneratedSectionDescriptor> = [
  {
    id: "invhub.goal-screen.surface",
    area: "goal-screen",
    title: "Goal Screen",
    kind: "generated",
    operation: null,
    form: {
      submitLabel: "Run Goal Screen",
      pickers: [{ property: "providerId", kind: "provider" }],
    },
    table: {
      rowProperty: "rows",
      ariaLabel: "Goal Screen results",
      emptyText: "No Goal Screen results yet.",
    },
  },
];
