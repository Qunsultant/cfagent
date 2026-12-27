// superseded-by: src/supra/suprareg/catalogue/serviceDefaults.ts (#8070 archive absorption, Joint-Successors #8763)
/** #7954 — per-service defaults DERIVED from SupraRes seed definitions. */
import {
  SERVICE_DEFAULT_DEFINITIONS,
  type ServiceBrokerDefault,
  type ServiceDefaults,
} from "../../suprares/seeds/researchServices";

export type { ServiceBrokerDefault, ServiceDefaults };
export const SERVICE_DEFAULTS: readonly ServiceDefaults[] = SERVICE_DEFAULT_DEFINITIONS;

export function serviceDefaults(serviceId: string): ServiceDefaults | null {
  return SERVICE_DEFAULTS.find((s) => s.serviceId === serviceId) ?? null;
}
