// The back office's route map (docs/ui-plan.md, "Back office"), one line per route so each UI
// stream adds or replaces its own line. New routes point at today's screens until their stream
// rebuilds them; every old address redirects to its new home (params, query and hash kept).
//
// The agent page serves everything under `agents/:slug/*` with its tabs (UI cleanup): Overview,
// Workflow (`workflows/:workflow`, the builder, with the agent's triggers at its top), Runs,
// Versions (with the test bench) and Settings (`settings/access`, `settings/definition`); the old
// `triggers` and `tests` addresses redirect. The sidebar lists places only, no client or agent pages.
//
// The route sweep (#141, apps/web/e2e/route-sweep.mjs) reads the `path="…"` lines of this file.

import { lazy, type ReactNode, Suspense } from "react";
import { Route } from "react-router-dom";
// §1.73: the Marketing area, one file per screen (packs/marketing/ops).
import { MarketingAudienceScreen } from "../packs/marketing/ops/Audience";
import { MarketingClaimsScreen } from "../packs/marketing/ops/Claims";
import { MarketingContentScreen } from "../packs/marketing/ops/Content";
import { MarketingContentPageScreen } from "../packs/marketing/ops/ContentPage";
import { MarketingEntryScreen } from "../packs/marketing/ops/Entry";
import { MarketingForumScreen } from "../packs/marketing/ops/Forum";
import { MarketingJourneysScreen } from "../packs/marketing/ops/Journeys";
import { MarketingOverviewScreen } from "../packs/marketing/ops/Overview";
import { MarketingPageDetailScreen } from "../packs/marketing/ops/PageDetail";
import { MarketingPagesScreen } from "../packs/marketing/ops/Pages";
import { MarketingReportScreen } from "../packs/marketing/ops/Report";
import { MarketingReportsScreen } from "../packs/marketing/ops/Reports";
import { MarketingSearchScreen } from "../packs/marketing/ops/Search";
import { MarketingSitesScreen } from "../packs/marketing/ops/Sites";
import { MarketingSourcesScreen } from "../packs/marketing/ops/Sources";
import { MarketingVisitScreen } from "../packs/marketing/ops/Visit";
import { MarketingVisitsScreen } from "../packs/marketing/ops/Visits";
import {
  // B-6
  OpsClientBankTransactionsScreen,
  OpsClientCatalogScreen,
  OpsClientPriceWatchScreen,
  OpsClientReconciliationsScreen,
  // P-9
  OpsClientRequestScreen,
  OpsClientRequestsScreen,
  OpsClientVendorCatalogScreen,
  OpsPacksScreen,
} from "../packs/opsScreens";
import { OpsRecordScreen } from "../records/RecordScreens";
import { ConnectClaudeScreen } from "../session/ConnectClaude";
import { useFlowLock } from "../session/session";
import { Redirect } from "../shell/Redirect";
import { Loading, NotFoundPage, Placeholder } from "../ui/primitives";
import { BringInScreen } from "./agents/BringIn";
import { NewClientAgentScreen } from "./agents/NewClientAgentScreen";
import { TemplatePage } from "./agents/TemplateScreens";
import { BuildScreen } from "./builds/BuildsScreen";
import { ClientAgentsScreen } from "./client/ClientAgents";
import { ClientAgentViewScreen } from "./client/ClientAgentView";
import { OpsClientAreasScreen } from "./client/ClientAreas";
import { ClientLayout } from "./client/ClientFrame";
import { OpsClientLedgerScreen } from "./client/ClientLedger";
import { ClientOverviewScreen } from "./client/ClientOverview";
import { OpsSetupProgressScreen } from "./client/SetupProgress";
import { CommandCenterScreen } from "./command/CommandCenter";
import { OpsClientConnectorScreen } from "./connectors/ClientConnector";
import { CheckStepsScreen } from "./flow/CheckSteps";
import { LabScreen } from "./lab/LabScreen";
import { LoopPage, NewLoopScreen } from "./lab/loops/LoopDesigner";
// R8: the Library (docs/plan.md §1.86)
import { ConditionsBank } from "./library/ConditionsBank";
import { LibraryIndexScreen } from "./library/LibraryIndex";
import { LibraryBrowserSites, LibraryConnectors, LibrarySkills } from "./library/LibraryScreens";
import { ProcessesBank } from "./library/ProcessesBank";
import { RecordTypesBank } from "./library/RecordTypesBank";
import { ToolsBank } from "./library/ToolsBank";
import { TriggersBank } from "./library/TriggersBank";
import { MergeScreen } from "./merge/MergeScreen";
import { ReggieScreen } from "./reggie/ReggieScreen";
import { AgentPage } from "./screens/AgentPage";
import { OpsAgentRedirect } from "./screens/AgentRedirect";
import { OpsAuditScreen } from "./screens/AuditLog";
import { OpsBillingScreen } from "./screens/Billing";
import { ClientDirectoryRoute } from "./screens/ClientDirectory";
import { ClientKnowledgeRoute } from "./screens/ClientKnowledge";
import { ClientSettingsScreen } from "./screens/ClientSettings";
import { ClientsScreen } from "./screens/Clients";
import { OpsConnectionsScreen } from "./screens/Connections";
import { OpsDocumentScreen, OpsDocumentsScreen } from "./screens/Documents";
import { OpsFeedbackScreen } from "./screens/Feedback";
import { OpsInboxScreen } from "./screens/Inbox";
import { OpsMessagingScreen } from "./screens/Messaging";
import { NewClientScreen } from "./screens/NewClient";
import { OpsOAuthCallbackScreen } from "./screens/OAuthCallback";
import { OpsRecordsScreen } from "./screens/Records";
import { OpsRunAuditScreen } from "./screens/RunAuditQueue";
import { OpsRunsScreen } from "./screens/Runs";
import { OpsRunScreen } from "./screens/RunView";
import { OpsUsageScreen } from "./screens/Usage";
import { OpsUsersScreen } from "./screens/Users";
import { SecurityLockdownScreen } from "./security/Lockdown";
// §1.102: Security and compliance
import {
  SecurityClientScreen,
  SecurityClientsScreen,
  SecurityControlsScreen,
  SecurityOverviewScreen,
  SecurityPoliciesScreen,
  SecurityVendorsScreen,
} from "./security/SecurityScreens";
import { AutomationPage } from "./skills/AutomationPage";
import { NewSkillScreen } from "./skills/NewSkill";
import { SkillPage } from "./skills/SkillPage";
import { AutopilotScreen } from "./work/autopilot/AutopilotScreen";
// §1.124 back office work
import { BuildSection } from "./work/build/BuildSection";
import { EnhancementPage } from "./work/build/EnhancementPage";
import { IssuePage } from "./work/build/IssuePage";
import { NewIssue } from "./work/build/NewIssue";
import { YourCallScreen } from "./work/call/YourCallScreen";
import { ClientFileScreen } from "./work/onboarding/ClientFileTab";
import { DealScreen } from "./work/sales/DealPage";
import { SalesScreen } from "./work/sales/SalesSection";

