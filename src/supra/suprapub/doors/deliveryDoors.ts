/**
 * SupraPub doors barrel (@supra/pub/doors): the operations
 * registry is the one definition generating REST + OpenAPI and
 * MCP registration (see ./operations.ts); this file only
 * re-exports. No hand-registered pub_* tools, no hand-listed
 * doors array anywhere.
 */
export {
  SUPRAPUB_DOOR_OPERATIONS,
  SUPRAPUB_MCP_TOOL_METADATA,
  SupraPubDoorCatalogueSchema,
  SupraPubEmptyInputSchema,
  registerSupraPubMcpTools,
  supraPubDoorCatalogue,
  type SupraPubDoorCatalogue,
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
  type SupraPubDoorCaller,
  type SupraPubSendDeps,
  type SupraPubSendInput,
  type SupraPubSendOutput,
  type SupraPubSendSlackDelivery,
} from "./sendDoors";
export {
  SUPRAPUB_SNAP_DOORS,
  SUPRAPUB_SNAP_OPERATIONS,
  SUPRAPUB_SNAP_MCP_TOOL_METADATA,
  executeSupraPubSnapTool,
  isSupraPubSnapTool,
  registerSupraPubSnapMcpTools,
  type SupraPubSnapOperation,
} from "./snapMcpTools";
export {
  sendTransactionSnapViaDoor,
  capturePageSnapshotViaDoor,
  dispatchTransactionSnapViaDoor,
  type TransactionSnapDoorInput,
} from "./snapDoor";
