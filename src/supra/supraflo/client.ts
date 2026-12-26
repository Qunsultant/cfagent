/**
 * Browser-safe public surface of SupraFlo (#8518 client bundle
 * boundary): pure vocabulary + definition-scheduling constants
 * only, so SupraExp/client code never value-imports the server
 * capability (seeds/core) graph into the browser bundle.
 */
export {
  axisEntries,
  submittedUniverseValue,
  universeValues,
  vocabularyDefaults,
  type Axis,
  type VocabularyEntry,
} from "./seeds/vocabulary";
export { JOB_DEFINITION_SCHEDULE_CALLBACK, jobIdForSpec } from "./seeds/jobDefinitionScheduling";