// F7: the builder's parts load with the first automation opened in it, as an agent's builder does.
const AutomationEditor = lazy(() => import("./flow/automation/AutomationEditor"));
// §1.232: the Close pack's report loads when opened.
const OpsClientCloseScreen = lazy(() =>
  import("../packs/close/OpsClose").then((m) => ({ default: m.OpsClientCloseScreen })),
);
// §1.212: the eval scorecard loads only when opened.
const ScorecardScreen = lazy(() => import("./lab/ScorecardScreen"));
// R5 (docs/plan.md §1.235): the account report and /ops/accounts, each its own chunk.
const AccountsScreen = lazy(() =>
  import("./screens/Accounts").then((m) => ({ default: m.AccountsScreen })),
);
const ClientReportScreen = lazy(() =>
  import("./client/ClientReport").then((m) => ({ default: m.ClientReportScreen })),
);
// §1.218: SOC 2 readiness, with its schemas (`soc2Routes`), loads only when opened.
const Soc2ReadinessScreen = lazy(() => import("./security/Soc2Readiness"));
// §1.231.3: the agents' checks' evidence for an auditor.
const EvidenceScreen = lazy(() => import("./security/Evidence"));
// §1.216: books health loads when opened.
const OpsClientBooksHealthScreen = lazy(() =>
  import("./client/ClientBooksHealth").then((m) => ({ default: m.OpsClientBooksHealthScreen })),
);
// docs/plan.md §1.217: a client's process interviews load with their route.
const InterviewsScreen = lazy(() => import("./interviews/InterviewsScreen"));

