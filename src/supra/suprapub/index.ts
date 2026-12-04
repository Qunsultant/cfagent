/**
 * SupraPub — the one delivery/publishing capability (issue #7165).
 *
 * Public surface: the canonical delivery contract (`deliverOnce`), the
 * channel registry, and the claim store behind it. Every consumer
 * delivers through `deliverOnce` — one delivery invocation per run per
 * channel, claimed through the ONE suppressor before sending.
 *
 * No DO dependency: no Durable Object in this capability's code path,
 * no DO storage, no DO binding.
 */

export {
  deliverOnce,
  SUPRAPUB_CHANNELS,
  isSupraPubChannel,
  type SupraPubChannel,
  type SupraPubDeliveryStatus,
  type SupraPubDeliverRequest,
  type SupraPubDeliverResult,
} from "./deliver";
export {
  createSupraPubSuppressor,
  hasDurableClaimStore,
} from "./suppressor";
