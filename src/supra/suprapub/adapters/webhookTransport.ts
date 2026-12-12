/**
 * Webhook channel adapter behind the SupraPub transport port
 * (#7579 slice 2, SW-60). The send itself is the existing outbound
 * HMAC-signed dispatch on the trading webhook service, unchanged; this
 * adapter only binds it to the one transport port and maps its
 * outcome onto the port's send result.
 */
import type { DeliveryTransportPort } from "../ports/transportPorts";
import type { ETradeWebhookService as WebhookService } from "./tradingWebhooks";

export interface WebhookDispatchRequest {
  eventType: string;
  data: Record<string, unknown>;
  targetUrl?: string;
  secret?: string;
  scope?: Parameters<WebhookService["dispatchOutboundWebhook"]>[4];
}

export function createWebhookTransport(
  service: WebhookService,
): DeliveryTransportPort<WebhookDispatchRequest> {
  return {
    channel: "webhook",
    async send(request) {
      const result = await service.dispatchOutboundWebhook(
        request.eventType,
        request.data,
        request.targetUrl,
        request.secret,
        request.scope,
      );
      return {
        ok: result.success,
        ...(result.error ? { error: result.error } : {}),
      };
    },
  };
}