// docs/plan.md §1.243: a client's sandbox and one sandbox run load when opened.
const OpsClientSandboxScreen = lazy(() =>
  import("./client/ClientSandbox").then((m) => ({ default: m.OpsClientSandboxScreen })),
);
// docs/test-data-plan.md: a sandbox client's test data, loaded when opened (staging only).
const OpsClientTestDataScreen = lazy(() =>
  import("./client/ClientTestData").then((m) => ({ default: m.OpsClientTestDataScreen })),
);
const OpsClientSandboxRunScreen = lazy(() =>
  import("./client/ClientSandbox").then((m) => ({ default: m.OpsClientSandboxRunScreen })),
);

// Plan entry §1.233: a client's Bills to pay (the AP pack) loads when opened.
const OpsClientBillsToPayScreen = lazy(() =>
  import("../packs/ap/OpsBillsToPay").then((m) => ({ default: m.OpsClientBillsToPayScreen })),
);

/**
 * The Builder's, builds' and Loops' screens, and the shared skill editor's: off where
 * AGENT_FLOW_LOCK is on (production), which answers as an address no screen has
 * (docs/environments-plan.md §2). Staging and local show them as before.
 */
function StagingOnly({ children }: { children: ReactNode }) {
  return useFlowLock() ? <NotFoundPage home="/ops" /> : children;
}

