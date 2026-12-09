/**
 * Issue #7320 S2 — the one creation view (`?tab=schedules&view=create`).
 *
 * Creation used to sit on the list view (the manager's hero buttons);
 * it lives here now. The view renders the screening creation surface
 * only: the manager with its creation hero (Trigger / New Schedule /
 * Quick create) and its create/edit modals. The list, the latest runs,
 * and the audit trail stay out — the list is `view=list`, the runs and
 * the audit trail are `view=runs`.
 */
import { PageSection } from "./components/ui";
import { ScheduledOptionsManager } from "./ScheduledOptionsManager";
import type { TradeOrderContext } from "./trading/tradeOrderContext";

export interface ScheduleCreatePanelProps {
  activeEnv?: string;
  userLogin?: string;
  onPreviewTrade?: (ctx: TradeOrderContext) => void;
}

export function ScheduleCreatePanel({
  activeEnv,
  userLogin,
  onPreviewTrade,
}: ScheduleCreatePanelProps) {
  return (
    <PageSection>
      <ScheduledOptionsManager
        activeEnv={activeEnv}
        userLogin={userLogin ?? ""}
        onPreviewTrade={onPreviewTrade}
        groupFilter="all"
        // Issue #4331: the one list is the list view, not this one.
        showSchedulesSection={false}
        // Issue #4332: the options-run columns ride the one ledger.
        showLatestRuns={false}
        // Issue #7320 S2: this view IS the creation hero.
        showCreateHero
      />
    </PageSection>
  );
}
