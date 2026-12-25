/**
 * SupraVia doors — the framework door middleware (#8167) lives
 * here: defineDoor declarations + the registerDoors wrapper.
 * Outside code imports SupraVia only through the @supra/via barrel.
 */
export {
  defineDoor,
  doorMcpToolMetadata,
  doorOperationDeclaration,
  DoorDeclarationError,
  type DoorAuth,
  type DoorCatalogueScope,
  type AnyDoorDeclaration,
  type DoorExecution,
  type DoorHitl,
  type DoorMethod,
} from "./defineDoor";
export {
  registerDoors,
  type DoorAuditEvent,
  type DoorCaller,
  type RegisterDoorsDeps,
  type SubmitQueuedDoorJob,
} from "./registerDoors";
export const SUPRAVIA_DOORS = ["defineDoor", "registerDoors"] as const;