export const opsRoutes = (
  <>
    {/* O1 Command center (UI-2a) */}
    <Route index element={<CommandCenterScreen />} />
    {/* Escalations, O9 Runs, O10 Run detail (UI-2a) */}
    <Route path="inbox" element={<OpsInboxScreen />} />
    <Route path="runs" element={<OpsRunsScreen />} />
    <Route path="runs/:id" element={<OpsRunScreen />} />
    {/* O2 Agent lab, update merge (UI-2b) */}
    <Route path="lab" element={<LabScreen />} />
    {/* Step model §8: the Loop designer, laid out as the skill page is. */}
    <Route
      path="lab/loops/new"
      element={
        <StagingOnly>
          <NewLoopScreen />
        </StagingOnly>
      }
    />
    <Route
      path="lab/loops/:id"
      element={
        <StagingOnly>
          <LoopPage />
        </StagingOnly>
      }
    />
    {/* §1.212: the eval scorecard, per template workflow and version (its own chunk) */}
    <Route
      path="scorecard"
      element={
        <Suspense fallback={<Loading />}>
          <ScorecardScreen />
        </Suspense>
      }
    />
    <Route path="templates/:slug/*" element={<TemplatePage />} />
    <Route path="agents/:id" element={<OpsAgentRedirect />} />
    <Route path="agents/:id/workflow" element={<OpsAgentRedirect tab="workflow" />} />
    {/* A new agent's first workflow as a list of steps, to edit (owner, 2026-11-26). */}
    <Route path="agents/:id/steps" element={<OpsAgentRedirect tab="steps" />} />
    <Route path="agents/import" element={<BringInScreen />} />
    <Route path="agents/:id/merge" element={<MergeScreen />} />
    {/* O5 New agent, by conversation with the Builder (UI-2c) */}
    {/* Owner (2026-11-17): a new template starts as a build, from the Agent lab's New. */}
    <Route
      path="templates/new"
      element={
        <StagingOnly>
          <Redirect to="/ops/lab?tab=drafts&new=template" />
        </StagingOnly>
      }
    />
    <Route path="clients/:clientId/agents/new" element={<NewClientAgentScreen />} />
    {/* Back-office agent page (UI-2b), with O6 Workflow builder and O7 Triggers as tabs (UI-2c) */}
    <Route path="clients/:clientId/agents/:slug/*" element={<AgentPage />} />
    {/* §1.163: what the client sees for the agent in their portal, read only. Its own page (the
        static segment outranks the agent page's splat), not one of the agent lab's tabs. */}
    <Route path="clients/:clientId/agents/:slug/client-view" element={<ClientAgentViewScreen />} />
    {/* R8 The Library (docs/plan.md §1.86): the banks the operator builds from. Skills (O4),
        Connectors (O3) and Website logins keep their screens inside it.
        DECISION (library): their old addresses redirect here (below); a skill's and an
        automation's own pages keep theirs. */}
    <Route path="library" element={<LibraryIndexScreen />} />
    <Route path="library/processes" element={<ProcessesBank />} />
    <Route path="library/skills" element={<LibrarySkills />} />
    <Route path="library/tools" element={<ToolsBank />} />
    <Route path="library/connectors" element={<LibraryConnectors />} />
    <Route path="library/browser-sites" element={<LibraryBrowserSites />} />
    <Route path="library/triggers" element={<TriggersBank />} />
    <Route path="library/record-types" element={<RecordTypesBank />} />
    <Route path="library/conditions" element={<ConditionsBank />} />
    {/* O8 New skill, a skill's page and an automation's page (UI-2d) */}
    <Route
      path="skills/new"
      element={
        <StagingOnly>
          <NewSkillScreen />
        </StagingOnly>
      }
    />
    <Route path="skills/:id" element={<SkillPage />} />
    <Route path="skills/automations/:id" element={<AutomationPage />} />
    {/* F7 (docs/builder-plan.md §12.1): an automation's steps in the one-screen builder */}
    <Route
      path="skills/automations/:id/steps"
      element={
        <Suspense fallback={<Loading />}>
          <AutomationEditor />
        </Suspense>
      }
    />

    {/* Clients: the client page with its tabs (client/ClientFrame.tsx) and new client. Each
        page of the Data and Setup tabs keeps its own address. */}
    {/* docs/plan.md §1.101: Reggie, the operator's account agent */}
    <Route path="reggie" element={<ReggieScreen />} />
    <Route path="reggie/:id" element={<ReggieScreen />} />
    {/* docs/plan.md §1.108: builds, from intake to go-live */}
    {/* Owner (2026-11-17): the Builder board is the Agent lab's Drafts tab. */}
    <Route path="builds" element={<Redirect to="/ops/lab?tab=drafts" />} />
    <Route
      path="builds/:id"
      element={
        <StagingOnly>
          <BuildScreen />
        </StagingOnly>
      }
    />
    {/* docs/plan.md §1.170: a new agent build's Check the steps, in the Agent lab after Describe it (owner, 2026-11-21: new agents stay in the lab). */}
    <Route
      path="lab/check/:id"
      element={
        <StagingOnly>
          <CheckStepsScreen />
        </StagingOnly>
      }
    />
    <Route path="clients" element={<ClientsScreen />} />
    <Route
      path="accounts"
      element={
        <Suspense fallback={<Loading />}>
          <AccountsScreen />
        </Suspense>
      }
    />
    <Route path="clients/new" element={<NewClientScreen />} />
    {/* 1.4 (docs/audit-plan.md): the client page's tabs under one frame (client/ClientFrame.tsx),
        a layout route without a path of its own, so the header stays still as the tabs change. */}
    <Route element={<ClientLayout />}>
      <Route path="clients/:clientId" element={<ClientOverviewScreen />} />
      <Route
        path="clients/:clientId/report"
        element={
          <Suspense fallback={<Loading />}>
            <ClientReportScreen />
          </Suspense>
        }
      />
      <Route path="clients/:clientId/agents" element={<ClientAgentsScreen />} />
      {/* docs/plan.md §1.243: the Agents tab's Sandbox, and one sandbox run */}
      <Route
        path="clients/:clientId/sandbox"
        element={
          <Suspense fallback={<Loading />}>
            <OpsClientSandboxScreen />
          </Suspense>
        }
      />
      <Route
        path="clients/:clientId/sandbox/:runId"
        element={
          <Suspense fallback={<Loading />}>
            <OpsClientSandboxRunScreen />
          </Suspense>
        }
      />
      {/* docs/test-data-plan.md: Data's Test data, in a sandbox client on staging */}
      <Route
        path="clients/:clientId/test-data"
        element={
          <Suspense fallback={<Loading />}>
            <OpsClientTestDataScreen />
          </Suspense>
        }
      />
      {/* §1.162: Areas, the client's business areas with the connections each needs (was
          Packs); its reports below. The connections themselves are Setup's Connectors. */}
      <Route path="clients/:clientId/areas" element={<OpsClientAreasScreen />} />
      {/* §1.149: the client file. */}
      <Route path="clients/:clientId/file" element={<ClientFileScreen />} />
      <Route
        path="clients/:clientId/interviews"
        element={
          <Suspense fallback={<Loading />}>
            <InterviewsScreen />
          </Suspense>
        }
      />
      <Route
        path="clients/:clientId/interviews/:id"
        element={
          <Suspense fallback={<Loading />}>
            <InterviewsScreen />
          </Suspense>
        }
      />
      {/* Data: Documents and Records */}
      <Route path="clients/:clientId/documents" element={<OpsDocumentsScreen />} />
      <Route path="clients/:clientId/records" element={<OpsRecordsScreen />} />
      {/* The client's chart of accounts, classes and locations, changed only with a signature */}
      <Route path="clients/:clientId/ledger" element={<OpsClientLedgerScreen />} />
      {/* §1.216: what the books health checks find in the client's QuickBooks */}
      <Route
        path="clients/:clientId/books-health"
        element={
          <Suspense fallback={<Loading />}>
            <OpsClientBooksHealthScreen />
          </Suspense>
        }
      />
      {/* Setup: Progress (§1.206), Connections, Messaging, Directory and Knowledge */}
      <Route path="clients/:clientId/progress" element={<OpsSetupProgressScreen />} />
      <Route path="clients/:clientId/connections" element={<OpsConnectionsScreen />} />
      {/* Connectors C6 (docs/connectors-plan.md §7.1): one connector of the client, edited. */}
      <Route
        path="clients/:clientId/connectors/:connector"
        element={<OpsClientConnectorScreen />}
      />
      <Route path="clients/:clientId/messaging" element={<OpsMessagingScreen />} />
      <Route path="clients/:clientId/directory" element={<ClientDirectoryRoute />} />
      <Route path="clients/:clientId/knowledge" element={<ClientKnowledgeRoute />} />
      {/* Settings, one section at a time (General, Approvals, People, Billing, …) */}
      <Route path="clients/:clientId/settings" element={<ClientSettingsScreen />} />
      <Route path="clients/:clientId/settings/:section" element={<ClientSettingsScreen />} />
      {/* An area's reports (P-1), under the Areas tab */}
      <Route
        path="clients/:clientId/reports/materials/prices"
        element={<OpsClientPriceWatchScreen />}
      />
      <Route
        path="clients/:clientId/reports/materials/catalog"
        element={<OpsClientCatalogScreen />}
      />
      {/* §1.88: a master item's page, its vendors side by side */}
      <Route
        path="clients/:clientId/reports/materials/catalog/:id"
        element={<OpsClientCatalogScreen />}
      />
      {/* §1.88: a client's vendor catalog, and one vendor's */}
      <Route
        path="clients/:clientId/reports/materials/vendor-catalog"
        element={<OpsClientVendorCatalogScreen />}
      />
      <Route
        path="clients/:clientId/reports/materials/vendor-catalog/:id"
        element={<OpsClientVendorCatalogScreen />}
      />
      {/* P-9: a client's purchase requests and one request's page */}
      <Route
        path="clients/:clientId/reports/materials/requests"
        element={<OpsClientRequestsScreen />}
      />
      <Route
        path="clients/:clientId/reports/materials/requests/:id"
        element={<OpsClientRequestScreen />}
      />
      {/* B-6 (docs/plan.md §1.79): a client's bank transactions, account links, rules and chart */}
      <Route
        path="clients/:clientId/reports/bookkeeping/transactions"
        element={<OpsClientBankTransactionsScreen />}
      />
      {/* R-1 (docs/plan.md §1.80): a client's reconciliations */}
      <Route
        path="clients/:clientId/reports/bookkeeping/reconciliations"
        element={<OpsClientReconciliationsScreen />}
      />
      {/* §1.232: a client's month-end close (the Close pack) */}
      <Route
        path="clients/:clientId/reports/close/close"
        element={
          <Suspense fallback={<Loading />}>
            <OpsClientCloseScreen />
          </Suspense>
        }
      />
      {/* Plan entry §1.233: a client's Bills to pay */}
      <Route
        path="clients/:clientId/reports/ap/bills"
        element={
          <Suspense fallback={null}>
            <OpsClientBillsToPayScreen />
          </Suspense>
        }
      />
    </Route>
    {/* A document's and a record's own pages, outside the client's frame */}
    <Route path="clients/:clientId/documents/:documentId" element={<OpsDocumentScreen />} />
    <Route path="clients/:clientId/records/:recordId" element={<OpsRecordScreen />} />
    {/* The client's runs: the Runs page, filtered to it (linked from the Overview) */}
    <Route path="clients/:clientId/runs" element={<OpsRunsScreen />} />
    {/* Usage, billing, feedback, audit, website logins, requests (UI-3) */}
    <Route path="usage" element={<OpsUsageScreen />} />
    <Route path="billing" element={<OpsBillingScreen />} />
    {/* Utilities: feedback, the audit queue and requests, a tab each (the audit log moved to
        Security, §1.102). Website
        logins are in the Library (R8): main's Websites tab redirects there. */}
    <Route path="utilities" element={<Redirect to="/ops/utilities/feedback" />} />
    <Route path="utilities/feedback" element={<OpsFeedbackScreen />} />
    {/* Wave 6 (docs/plan.md §1.86 "Run audit (wave 6)"): runs picked for a person to check */}
    <Route path="utilities/run-audit" element={<OpsRunAuditScreen />} />
    <Route path="utilities/audit" element={<Redirect to="/ops/security/audit" />} />
    <Route path="utilities/requests" element={<Redirect to="/ops/build/issues" />} />
    <Route path="utilities/websites" element={<Redirect to="/ops/library/browser-sites" />} />
    <Route path="feedback" element={<Redirect to="/ops/utilities/feedback" />} />
    <Route path="run-audit" element={<Redirect to="/ops/utilities/run-audit" />} />
    <Route path="audit" element={<Redirect to="/ops/security/audit" />} />
    {/* §1.102 Security and compliance: our controls, vendors, policies and routines, each
        client's standing (with a summary for its IT team) and the audit log, a tab each. */}
    {/* §1.122: the operators who serve your clients (invite, give clients, remove). */}
    <Route path="users" element={<OpsUsersScreen />} />
    <Route path="security" element={<SecurityOverviewScreen />} />
    <Route path="security/controls" element={<SecurityControlsScreen />} />
    <Route
      path="security/soc2"
      element={
        <Suspense fallback={<Loading />}>
          <Soc2ReadinessScreen />
        </Suspense>
      }
    />
    <Route
      path="security/evidence"
      element={
        <Suspense fallback={<Loading />}>
          <EvidenceScreen />
        </Suspense>
      }
    />
    <Route path="security/vendors" element={<SecurityVendorsScreen />} />
    <Route path="security/policies" element={<SecurityPoliciesScreen />} />
    <Route path="security/clients" element={<SecurityClientsScreen />} />
    <Route path="security/clients/:clientId" element={<SecurityClientScreen />} />
    <Route path="security/audit" element={<OpsAuditScreen />} />
    <Route path="security/lockdown" element={<SecurityLockdownScreen />} />
    <Route path="requests" element={<Redirect to="/ops/build/issues" />} />
    {/* §1.124 back office work */}
    <Route path="build" element={<BuildSection />} />
    <Route path="build/:tab" element={<BuildSection />} />
    <Route path="issues/new" element={<NewIssue />} />
    <Route path="issues/:id" element={<IssuePage />} />
    <Route path="enhancements/:id" element={<EnhancementPage />} />
    <Route path="sales" element={<SalesScreen />} />
    <Route path="sales/:tab" element={<SalesScreen />} />
    <Route path="deals/:id" element={<DealScreen />} />
    <Route path="call" element={<YourCallScreen />} />
    <Route path="autopilot" element={<AutopilotScreen />} />
    <Route path="autopilot/:flow" element={<AutopilotScreen />} />
    {/* Packs (P-1): switch a business area on per client, and a client's pack reports */}
    <Route path="packs" element={<OpsPacksScreen />} />
    {/* §1.73: the Marketing area (docs/marketing-plan.md §4.7, §11): the entry opens our own
        client with the pack on; each of a client's marketing pages is one line. */}
    <Route path="marketing" element={<MarketingEntryScreen />} />
    <Route
      path="clients/:clientId/marketing"
      element={<Redirect to="/ops/clients/:clientId/marketing/overview" />}
    />
    <Route path="clients/:clientId/marketing/overview" element={<MarketingOverviewScreen />} />
    <Route path="clients/:clientId/marketing/pages" element={<MarketingPagesScreen />} />
    <Route
      path="clients/:clientId/marketing/pages/detail"
      element={<MarketingPageDetailScreen />}
    />
    <Route path="clients/:clientId/marketing/sources" element={<MarketingSourcesScreen />} />
    <Route path="clients/:clientId/marketing/journeys" element={<MarketingJourneysScreen />} />
    <Route path="clients/:clientId/marketing/audience" element={<MarketingAudienceScreen />} />
    <Route path="clients/:clientId/marketing/visits" element={<MarketingVisitsScreen />} />
    <Route path="clients/:clientId/marketing/visits/:visit" element={<MarketingVisitScreen />} />
    <Route path="clients/:clientId/marketing/search" element={<MarketingSearchScreen />} />
    <Route path="clients/:clientId/marketing/content" element={<MarketingContentScreen />} />
    <Route
      path="clients/:clientId/marketing/content/:pageId"
      element={<MarketingContentPageScreen />}
    />
    <Route path="clients/:clientId/marketing/claims" element={<MarketingClaimsScreen />} />
    <Route path="clients/:clientId/marketing/reports" element={<MarketingReportsScreen />} />
    <Route path="clients/:clientId/marketing/reports/:id" element={<MarketingReportScreen />} />
    <Route path="clients/:clientId/marketing/forum" element={<MarketingForumScreen />} />
    <Route path="clients/:clientId/marketing/sites" element={<MarketingSitesScreen />} />
    {/* M50: the client page's pack links name the portal's reports; each opens its page here. */}
    <Route
      path="clients/:clientId/reports/marketing/overview"
      element={<Redirect to="/ops/clients/:clientId/marketing/overview" />}
    />
    <Route
      path="clients/:clientId/reports/marketing/search"
      element={<Redirect to="/ops/clients/:clientId/marketing/search" />}
    />
    <Route
      path="clients/:clientId/reports/marketing/weekly-report"
      element={<Redirect to="/ops/clients/:clientId/marketing/reports" />}
    />
    {/* ARCHITECTURE §15 screens not built yet */}
    <Route path="settings" element={<Placeholder title="Settings" />} />

    {/* An address a provider sends the browser back to: it never moves. */}
    <Route path="connections/:connector/callback" element={<OpsOAuthCallbackScreen />} />
    {/* §1.120: the link Claude gives an operator to approve its connection; it never moves. */}
    <Route path="connect-claude/:code" element={<ConnectClaudeScreen />} />

    {/* Old addresses → their new homes */}
    <Route path="templates" element={<Redirect to="/ops/lab" />} />
    <Route path="skills" element={<Redirect to="/ops/library/skills" />} />
    <Route path="connectors" element={<Redirect to="/ops/library/connectors" />} />
    <Route path="browser-sites" element={<Redirect to="/ops/library/browser-sites" />} />
    <Route
      path="clients/:clientId/data"
      element={<Redirect to="/ops/clients/:clientId/documents" />}
    />
    <Route
      path="clients/:clientId/setup"
      element={<Redirect to="/ops/clients/:clientId/progress" />}
    />
    {/* §1.162: the Packs tab is the Areas tab now. */}
    <Route
      path="clients/:clientId/packs"
      element={<Redirect to="/ops/clients/:clientId/areas" />}
    />
    <Route
      path="clients/:clientId/exports"
      element={<Redirect to="/ops/clients/:clientId/settings/exports" />}
    />
  </>
);
