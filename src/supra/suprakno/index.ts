/**
 * SupraKno public surface (#7610, epic #7048) — the barrel, only
 * importable entry (alias @supra/kno). Home created by the
 * One-Way Register holistic rebuild so every ownable capability has its
 * SupraHub folder (basic guidelines 2026-12-13: create/use all folders,
 * barrel/alias/registry, ports-only). Deterministic implementation moves
 * here slice by slice (move-on-touch); until then this barrel registers
 * the capability descriptor only and owns no logic, data, config, or doors.
 */
import type { CapabilityDescriptor } from "@supra/reg";

export const capabilityDescriptor = {
  name: "SupraKno",
  ownerHub: "WisHub",
  classification: "extension",
  doc: "docs/supra/suprakno.md",
} satisfies CapabilityDescriptor;
