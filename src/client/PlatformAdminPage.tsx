import { NavIcons } from "./components/NavigationMenu";
/**
 * Platform Admin Page (Issue: dedicated platform admin page with tabbed sub-menus).
 *
 * Promotes Platform Admin from an overlay drawer dialog into a first-class,
 * full-page destination in the main viewport (<main className="tab-viewport">).
 *
 * Tabbed interface covers the administration surfaces from platformAdminConfig:
 *  - ads: Workspace Banners & Sponsor Spotlight
 *  - provenance: Technical diagnostics, DID, MCP client, and institutional ledger
 *  - api-keys: MCP transport access for external clients
 *  - tenants: Tenant create, list, settings, and read-only membership view (#2221)
 *  - accounts: Account administration — self-service setup, tier, credits, subscriptions & catalogue
 *
 * Issue #3121 S2 folded two sections into the schedules home
 * (`?tab=schedules`): `scheduled-goals` → `view=goals`
 * (ScheduledGoalsPanel) and `jobs` → `view=runs`
 * (the run ledger, since #7523 on Workflows). Issue #4561 finished the job: the last
 * schedule outpost, `background-tasks` → `view=background-tasks`
 * (AsyncJobsPanel), moved to the home too, and the goals/runs links
 * left the platform-admin sub-menu. Their old addresses redirect
 * there (see schedulesHome.ts `legacySchedulesRedirect`); the section
 * ids are gone from platformAdminConfig, so this page simply no
 * longer renders panels for them.
 *
 * Issue #4585 moved six more sections into their own hubs:
 * `data-providers`, `data-lifecycle`, and `downloads` → DataHub
 * (`?tab=data-hub`); `iaaa-admin`, `users`, and `admin-access` →
 * SecurityHub (`?tab=security-hub`, which also surfaces the user
 * profile). Their old addresses redirect there (see router.ts
 * `legacyPlatformAdminHubRedirect`); this page renders the remaining
 * 7 sections.
 *
 * Built strictly with src/client/components/ui/ primitives (PageTemplate, Card, Tabs, TabPanel)
 * and token-only styling per docs/architecture/domains/UX/ux-architecture.md §20.
 *
 * Issue #7858 adds the `suprapub` section (SupraPubGeneratedSurface:
 * SupraExp generated sections over the registered gateway) beside `channels`,
 * the delivery-channel enablement surface it links back to.
 *
 * Issue #4575 removed the last two duplicate sections: `free-runs` and
 * `products` were reachable from two homes (here and the product hub),
 * and `legacyProductRedirect` already sent the Platform Admin addresses
 * to `?tab=product-hub` — so these panels were unreachable by navigation.
 * The hub owns both views; this page renders the remaining 7 sections
 * after #4585.
 */
import React, { useCallback, useEffect, useState } from "react";
import {
  Card,
  CardHeader,
  PageSection,
  PageTemplate,
  Tabs,
  TabPanel,
  type TabOption,
} from "./components/ui";
import {
  DEFAULT_PLATFORM_ADMIN_CONFIG,
  platformAdminTitle,
  type PlatformAdminConfig,
  type PlatformAdminSectionId,
} from "./platformAdminConfig";
import {
  getStoredAdBannerConfig,
  saveStoredAdBannerConfig,
  type AdBannerConfig,
} from "./adBannerConfig";
import { ApiKeysPanel } from "@supra/exp";
import { TenantAdminPanel } from "./TenantAdminPanel";
import { ChannelsAdminPanel } from "./ChannelsAdminPanel";
import { SupraPubGeneratedSurface } from "./SupraPubGeneratedSurface";
import { AccountAdminPanel } from "./AccountAdminPanel";
import { EngineTuningPanel } from "./options/EtapiConfigModal";
import { FeedJobConfigSection } from "./FeedJobConfigSection";
import { StartupGateSettingsPanel } from "./StartupGateSettingsPanel";
import NavAdminConfigPanel from "./NavAdminConfigPanel";
import {
  AdsSection,
  ProvenanceSection,
  isPlatformAdminSectionId,
  type PlatformAdminUser,
} from "./PlatformAdminPanel";
import { navigateToTab, subscribeToRouteChanges } from "./router";
import { parseRawViewFromSearch, resolveView } from "./viewResolution";
import { getDefaultView } from "./routes";
import { UnknownView } from "./components/UnknownView";

