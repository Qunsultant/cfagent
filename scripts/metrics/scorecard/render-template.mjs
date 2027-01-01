// OrgHub Operational Excellence Dashboard template, assembled from its
// verbatim section parts in order. Split from render.mjs (#9200);
// concatenation is byte-identical to the original template literal.
import { TEMPLATE_HEAD } from "./render-template-head.mjs";
import { TEMPLATE_OVERVIEW } from "./render-template-overview.mjs";
import { TEMPLATE_MODELS } from "./render-template-models.mjs";
import { TEMPLATE_MEASURES } from "./render-template-measures.mjs";
import { TEMPLATE_OPERATIONS } from "./render-template-operations.mjs";
import { TEMPLATE_SYNC } from "./render-template-sync.mjs";
import { TEMPLATE_SCRIPT } from "./render-template-script.mjs";

export const ORG_DASHBOARD_TEMPLATE =
  TEMPLATE_HEAD +
  TEMPLATE_OVERVIEW +
  TEMPLATE_MODELS +
  TEMPLATE_MEASURES +
  TEMPLATE_OPERATIONS +
  TEMPLATE_SYNC +
  TEMPLATE_SCRIPT;
