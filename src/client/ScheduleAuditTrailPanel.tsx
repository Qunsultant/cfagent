/**
 * Issue #7320 S2 — the audit trail's one home on the Run ledger view.
 *
 * The execution audit trail used to render inside the Schedules list
 * view (via `ScheduledOptionsManager`), duplicating the Run ledger.
 * It lives here now: the fetch is moved verbatim from the manager
 * (`GET /api/audit?limit=40`, options./screener./schedule. events),
 * and the section renders unchanged (`AuditTrailSection`).
 */
import { useCallback, useEffect, useState } from "react";
import { AuditTrailSection } from "./scheduledOptionsManager/AuditTrailSection";
import { PageSection } from "./components/ui";

export interface ScheduleAuditTrailPanelProps {
  activeEnv?: string;
  userLogin?: string;
}

export function ScheduleAuditTrailPanel({
  activeEnv = "paper",
  userLogin,
}: ScheduleAuditTrailPanelProps) {
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const fetchAudit = useCallback(async () => {
    setLoadingAudit(true);
    try {
      const res = await fetch("/api/audit?limit=40", {
        headers: {
          "x-environment": activeEnv,
          "x-user-login": userLogin ?? "",
        },
      });
      const data = (await res.json()) as any;
      if (res.ok && Array.isArray(data.events)) {
        const filtered = data.events.filter(
          (e: any) =>
            e.type.startsWith("options.") ||
            e.type.startsWith("screener.") ||
            e.type.startsWith("schedule.") ||
            e.type.includes("scheduled"),
        );
        setAuditLogs(filtered);
      }
    } catch {
      // Non-critical audit fetch failure
    } finally {
      setLoadingAudit(false);
    }
  }, [activeEnv, userLogin]);

  useEffect(() => {
    void fetchAudit();
  }, [fetchAudit]);

  // Issue #7320 S2 — the panel is a page section (it fetches and renders
  // its own slice, the audit trail); PageSection is the shared section
  // treatment, and the import keeps the surface composed from ui/
  // primitives (ADR-0004).
  return (
    <PageSection>
      <AuditTrailSection auditLogs={auditLogs} loadingAudit={loadingAudit} />
    </PageSection>
  );
}
