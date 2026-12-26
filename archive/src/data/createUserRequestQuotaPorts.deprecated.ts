// @deprecated Archived 2026-12-23 (#7666 slice 3): superseded by src/supra/suprasec/adapters/createUserRequestQuotaPorts.ts; consumers import @supra/sec. #CISO-bhdm
/**
 * Issue #7530 DO-exit — composition root for the
 * user-request-quota port family over D1 (AGENT_DB). A
 * missing binding fails closed; there is no Durable Object
 * fallback. Construction executes nothing; D1 DDL runs
 * pre-deploy.
 *
 * #CDO-mha7
 */
import { BusinessError } from "../outcomes/outcomeAspects";
import {
  createD1UserRequestQuotaPort,
  type D1UserRequestQuota,
} from "./d1UserRequestQuotaAdapter";
import { InMemoryUserRequestQuota } from "./inMemoryUserRequestQuotaAdapter";
import type { UserRequestQuotaPort } from "./userRequestQuotaPorts";

/** Compose the quota port over the bound AGENT_DB. */
export function createUserRequestQuotaPort(
  d1: D1Database | undefined | null,
): D1UserRequestQuota {
  if (!d1) {
    throw new BusinessError(
      "User request quota storage requires the D1 AGENT_DB binding " +
        "(fail closed, no DO fallback, #7530)",
    );
  }
  return createD1UserRequestQuotaPort(d1);
}

/** Test double: the in-memory port (no storage handle needed). */
export function createInMemoryUserRequestQuotaPort(): UserRequestQuotaPort {
  return new InMemoryUserRequestQuota();
}
