/**
 * SupraPub webhook doors (#7579 slice 2): the webhook edge doors,
 * moved from src/server/routes/. Handlers keep their exact
 * signatures and literal path guards; src/server.ts dispatch is
 * unchanged apart from importing through the @supra/pub barrel.
 * Ingress verification/routing semantics stay in the SupraVia core;
 * signing/replay stay SupraSec, consumed via their existing ports.
 */
export {
  MANAGED_WEBHOOK_ROUTE_PREFIX,
  handleManagedWebhookRequest,
  handleManagedWebhookRoutes,
  type ManagedWebhookHandlerDeps,
} from "./managedWebhooks";
export {
  SCHEDULE_WEBHOOK_EDGE_MARKER,
  SCHEDULE_WEBHOOK_ROUTE,
  handleScheduleWebhookRequest,
  handleScheduleWebhookRoutes,
  type ScheduleWebhookHandlerDeps,
} from "./scheduleWebhook";