export interface PlatformAdminPageProps {
  initialSection?: string;
  config?: PlatformAdminConfig;
  adBannerConfig?: AdBannerConfig;
  onUpdateAdBannerConfig?: (config: AdBannerConfig) => void;
  onOpenPartnerDeals?: () => void;
  user?: PlatformAdminUser;
  onSelectSection?: (sectionId: PlatformAdminSectionId) => void;
}

export const PLATFORM_ADMIN_TABS: TabOption<PlatformAdminSectionId>[] = [
  { id: "ads", label: "Ads & Banners", icon: <NavIcons.Banners /> },
  { id: "provenance", label: "Diagnostics & Provenance", icon: <NavIcons.Provenance /> },
  { id: "api-keys", label: "API Keys", icon: <NavIcons.ApiKeys /> },
  { id: "tenants", label: "Tenants", icon: <NavIcons.Agents /> },
  { id: "channels", label: "Channels", icon: <NavIcons.Omnichannel /> },
  { id: "suprapub", label: "SupraPub", icon: <NavIcons.Endpoints /> },
  { id: "accounts", label: "Accounts", icon: <NavIcons.Contracts /> },
  { id: "engine-tuning", label: "Engine Tuning", icon: <NavIcons.Settings /> },
  {
    id: "nav-config",
    label: "Nav & Menu Access",
    icon: <NavIcons.Approvals />,
  },
];

