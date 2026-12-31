/**
 * SupraSub billing-policy surface (#7665 slice 2): pure port
 * vocabulary for consumers inside the product/subscription cycle
 * (data/productPorts), so they do not load the full @supra/sub
 * barrel (adapters/doors) at module init. One definition, in
 * ports/billingPolicyPorts; this surface only re-exports it.
 */
export * from "./ports/billingPolicyPorts";
