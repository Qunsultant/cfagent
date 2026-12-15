/** Issue #7743 — catalogue: mode picker. */
import { picker, type PickerEntry } from "./types";

export const MODES: readonly PickerEntry[] = [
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
];
