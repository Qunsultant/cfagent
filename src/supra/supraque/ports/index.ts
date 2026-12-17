/**
 * SupraQue ports (#7631 structure). The producer/consumer
 * port itself is the existing MessageProducer/MessageConsumer
 * contract (src/messaging/messagingPorts.ts) — consumed, not
 * duplicated here. Outside code imports SupraQue only through
 * the @supra/que barrel.
 */
export const SUPRAQUE_PORTS = [] as const;
