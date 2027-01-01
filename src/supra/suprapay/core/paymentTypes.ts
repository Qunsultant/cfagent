/**
 * Payment gateway vocabulary (#7665 slice 2): types and gateway
 * identifiers shared by the payment service and its strategies,
 * extracted so neither imports the other (no circular dependency).
 */
import type { DidAttestationProof } from "../../../agents/did";

export type SupportedGateway = "stripe" | "paypal" | "lemonsqueezy" | "sandbox";

/**
 * Every gateway the payment service can resolve. "sandbox" is the explicit
 * test harness: available only when a caller names it directly, never as a
 * silent substitute for an unrecognized gateway (issue #148).
 */
export const SUPPORTED_GATEWAYS: readonly SupportedGateway[] = [
  "stripe",
  "paypal",
  "lemonsqueezy",
  "sandbox",
];

/**
 * Gateways with a real webhook signature scheme. Webhook verification is
 * default-deny: any provider outside this list (including "sandbox", which
 * has no signature scheme) is rejected, never assumed valid (issue #148).
 */
export const WEBHOOK_GATEWAYS: readonly SupportedGateway[] = ["stripe", "paypal", "lemonsqueezy"];

/** Normalizes a gateway identifier arriving from untrusted input (query params, JSON bodies, stored rows). */
export function normalizeGateway(gateway: string): string {
  return gateway.trim().toLowerCase();
}

export function isSupportedGateway(gateway: string): gateway is SupportedGateway {
  return (SUPPORTED_GATEWAYS as readonly string[]).includes(normalizeGateway(gateway));
}

export function isWebhookGateway(gateway: string): gateway is SupportedGateway {
  return (WEBHOOK_GATEWAYS as readonly string[]).includes(normalizeGateway(gateway));
}

export interface CreateCheckoutParams {
  draftId: string;
  amount: number;
  currency: string;
  customer: string;
  description?: string;
  gateway?: SupportedGateway;
  returnUrl?: string;
  userLogin: string;
}

export interface CheckoutResult {
  success: boolean;
  draftId?: string;
  gateway: SupportedGateway;
  checkoutUrl: string;
  gatewayRef: string;
  status: "pending_checkout" | "authorized" | "completed";
  didAttestation: DidAttestationProof;
  message: string;
}

export interface RefundParams {
  transactionId: string;
  amount?: number;
  gatewayRef?: string;
  gateway: SupportedGateway;
  reason?: string;
  userLogin: string;
}

export interface RefundResult {
  success: boolean;
  gateway: SupportedGateway;
  refundId: string;
  amountRefunded: number;
  status: "refunded" | "processing";
  didAttestation: DidAttestationProof;
  message: string;
}

export interface GatewayStatus {
  id: SupportedGateway;
  name: string;
  configured: boolean;
  mode: "live" | "sandbox" | "simulated" | "mcp_remote";
  capabilities: string[];
  mcpServerUrl?: string;
  protocol: "mcp_json_rpc" | "rest_api" | "sandbox_simulated";
}
