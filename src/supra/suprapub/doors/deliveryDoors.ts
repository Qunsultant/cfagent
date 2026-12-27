/**
 * SupraPub doors barrel (@supra/pub/doors): the defineOperation
 * definitions in ./operations.ts are the one definition
 * generating REST + OpenAPI and MCP registration; this file
 * only re-exports. No hand-registered pub_* tools, no
 * hand-listed doors array anywhere.
 */
export {
  SUPRAPUB_DOOR_DEFINITIONS,
  SUPRAPUB_DOOR_OPERATIONS,
  SUPRAPUB_MCP_TOOL_METADATA,
  SUPRAPUB_OPERATION_REGISTRATIONS,
  SUPRAPUB_GENERATED_DEFINITIONS,
  SUPRAPUB_GENERATED_SURFACE,
  SupraPubCatalogueOperationSchema,
  SupraPubDoorCatalogueSchema,
  SupraPubEmptyInputSchema,
  registerSupraPubMcpTools,
  supraPubFeatureEnabled,
  supraPubDoorCatalogue,
  supraPubOperationInputJsonSchema,
  type SupraPubCatalogueOperation,
  type SupraPubDoorCatalogue,
  type SupraPubDoorContext,
  type SupraPubDoorOperation,
} from "./operations";
export {
  SUPRAPUB_EMAIL_DOOR,
  SupraPubEmailChannelSchema,
  supraPubEmailChannel,
  type SupraPubEmailChannel,
  type SupraPubEmailChannelEnv,
} from "./emailDoors";
export {
  SUPRAPUB_SOCIAL_DOOR,
  SupraPubSocialChannelSchema,
  supraPubSocialChannel,
  type SupraPubSocialChannel,
  type SupraPubSocialChannelEnv,
} from "./socialDoors";
export {
  SUPRAPUB_SEND_DOOR,
  SUPRAPUB_SEND_TEXT_MAX,
  SupraPubSendInputSchema,
  SupraPubSendOutputSchema,
  supraPubSend,
  type SupraPubOperationCaller,
  type SupraPubSendDeps,
  type SupraPubSendInput,
  type SupraPubSendOutput,
  type SupraPubSendSlackDelivery,
} from "./sendDoors";
export { SupraPubDoorError, type SupraPubDoorDeps } from "./doorError";
