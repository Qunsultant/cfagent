/**
 * SupraMkt coded refusal (#7793): a catalog-coded BusinessError whose
 * message carries the specific fail-loud detail (the SupraFlo
 * asyncJobError precedent), so moving a core body behind the direct
 * door never genericizes a refusal the caller must act on — screened
 * mode unavailable, local-preview option legs, an empty option chain
 * for a named symbol, a missing symbol/order_id.
 */
import { BusinessError, codedMessage } from "../../../outcomes/outcomeAspects";

export function mktError(code: string, detail: string): BusinessError {
  const error = new BusinessError(code, { detail });
  error.message = codedMessage(code, detail);
  return error;
}