export function PlatformAdminPage({
  initialSection,
  config = DEFAULT_PLATFORM_ADMIN_CONFIG,
  adBannerConfig,
  onUpdateAdBannerConfig,
  onOpenPartnerDeals,
  user,
  onSelectSection,
}: PlatformAdminPageProps) {
  // #7320 S1: the section the URL names, plus a present-but-unknown
  // value for the explicit unknown-view state. A parent-provided
  // initialSection wins over the URL, as before.
  const [viewState, setViewState] = useState<{
    view: PlatformAdminSectionId;
    unknownView: string | null;
  }>(() => {
    if (initialSection && isPlatformAdminSectionId(initialSection)) {
      return { view: initialSection, unknownView: null };
    }
    if (typeof window !== "undefined") {
      return resolveView(
        getDefaultView("platform-admin") as PlatformAdminSectionId,
        isPlatformAdminSectionId,
        parseRawViewFromSearch(window.location.search),
      );
    }
    return { view: getDefaultView("platform-admin") as PlatformAdminSectionId, unknownView: null };
  });
  const { view: active, unknownView } = viewState;
  const setActive = (next: PlatformAdminSectionId) =>
    setViewState({ view: next, unknownView: null });

  const [ads, setAds] = useState<AdBannerConfig>(() => adBannerConfig ?? getStoredAdBannerConfig());

  useEffect(() => {
    if (adBannerConfig) setAds(adBannerConfig);
  }, [adBannerConfig]);

  useEffect(() => {
    return subscribeToRouteChanges(() => {
      if (typeof window !== "undefined") {
        setViewState(
          resolveView(
            getDefaultView("platform-admin") as PlatformAdminSectionId,
            isPlatformAdminSectionId,
            parseRawViewFromSearch(window.location.search),
          ),
        );
      }
    });
  }, []);

  const handleSelectTab = useCallback(
    (nextSection: PlatformAdminSectionId) => {
      setActive(nextSection);
      navigateToTab("platform-admin", nextSection);
      onSelectSection?.(nextSection);
    },
    [onSelectSection],
  );

  const applyAds = useCallback(
    (next: AdBannerConfig) => {
      setAds(next);
      saveStoredAdBannerConfig(next);
      onUpdateAdBannerConfig?.(next);
    },
    [onUpdateAdBannerConfig],
  );

  const toggleMaster = useCallback(
    (enabled: boolean) => applyAds({ ...ads, enabled }),
    [ads, applyAds],
  );

  const toggleOption = useCallback(
    (key: keyof Omit<AdBannerConfig, "enabled">, value: boolean) =>
      applyAds({ ...ads, [key]: value }),
    [ads, applyAds],
  );

  return (
    <PageTemplate
      title={platformAdminTitle(config)}
      scopeNote="Workspace administration, background jobs, external connectivity, and security governance"
    >
      <PageSection>
        <Tabs<PlatformAdminSectionId>
          idBase="platform-admin"
          ariaLabel="Platform Admin Sections"
          tabs={PLATFORM_ADMIN_TABS}
          value={active}
          onChange={handleSelectTab}
        />
      </PageSection>

      {unknownView !== null && (
        <UnknownView
          routeId="platform-admin"
          view={unknownView}
          defaultView={active}
          defaultViewLabel={PLATFORM_ADMIN_TABS.find((t) => t.id === active)?.label}
        />
      )}
      {unknownView === null && (
        <>
          <TabPanel idBase="platform-admin" tabId="ads" active={active === "ads"}>
            <Card>
              <AdsSection
                ads={ads}
                onToggleMaster={toggleMaster}
                onToggleOption={toggleOption}
                {...(onOpenPartnerDeals ? { onOpenPartnerDeals } : {})}
              />
            </Card>
          </TabPanel>

          <TabPanel idBase="platform-admin" tabId="provenance" active={active === "provenance"}>
            <Card>
              <ProvenanceSection />
            </Card>
          </TabPanel>

          <TabPanel idBase="platform-admin" tabId="api-keys" active={active === "api-keys"}>
            <Card>
              <CardHeader
                title="API Keys"
                meta={<span className="ui-meta-sm">MCP transport access for external clients</span>}
              />
              <ApiKeysPanel />
            </Card>
          </TabPanel>

          <TabPanel idBase="platform-admin" tabId="tenants" active={active === "tenants"}>
            <Card>
              <CardHeader
                title="Tenants"
                meta={
                  <span className="ui-meta-sm">Tenant create, list, settings &amp; members</span>
                }
              />
              <TenantAdminPanel />
            </Card>
          </TabPanel>

          <TabPanel idBase="platform-admin" tabId="channels" active={active === "channels"}>
            <Card>
              <CardHeader
                title="Channels"
                meta={<span className="ui-meta-sm">Delivery-channel enablement per tenant</span>}
              />
              <ChannelsAdminPanel />
            </Card>
          </TabPanel>

          <TabPanel idBase="platform-admin" tabId="suprapub" active={active === "suprapub"}>
            <Card>
              <CardHeader
                title="SupraPub"
                meta={
                  <span className="ui-meta-sm">
                    Delivery gateway, channel descriptors &amp; send test
                  </span>
                }
              />
              <SupraPubGeneratedSurface />
            </Card>
          </TabPanel>

          <TabPanel idBase="platform-admin" tabId="accounts" active={active === "accounts"}>
            <Card>
              <CardHeader
                title="Accounts"
                meta={
                  <span className="ui-meta-sm">
                    Self-service account setup, tier, credits, subscriptions &amp; catalogue
                  </span>
                }
              />
              <AccountAdminPanel />
            </Card>
          </TabPanel>

          <TabPanel
            idBase="platform-admin"
            tabId="engine-tuning"
            active={active === "engine-tuning"}
          >
            <Card>
              <EngineTuningPanel userLogin={user?.login} />
            </Card>
            <Card>
              <FeedJobConfigSection />
            </Card>
            <StartupGateSettingsPanel />
          </TabPanel>

          <TabPanel idBase="platform-admin" tabId="nav-config" active={active === "nav-config"}>
            <Card>
              <NavAdminConfigPanel />
            </Card>
          </TabPanel>
        </>
      )}
    </PageTemplate>
  );
}
