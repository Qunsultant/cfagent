// superseded-by: src/supra/suprareg/catalogue/researchServices.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7954 — researchService picker DERIVED from SupraRes seed definitions. */
import { RESEARCH_SERVICE_DEFINITIONS } from "../../suprares/seeds/researchServices";
import { picker, type PickerEntry } from "./types";

export const RESEARCH_SERVICES: readonly PickerEntry[] =
  RESEARCH_SERVICE_DEFINITIONS.map((d, i) =>
    picker("researchService", d.id, d.shortName, d.description, d.capability, i + 1),
  );
