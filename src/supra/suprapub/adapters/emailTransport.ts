/**
 * Email channel adapter behind the SupraPub transport port
 * (#7579 slice 3, SW-60). The send itself is the Cloudflare EMAIL
 * sender moved from `src/services/cloudflareEmailSender.ts`,
 * unchanged; this adapter only binds it to the one transport port
 * so core invokes every channel the same way. cfpay `email.send`
 * stays the cfpay boundary, consumed by the lifecycle/options
 * adapters — never duplicated here. A missing EMAIL binding
 * resolves to null (the existing fail-soft contract), never an
 * invented sender.
 */
import type { DeliveryTransportPort } from "../ports/transportPorts";
import type { EmailMessage } from "../ports/emailPorts";
import {
  createEmailSender,
  type EmailSenderEnv,
} from "./cloudflareEmailSender";

export function createEmailTransport(
  env: EmailSenderEnv | undefined | null,
): DeliveryTransportPort<EmailMessage> | null {
  const sender = createEmailSender(env);
  if (!sender) return null;
  return {
    channel: "email",
    async send(message) {
      const ok = await sender.send(message);
      return ok ? { ok: true } : { ok: false, error: "email send failed" };
    },
  };
}
