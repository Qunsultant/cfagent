/** Issue #7743 — catalogue: mode picker. */
import { picker } from "./types";

export const MODES = [
  picker("mode", "ads", "ads", "Mode family ads; switches externalized in config.", "mode", 1),
  picker("mode", "payments", "payments", "Mode family payments; switches externalized in config.", "mode", 2),
  picker("mode", "apiIngress", "apiIngress", "Mode family apiIngress; switches externalized in config.", "mode", 3),
  picker("mode", "asyncJob", "asyncJob", "Mode family asyncJob; switches externalized in config.", "mode", 4),
  picker("mode", "chatNlq", "chatNlq", "Mode family chatNlq; switches externalized in config.", "mode", 5),
  picker("mode", "etrade", "etrade", "Mode family etrade; switches externalized in config.", "mode", 6),
  picker("mode", "goalChain", "goalChain", "Mode family goalChain; switches externalized in config.", "mode", 7),
  picker("mode", "httpDelivery", "httpDelivery", "Mode family httpDelivery; switches externalized in config.", "mode", 8),
  picker("mode", "jobList", "jobList", "Mode family jobList; switches externalized in config.", "mode", 9),
  picker("mode", "knowledge", "knowledge", "Mode family knowledge; switches externalized in config.", "mode", 10),
  picker("mode", "memory", "memory", "Mode family memory; switches externalized in config.", "mode", 11),
  picker("mode", "marketData", "marketData", "Mode family marketData; switches externalized in config.", "mode", 12),
  picker("mode", "nlq", "nlq", "Mode family nlq; switches externalized in config.", "mode", 13),
  picker("mode", "otel", "otel", "Mode family otel; switches externalized in config.", "mode", 14),
  picker("mode", "screener", "screener", "Mode family screener; switches externalized in config.", "mode", 15),
  picker("mode", "schedule", "schedule", "Mode family schedule; switches externalized in config.", "mode", 16),
  picker("mode", "trading", "trading", "Mode family trading; switches externalized in config.", "mode", 17),
] as const;

/**
 * Issue #8016 — the typed mode axes, defined once here. MODES above is
 * the platform mode-family picker; the axes below are the values a run
 * actually selects. Every consumer derives: the server vocabulary mode
 * axis (broker modes), the screener data-mode type/options and the
 * screen-mode enum. Inline copies in schemas, pages and tenant
 * resolution are redundant duplicates of these lists.
 */
export interface ModeEntry {
  id: string;
  label: string;
  description: string;
}

/** Broker account modes a job may select (the vocabulary `mode` axis). */
export const BROKER_MODES = [
  { id: "paper", label: "Paper", description: "Paper-trading account mode." },
  { id: "live", label: "Live", description: "Live-trading account mode." },
] as const satisfies readonly ModeEntry[];
export type BrokerModeId = (typeof BROKER_MODES)[number]["id"];

/** Screener data modes: which data/broker combination a screen run uses. */
export const SCREENER_DATA_MODES = [
  {
    id: "broker-yahoo",
    label: "Broker + Yahoo",
    description: "Yahoo market data with the tenant broker as execution context.",
  },
  {
    id: "yahoo-only",
    label: "Yahoo only (no broker)",
    description: "Yahoo market data, no broker involved.",
  },
] as const satisfies readonly ModeEntry[];
export type ScreenerDataModeId = (typeof SCREENER_DATA_MODES)[number]["id"];

/** Screen execution modes. */
export const SCREEN_MODES = [
  { id: "deterministic", label: "Deterministic", description: "Deterministic screen execution." },
  {
    id: "non-deterministic",
    label: "Non-deterministic",
    description: "Non-deterministic screen execution (async only).",
  },
] as const satisfies readonly ModeEntry[];
export type ScreenModeId = (typeof SCREEN_MODES)[number]["id"];
