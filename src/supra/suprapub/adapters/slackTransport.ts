/**
 * Slack channel adapter behind the SupraPub transport port
 * (#7579 slice 2, SW-60). The send itself is the slice-1 gated
 * Slack delivery, unchanged; this adapter only binds it to the
 * one transport port so core invokes every channel the same way.
 */
import type { DeliveryTransportPort } from "../ports/transportPorts";
import {
  deliverGatedSlack,
  type GatedSlackDelivery,
} from "./gatedSlackDelivery";

export function createSlackTransport(
  env: unknown,
): DeliveryTransportPort<GatedSlackDelivery> {
  return {
    channel: "slack",
    send: (delivery) => deliverGatedSlack(env, delivery),
  };
}
