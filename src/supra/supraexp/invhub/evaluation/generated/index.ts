/**
 * InvHub evaluation generated sections (#7838): descriptor only — form,
 * table and run wiring derive from the backing operation schema +
 * SupraReg pickers in invhub/surface.ts. Operation not published yet
 * (operation: null): derivation yields no invented fields; publishing
 * the operation and naming it here lights the surface up.
 */
import type { GeneratedSectionDescriptor } from "../../surface";

export const EVALUATION_GENERATED_SECTIONS: ReadonlyArray<GeneratedSectionDescriptor> = [
  {
    id: "invhub.evaluation.surface",
    area: "evaluation",
    title: "Evaluation",
    kind: "generated",
    operation: null,
    form: {
      submitLabel: "Run Evaluation",
      pickers: [{ property: "providerId", kind: "provider" }],
    },
    table: {
      rowProperty: "rows",
      ariaLabel: "Evaluation results",
      emptyText: "No Evaluation results yet.",
    },
  },
];
