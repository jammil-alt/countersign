// One agent page for templates and client agents (docs/ui-plan.md "Agent page (back office)"). The
// owner's redesign (2026-11-29, staging feedback: "the build and the overview are not all that
// relevant… the runs are"), agreed as a mockup before it was built: the agent's bar with its actions
// on one line (Try it, Edit workflow, Publish, and the rest under More), then five tabs for a client
// agent: Runs (where it opens: its figures, what needs someone, its working parts and its runs),
// Workflow (its triggers first, then the builder, with Try it as it was), Tests, Versions (its
// go-live stage and history) and Settings (About, Manual and Security to read; Access, People and
// channels and Price that apply at once; Definition, a new draft version). A template has no runs:
// it opens on Workflow. The old Build, Overview, Manual, Security, Report and Runs addresses open
// their new homes (the full report stays at /report, linked from Runs). `/revise` asks the Builder
// for a new draft. `?version=N` shows an older version on the bundle tabs.
import { type AgentBundle, isPlatformAgent } from "@countersign/core";
import type { ReactNode } from "react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  Link,
  Navigate,
  Route,
  Routes,
  useMatch,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { agentStage, agentStatusLine } from "../../agents/status";
import type { ResponseOf } from "../../api/client";
import { type AgentSummary, apiRoutes, type VersionDetail } from "../../api/routes";
import { type ApiState, useApi } from "../../api/useApi";
import { OpsChannelsSection, OpsPeopleSection } from "../../people/PeoplePanel";
import { HeaderSwitcher } from "../../shell/HeaderSwitcher";
import { AgentBadge } from "../../ui/badges";
import { Icon } from "../../ui/icons";
import {
  Badge,
  Button,
  buttonClass,
  Card,
  EmptyState,
  ErrorNotice,
  IdCopy,
  Loading,
  SectionLabel,
  Tabs,
} from "../../ui/primitives";
import { RequestAction } from "../../ui/RequestAction";
import { Skeleton, SkeletonBlock, SkeletonCard, SkeletonLine } from "../../ui/skeleton";
import { StatusChip } from "../../ui/status";
import type { Member } from "../builder/Inspector";
import { StepsBuildBar } from "../builds/PublishBar";
import { labPath } from "../lab/back";
import { AssignToClient, TurnOnInSandbox } from "../lab/TemplateParts";
import { OPS_PATHS } from "../paths";
import { TriggersPanel } from "../triggers/TriggersScreen";
import { liveAndDraft, parseBundle, versionBadges } from "../versions";
import { stepCountWords, workflowStats } from "../workflow/describe";
import { AreaPart } from "./AreaPart";
import { ReviseTab } from "./BuilderParts";
import { DefinitionEditor, type SaveResult } from "./DefinitionEditor";
import { canDiscard, DiscardButton, DiscardedNotice } from "./DiscardDraft";
import { currentBuild, GetItLiveLine, GetItLiveTab, opensOnGetItLive } from "./GetItLiveTab";
import { AgentLineage, agentKindBadge } from "./Lineage";
import { OperationPanel, ServicePanel } from "./OperationPanel";
import { OverviewTab } from "./OverviewTab";
import { PricePanel } from "./PricePanel";
import { type Prefetch, prefetchWorkflowTab, useIntent } from "./prefetch";
import { ReportTemplatesPart } from "./ReportTemplatesPart";
import { RunsTab } from "./RunsTab";
import { SendUp } from "./SendUp";
import { TestsTab } from "./TestsTab";
import { detailMessages, errorText, Notice, notifyAgentsChanged, plural, useAction } from "./ui";
import { VersionsTab } from "./VersionsTab";

type Connection = ResponseOf<typeof apiRoutes.opsClient>["connections"][number];
export type AgentDetail = ResponseOf<typeof apiRoutes.opsAgent>;

// The builder (with drag and drop) is its own chunk inside /ops, fetched when a workflow opens.
const StepsBuilder = lazy(() => import("../builder/steps/StepsBuilder"));
// F6: an older version's workflow as the chart, read only (with the builder's drag-and-drop code,
// so fetched only when one is opened).
const ReadOnlyFlow = lazy(() => import("../flow/ReadOnlyFlow"));
// B3: the Manual tab is its own chunk (with its route's schema), fetched when it opens.
const OpsManualTab = lazy(() => import("./ManualTab").then((m) => ({ default: m.OpsManualTab })));
// R4 (docs/plan.md §1.214): a client agent's report, its own chunk with its route's schema.
const ReportTab = lazy(() => import("./ReportTab").then((m) => ({ default: m.ReportTab })));
const SecurityTab = lazy(() => import("./SecurityTab").then((m) => ({ default: m.SecurityTab })));
// docs/sop-plan.md §2: a client agent's SOP, as its client reads it; its own chunk.
const SopTab = lazy(() => import("./SopTab").then((m) => ({ default: m.SopTab })));
// §1.253: the Autonomy tab and What if are their own chunks.
const AutonomyTab = lazy(() => import("./AutonomyTab").then((m) => ({ default: m.AutonomyTab })));
const WhatIfSheet = lazy(() => import("./WhatIfSheet").then((m) => ({ default: m.WhatIfSheet })));

/** The page's tabs; the Workflow tab opens the builder on `workflow` (its first workflow). */
function AgentTabs({
  base,
  keep,
  workflow,
  versions,
  workflowActive,
  stepsActive = false,
  agentId,
  isClient = false,
  getLive = null,
}: {
  base: string;
  keep: string;
  workflow: string | null;
  versions: number | null;
  workflowActive: boolean;
  /** docs/plan.md §1.108: the Steps tab is open (the builder's list view). */
  stepsActive?: boolean;
  /** Known: hovering or focusing a tab fetches that tab's own data (1.5, 1.6). */
  agentId?: string | undefined;
  /** A client agent; a template's Runs and Versions tabs prefetch nothing. */
  isClient?: boolean;
  /**
   * AS1: a client agent's Get it live list. `opens`: the page opens on it (until the agent is
   * live), so it is the page's own address and Runs moves to `/runs`. Null: no such tab.
   */
  getLive?: { opens: boolean } | null;
}) {
  const intent = useIntent();
  // The tabs are shared links (ui/primitives' `Tabs`): which one the pointer or focus is on is
  // read from the link's address, one prefetch per tab.
  const onIntent = (target: EventTarget | null) => {
    if (!agentId || !(target instanceof Element)) return null;
    const href = target.closest("a")?.getAttribute("href") ?? "";
    const tab = href.slice(base.length).split(/[/?]/)[1] ?? "";
    // A template has no runs, activation or go-live stage: it has no Runs tab, and Versions asks none.
    if (!isClient && (tab === "" || tab === "versions")) return null;
    const run = TAB_PREFETCH[tab];
    return run ? intent(`${agentId}:${tab}`, (p) => run(p, agentId)) : null;
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the links inside are the controls; this only listens.
    <div
      onPointerOver={(e) => onIntent(e.target)?.onPointerEnter(e)}
      onFocus={(e) => onIntent(e.target)?.onFocus(e)}
    >
      <Tabs
        items={[
          // Owner, 2026-11-29: a client agent opens on its runs; a template, which never runs for a
          // client, on its workflow. The Build tab became a banner on Runs, Overview became
          // Settings' About, Manual and Security moved into Settings, and Report's figures lead Runs.
          // AS1 (docs/agent-setup-plan.md §4.2): a client agent opens on its Get it live list
          // until it is live; Runs takes over after.
          ...(getLive?.opens ? [{ to: `${base}${keep}`, label: "Get it live", end: true }] : []),
          ...(isClient
            ? [
                getLive?.opens
                  ? { to: `${base}/runs${keep}`, label: "Runs" }
                  : { to: `${base}${keep}`, label: "Runs", end: true },
              ]
            : []),
          {
            to: workflow ? `${base}/workflows/${workflow}` : `${base}/workflow`,
            label: "Workflow",
            active: workflowActive || stepsActive,
          },
          // docs/plan.md §1.253: what waits for a person and what it does on its own, from its
          // first draft to live. A template has no client's people or connections to read.
          ...(isClient ? [{ to: `${base}/autonomy${keep}`, label: "Autonomy" }] : []),
          // DECISION (owner, 2026-11-22, staging feedback: "Steps is basically just the list view
          // below… let's get rid of this up here"): no Steps tab. The builder's own Chart and List
          // switch shows the steps as a list; `/steps/:workflow` still opens it that way, with the
          // Workflow tab lit.
          { to: `${base}/tests${keep}`, label: "Tests" },
          {
            to: `${base}/versions${keep}`,
            label: "Versions",
            ...(versions === null ? {} : { count: versions }),
          },
          { to: `${base}/settings`, label: "Settings" },
        ]}
      />
    </div>
  );
}

/** Each tab's own first calls, fetched on hover or focus of the tab (1.5). */
const TAB_PREFETCH: Record<string, (p: Prefetch, id: string) => void> = {
  // Runs, the page's own address.
  "": (p, id) => p(apiRoutes.opsRuns, { query: { agent: id, limit: 50 } }),
  // Runs, while the page opens on Get it live (AS1).
  runs: (p, id) => p(apiRoutes.opsRuns, { query: { agent: id, limit: 50 } }),
  workflow: prefetchWorkflowTab,
  workflows: prefetchWorkflowTab,
  versions: (p, id) => {
    p(apiRoutes.opsActivation, { params: { id } });
    p(apiRoutes.opsAgentGoLive, { params: { id } });
  },
  settings: (p, id) => p(apiRoutes.opsBuilderCatalog, { params: { id } }, "catalog"),
};

/**
 * The page's frame while the agent loads (the owner's review: pages hung on "Loading…"): the back
 * link, the bar and the tabs at once, so the page doesn't jump when the agent arrives. With the
 * agent's row (the client's list, or the link that was clicked) the bar shows its name, kind and
 * status already (1.4); the versions and the tab's body follow.
 */
export function AgentFrameSkeleton({
  base,
  error,
  tabs = true,
  summary,
  clientName,
}: {
  base: string;
  error?: ReactNode;
  /** False while the page's own address isn't known yet (`/ops/agents/:id`). */
  tabs?: boolean;
  /** The agent's row, when the page has it before the agent itself. */
  summary?: AgentSummary | undefined;
  clientName?: string | undefined;
}) {
  const workflowTab = useMatch(`${base}/workflow`);
  const builder = useMatch(`${base}/workflows/*`);
  const workflowActive = workflowTab !== null || builder !== null;
  const tabRow = tabs ? (
    <AgentTabs
      base={base}
      keep=""
      workflow={null}
      versions={null}
      workflowActive={workflowActive}
      agentId={summary?.id}
      // Before the agent's row is here, its address says whose it is.
      isClient={summary ? summary.kind === "client" : base.startsWith("/ops/clients/")}
    />
  ) : (
    <div className="h-4" />
  );
  const body = error ?? (
    <Skeleton label="Loading the agent…">
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-5">
          <SkeletonCard lines={3} />
          <SkeletonCard lines={2} />
        </div>
        <SkeletonCard lines={4} />
      </div>
    </Skeleton>
  );
  if (summary) {
    return (
      <div className="flex flex-col gap-6" data-testid="agent-skeleton">
        <AgentBar
          view={summary}
          clientName={clientName}
          bundle={null}
          live={null}
          draft={null}
          lineage={null}
          pending
        >
          {tabRow}
        </AgentBar>
        {body}
      </div>
    );
  }
  const clientId = base.match(/^\/ops\/clients\/([^/]+)\/agents\//)?.[1];
  return (
    <div className="flex flex-col gap-6" data-testid="agent-skeleton">
      <div className="flex flex-col gap-3">
        {clientId ? (
          <Link
            to={`${OPS_PATHS.client(clientId)}/agents`}
            className="ui-back"
            data-testid="agent-back"
          >
            <Icon name="arrow" size={14} className="rotate-180" />
            {`All ${clientName ?? "client"} agents`}
          </Link>
        ) : null}
        <Card flush>
          <div className="flex items-start gap-4 px-6 pt-5 pb-1" aria-hidden>
            <span className="ds-avatar ds-avatar--lg bg-surface-subtle" />
            <div className="flex flex-1 flex-col gap-2 pt-1">
              <SkeletonLine size="small" width={120} />
              <SkeletonLine size="heading" width={224} />
              <SkeletonLine size="small" width={320} />
            </div>
          </div>
          <div className="px-6 [&>nav]:border-b-0">{tabRow}</div>
        </Card>
      </div>
      {body}
    </div>
  );
}

export function AgentScreen({
  agentId,
  base,
  clientName,
  connections = [],
  members = [],
  initial,
  summary,
}: {
  agentId: string;
  /** The page's URL: `/ops/clients/<id>/agents/<slug>` or `/ops/templates/<slug>`. */
  base: string;
  /** A client agent's client, for its bar. */
  clientName?: string | undefined;
  /** A client agent's client's connections, for its bindings. */
  connections?: readonly Connection[];
  /** A client agent's client's people, for approvers and assignees. */
  members?: readonly Member[];
  /** The agent as a page that sent here had it already: shown while it is fetched again. */
  initial?: AgentDetail | undefined;
  /** The agent's row (the client's list): the bar while the agent itself loads. */
  summary?: AgentSummary | undefined;
}) {
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const canvas = useMatch(`${base}/workflows/:workflow`);
  // docs/plan.md §1.108: the Steps tab is the builder with its steps as a list.
  const stepsTab = useMatch(`${base}/steps/:workflow`);
  const builder = canvas ?? stepsTab;
  const workflowTab = useMatch(`${base}/workflow`);
  const settingsPart = useMatch(`${base}/settings/:part`);
  const settingsTab = useMatch(`${base}/settings`);
  // The parts that read a version: an older one's workflow, About and the Manual.
  const readsVersion =
    workflowTab !== null ||
    settingsTab !== null ||
    ["about", "manual"].includes(settingsPart?.params.part ?? "");
  const agent = useApi(apiRoutes.opsAgent, { params: { id: agentId } });
  // The agent's open build, if it has one: the Runs tab's banner shows it.
  // §1.124: every build of this agent, from a template or new.
  const builds = useApi(apiRoutes.opsBuilds, {
    query: { agent: agentId, status: "open", path: "all" },
  });
  const openBuild = builds.data?.builds[0] ?? null;
  const data = agent.data ?? (initial?.agent.id === agentId ? initial : undefined);
  const skills = useApi(apiRoutes.opsAgentSkills, { params: { id: agentId } });
  // The Overview's connector names (`useConnectorNames`), asked beside the agent instead of after
  // it: the same key, so the tab joins this request (1.5).
  const overview = useMatch({ path: base, end: true });
  useApi(
    apiRoutes.opsBuilderCatalog,
    overview ? { params: { id: agentId }, life: "catalog" } : null,
  );
  // A client agent's template: its name and versions, for the bar and the Versions tab.
  const templateId = data?.agent.kind === "client" ? data.agent.templateId : null;
  const template = useApi(apiRoutes.opsAgent, templateId ? { params: { id: templateId } } : null);

  // `?version=N` shows an older version; live and latest come with the agent, others are fetched.
  const requestedNumber = Number.parseInt(search.get("version") ?? "", 10);
  const requested = Number.isNaN(requestedNumber)
    ? undefined
    : data?.versions.find((v) => v.version === requestedNumber);
  const inHand = requested
    ? [data?.live, data?.latest].find((d) => d?.id === requested.id)
    : undefined;
  const fetched = useApi(
    apiRoutes.opsAgentVersion,
    requested && !inHand ? { params: { id: agentId, vid: requested.id } } : null,
  );
  if (!data) {
    return (
      <AgentFrameSkeleton
        base={base}
        summary={summary?.id === agentId ? summary : undefined}
        clientName={clientName}
        error={agent.error ? <ErrorNotice error={agent.error} onRetry={agent.reload} /> : undefined}
      />
    );
  }

  const { agent: view, versions } = data;
  const { live, draft } = liveAndDraft(view, versions);
  const shown: VersionDetail | null = requested
    ? (inHand ?? fetched.data?.version ?? null)
    : (data.live ?? data.latest);
  const parsed = shown ? parseBundle(shown) : null;
  const bundle = parsed?.ok ? parsed.bundle : null;
  const liveParsed = data.live ? parseBundle(data.live) : null;
  const liveBundle = liveParsed?.ok ? liveParsed.bundle : null;

  const keep = search.toString() ? `?${search.toString()}` : "";
  const reload = () => {
    agent.reload();
    // A publish here ends the agent's open build (owner, 2026-11-27): its bar goes.
    builds.reload();
    notifyAgentsChanged();
  };

  // What the bundle tabs show when there is no bundle to read.
  const blocked: ReactNode = fetched.error ? (
    <ErrorNotice error={fetched.error} onRetry={fetched.reload} />
  ) : requested && !shown ? (
    <Loading />
  ) : !shown ? (
    <EmptyState>This agent has no versions yet.</EmptyState>
  ) : parsed && !parsed.ok ? (
    <ErrorNotice error={new Error(parsed.message)} />
  ) : null;

  // The builder edits the latest version (draft or live), like the definition editor. R8: every
  // tab reads a version that holds v4 processes too (what the builder saves, and the templates'
  // v4 versions and their forks).
  const latestAnyParsed = data.latest ? parseBundle(data.latest) : null;
  const latestAny = latestAnyParsed?.ok ? latestAnyParsed.bundle : null;
  const builderStart = latestAny?.workflows[0]?.slug ?? "main";
  const isClient = view.kind === "client";
  // AS1: a client's own agent has a Get it live list, and opens on it until it is live.
  const withList = isClient && !view.testCopy;
  const opensOnList = withList && opensOnGetItLive(view);
  // The open build's banner only while the build is this agent's current draft.
  const build = currentBuild(openBuild, view, versions);
  const tabs = (
    <AgentTabs
      base={base}
      keep={keep}
      workflow={builderStart}
      versions={versions.length}
      workflowActive={canvas !== null || workflowTab !== null}
      stepsActive={stepsTab !== null}
      agentId={view.id}
      isClient={view.kind === "client"}
      getLive={withList ? { opens: opensOnList } : null}
    />
  );
  const runsTab = (
    <RunsTab
      agent={view}
      detail={data}
      bundle={liveBundle ?? latestAny}
      base={base}
      build={build}
      connections={connections}
      workflow={builderStart}
    />
  );
  const lineage = (
    <AgentLineage
      view={view}
      detail={data}
      clientName={clientName}
      template={template}
      onChanged={reload}
    />
  );

  if (builder) {
    const latest = data.latest;
    if (!latest || !latestAny) {
      return (
        <div>
          <AgentBar
            view={view}
            clientName={clientName}
            bundle={null}
            live={live}
            draft={draft}
            lineage={lineage}
          >
            {tabs}
          </AgentBar>
          <div className="pt-6">
            {latestAnyParsed && !latestAnyParsed.ok ? (
              <ErrorNotice error={new Error(latestAnyParsed.message)} />
            ) : (
              <EmptyState>This agent has no versions yet.</EmptyState>
            )}
          </div>
        </div>
      );
    }
    return (
      <Suspense
        fallback={
          // The builder's own frame while its chunk loads: the agent, the tabs, the canvas's place.
          <div data-testid="agent-builder-loading">
            <div className="flex min-w-0 items-center gap-3 pb-3">
              <AgentBadge name={view.serviceName ?? view.name} seed={view.id} size="md" />
              <h1 className="type-subheading text-ink">{view.serviceName ?? view.name}</h1>
            </div>
            <div className="overflow-x-auto">{tabs}</div>
            <div className="pt-6">
              <Skeleton label="Opening the workflow builder…">
                <SkeletonBlock height={480} />
              </Skeleton>
            </div>
          </div>
        }
      >
        <StepsBuilder
          // A trigger added above the builder is a new draft the builder didn't make: once the
          // agent has reloaded with it, the builder moves onto it with its unsaved edits carried
          // over (FLOW-6, QA 2026-11-19: it used to open afresh on it, and they were gone).
          key={view.id}
          agent={view}
          from={latest}
          bundle={latestAny}
          workflow={builder.params.workflow ?? builderStart}
          base={base}
          tabs={tabs}
          above={
            // The workflow's first step is how it starts: the agent's triggers, then the canvas.
            <div className="flex flex-col gap-4" data-testid="agent-workflow-top">
              {/* Owner (2026-11-27): the build's one bar, Draft and what holds Publish; read again
                  with each version saved here. */}
              {/* AS1: a client's agent says what holds it in one place, its Get it live list; a
                  template's build keeps its bar. Either only while the build is the current draft. */}
              {withList ? (
                <GetItLiveLine key={latest.id} agentId={view.id} base={base} build={build} />
              ) : build ? (
                <StepsBuildBar key={latest.id} build={build} />
              ) : null}
              <TriggersPanel
                folded
                agent={view}
                latest={latest}
                bundle={latestAny}
                errors={data.latestErrors ?? []}
                onChanged={() => reload()}
              />
            </div>
          }
          members={members}
          onChanged={reload}
          view={stepsTab ? "steps" : "canvas"}
        />
      </Suspense>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <AgentBar
        view={view}
        clientName={clientName}
        bundle={latestAny ?? bundle}
        live={live}
        draft={draft}
        lineage={lineage}
        actions={
          <AgentActions
            view={view}
            base={base}
            detail={data}
            // Wave 3b: the Builder's server sessions draft processes, so any readable version
            // can be revised.
            canRevise={latestAny !== null}
            workflow={builderStart}
            onChanged={reload}
            onDiscarded={() =>
              navigate(view.kind === "template" ? "/ops/lab" : `/ops/clients/${view.tenantId}`)
            }
          />
        }
      >
        {tabs}
      </AgentBar>
      {view.status === "disabled" ? <DiscardedNotice agent={view} onRestored={reload} /> : null}
      <div>
        {/* Only the parts that read a version say which one they show. */}
        {readsVersion && shown && shown.id !== live?.id ? (
          <p className="mb-4 text-sm text-ink-muted" data-testid="agent-shown-version">
            Showing v{shown.version} ({shown.status}).
          </p>
        ) : null}
        <Routes>
          <Route
            index
            element={
              opensOnList ? (
                <GetItLiveTab
                  agentId={view.id}
                  clientId={view.tenantId}
                  base={base}
                  workflow={builderStart}
                  onChanged={reload}
                />
              ) : isClient ? (
                runsTab
              ) : (
                // A template never runs for a client: it opens on its workflow.
                <Navigate to={`${base}/workflows/${builderStart}`} replace />
              )
            }
          />
          <Route
            path="workflow"
            element={
              blocked ??
              (requested && bundle && shown ? (
                // An older version is read, not edited: the builder always opens the latest.
                <WorkflowTab agentId={view.id} bundle={bundle} version={shown} />
              ) : (
                <Navigate to={`${base}/workflows/${builderStart}`} replace />
              ))
            }
          />
          {/* docs/plan.md §1.108: the Steps tab opens on the first workflow. */}
          <Route path="steps" element={<Navigate to={`${base}/steps/${builderStart}`} replace />} />
          {/* The tabs that moved (owner, 2026-11-29): their old addresses open their new homes. */}
          <Route path="build" element={<Navigate to={`${base}${keep}`} replace />} />
          {/* AS1: Runs has its own address while the page opens on Get it live; the list has
              one once the agent is live. */}
          <Route
            path="runs"
            element={opensOnList ? runsTab : <Navigate to={`${base}${keep}`} replace />}
          />
          <Route
            path="live"
            element={
              withList ? (
                <GetItLiveTab
                  agentId={view.id}
                  clientId={view.tenantId}
                  base={base}
                  workflow={builderStart}
                  onChanged={reload}
                />
              ) : (
                <Navigate to={`${base}${keep}`} replace />
              )
            }
          />
          <Route path="overview" element={<Navigate to={`${base}/settings/about`} replace />} />
          <Route
            path="manual"
            element={<Navigate to={`${base}/settings/manual${keep}`} replace />}
          />
          <Route path="security" element={<Navigate to={`${base}/settings/security`} replace />} />
          <Route path="people" element={<Navigate to={`${base}/settings/people`} replace />} />
          <Route path="sop" element={<Navigate to={`${base}/settings/sop`} replace />} />
          {/* R4 (docs/plan.md §1.214): a client agent's full report, linked from Runs. */}
          <Route
            path="report"
            element={
              isClient ? (
                <div className="flex flex-col gap-4">
                  <Link to={`${base}`} className="ui-back" data-testid="agent-report-back">
                    <Icon name="arrow" size={14} className="rotate-180" />
                    Back to Runs
                  </Link>
                  <Suspense fallback={<Loading />}>
                    <ReportTab agentId={view.id} />
                  </Suspense>
                </div>
              ) : (
                <EmptyState>Templates don't run for clients, so they have no report.</EmptyState>
              )
            }
          />
          {/* Triggers moved into the Workflow tab (its first step); the old address opens it. */}
          <Route
            path="triggers"
            element={<Navigate to={`${base}/workflows/${builderStart}`} replace />}
          />
          <Route
            path="revise"
            element={
              <ReviseTab
                agent={view}
                base={base}
                latestVersion={data.latest?.version ?? null}
                onChanged={reload}
              />
            }
          />
          <Route
            path="autonomy"
            element={
              <Suspense fallback={<Loading />}>
                <AutonomyTab
                  agentId={view.id}
                  isClient={isClient}
                  live={live}
                  draft={draft}
                  stepLink={(id) =>
                    `${base}/workflows/${builderStart}#step-${encodeURIComponent(id)}`
                  }
                />
              </Suspense>
            }
          />
          <Route
            path="tests"
            element={
              <TestsTab
                agent={view}
                detail={data}
                base={base}
                tryIt={`${base}/workflows/${builderStart}#try`}
              />
            }
          />
          <Route
            path="versions"
            element={
              <div className="flex flex-col gap-6">
                {isClient ? (
                  // DECISION (owner, 2026-11-29): Try it stays as it is, and the live version's
                  // test run that going live asks for stays here, beside the go-live stage.
                  <OperationPanel
                    agent={view}
                    live={live}
                    liveBundle={liveBundle}
                    listPath={withList ? (opensOnList ? base : `${base}/live`) : undefined}
                    onChanged={reload}
                  />
                ) : null}
                <VersionsTab
                  agent={view}
                  versions={versions}
                  liveId={live?.id ?? null}
                  base={base}
                  update={data.update}
                  template={templateId ? template : null}
                  onChanged={reload}
                />
              </div>
            }
          />
          {["settings", "settings/:part"].map((path) => (
            <Route
              key={path}
              path={path}
              element={
                <SettingsTab
                  agent={view}
                  base={base}
                  detail={data}
                  bundle={bundle}
                  blocked={blocked}
                  shownVersion={shown?.version ?? null}
                  skills={skills}
                  connections={connections}
                  onChanged={reload}
                />
              }
            />
          ))}
        </Routes>
      </div>
    </div>
  );
}

/**
 * The agent's bar (prototype `#O6-Builder`): its tile, name, versions and what kind of agent it is,
 * what it is in one line and which agent it is (template or whose copy), its actions on the right
 * and the tabs underneath.
 */
function AgentBar({
  view,
  clientName,
  bundle,
  live,
  draft,
  lineage,
  actions,
  pending = false,
  children,
}: {
  view: AgentSummary;
  clientName: string | undefined;
  bundle: AgentBundle | null;
  live: { version: number } | null;
  draft: { version: number } | null;
  lineage: ReactNode;
  actions?: ReactNode;
  /** Drawn from the agent's row while the agent loads: its versions aren't known yet. */
  pending?: boolean;
  children: ReactNode;
}) {
  const stats = bundle ? workflowStats(bundle) : null;
  const kind = agentKindBadge(view);
  // A client agent's status (agents/status), never a run's (the owner's decision 1): its stage
  // and the version it runs, "In trial · v4", as Home, the client's Overview and Agents tab say
  // it. Its version is in that chip, so the badges beside it carry only a newer draft; a
  // template (or a test copy) has no stage, and its badges say "Live · v4" as before.
  const withStage = view.kind === "client" && !view.testCopy;
  const stage = withStage ? agentStage(view) : null;
  const badges = withStage
    ? versionBadges(null, draft).filter((b) => b.label !== "No versions" || live === null)
    : versionBadges(live, draft);
  // Fix 1 of the design pass: the title is the name the client knows (the service name); the
  // bundle's own name, where it differs, is in the line under it, the one place it matters.
  const title = view.serviceName ?? view.name;
  const ownName = view.serviceName && view.serviceName !== view.name ? view.name : null;
  const line = [
    ownName ? `Its definition calls it ${ownName}` : null,
    view.role,
    // S4.9: "18 steps in 3 workflows", one labelled count.
    stats ? stepCountWords(stats) : null,
    stats && stats.forks > 0 ? plural(stats.forks, "fork") : null,
    // QA2 LB4: the skills its steps use, as the Library's workflow card counts them.
    stats && stats.skills > 0 ? plural(stats.skills, "skill") : null,
  ].filter(Boolean);
  const client = view.kind === "client" && view.tenantId ? view.tenantId : null;
  return (
    <div className="flex flex-col gap-3">
      {/* Back to the list it came from: the lab's view as left, or its client's agents. Staging,
          2026-11-29: "Back to the build" went to the build, which the Runs tab's banner already
          opens; back now always goes to the list of agents. */}
      <Link
        to={client ? `${OPS_PATHS.client(client)}/agents` : labPath()}
        className="ui-back"
        data-testid="agent-back"
      >
        <Icon name="arrow" size={14} className="rotate-180" />
        {client ? `All ${clientName ?? "client"} agents` : "All agents"}
      </Link>
      <Card flush testId="agent-bar">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-6 pt-5 pb-1">
          <div className="flex min-w-0 items-start gap-4">
            <AgentBadge name={title} seed={view.id} size="lg" />
            <div className="min-w-0">
              {/* Where it is (its client, or the lab) and the switcher to the client's others. */}
              <div className="ui-crumbs mb-1.5" data-testid="agent-bar-crumbs">
                <p className="eyebrow text-ink-muted">
                  {view.kind === "client" && view.tenantId ? (
                    <Link to={OPS_PATHS.client(view.tenantId)} className="ui-link hover:underline">
                      {clientName ?? "Client"}
                    </Link>
                  ) : (
                    <Link to={OPS_PATHS.lab} className="ui-link hover:underline">
                      Agent lab
                    </Link>
                  )}
                </p>
                <HeaderSwitcher />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="type-heading text-ink">{title}</h1>
                <span className="flex flex-wrap gap-1.5" data-testid="agent-version-badges">
                  <Badge tone={kind.tone} testId="agent-kind">
                    {kind.label}
                  </Badge>
                  {pending ? (
                    <SkeletonLine size="small" width={96} />
                  ) : (
                    badges.map((b) => (
                      <Badge key={b.label} tone={b.tone}>
                        {b.label}
                      </Badge>
                    ))
                  )}
                  {view.status === "disabled" ? <Badge tone="neutral">Discarded</Badge> : null}
                </span>
                {stage ? (
                  <StatusChip state={stage.state} testId="agent-bar-status">
                    {agentStatusLine({ stage, version: live?.version })}
                  </StatusChip>
                ) : null}
              </div>
              {line.length > 0 ? (
                <p className="mt-1 text-sm text-ink-muted" data-testid="agent-bar-line">
                  {line.join(" · ")}
                </p>
              ) : null}
              {lineage ? <div className="mt-1">{lineage}</div> : null}
              <div className="mt-1">
                <IdCopy id={view.id} testId="agent-bar-id" />
              </div>
            </div>
          </div>
          {actions}
        </div>
        <div className="overflow-x-auto px-6 [&>nav]:border-b-0">{children}</div>
      </Card>
    </div>
  );
}

/**
 * The agent's actions on one line (owner, 2026-11-29: "put these buttons in one line"): Try it and
 * Edit workflow (the builder, Try it open for the first), Assign to a client on a live template, and
 * Publish the newest draft; the rest under More (Turn on in the Sandbox, Revise with the Builder,
 * Request an action, Discard draft). The old Test run went: Try it is the one way to test, and the
 * live version's test run for going live is on the Versions tab.
 */
function AgentActions({
  view,
  base,
  detail,
  canRevise,
  workflow,
  onChanged,
  onDiscarded,
}: {
  view: AgentSummary;
  base: string;
  detail: AgentDetail;
  canRevise: boolean;
  /** The workflow the step builder opens first. */
  workflow: string;
  onChanged(): void;
  onDiscarded(): void;
}) {
  const action = useAction();
  const [published, setPublished] = useState<number | null>(null);
  const [whatIf, setWhatIf] = useState(false);
  const { live, draft } = liveAndDraft(view, detail.versions);
  const active = view.status === "active";
  const liveTemplate = view.kind === "template" && live !== null && active;

  async function publish() {
    if (!draft) return;
    setPublished(null);
    const res = await action.call(apiRoutes.opsPublish, {
      params: { id: view.id, vid: draft.id },
    });
    if (res.ok) {
      setPublished(draft.version);
      onChanged();
    }
  }

  const more: ReactNode[] = [
    liveTemplate ? (
      <TurnOnInSandbox key="sandbox" templateId={view.id} base={base} workflow={workflow} />
    ) : null,
    canRevise && !view.testCopy && active ? (
      <Link
        key="revise"
        to={`${base}/revise`}
        className={buttonClass("ghost", undefined, "sm")}
        data-testid="agent-revise"
      >
        Revise with the Builder
      </Link>
    ) : null,
    <RequestAction
      key="request"
      as="operator"
      // A template has no client; its request carries only the words.
      {...(view.kind === "client" && view.tenantId
        ? { agentId: view.id, clientId: view.tenantId }
        : {})}
      testId="agent-request-action"
    />,
    // The export refuses platform agents: they exist in both environments.
    !view.testCopy &&
    !isPlatformAgent(
      ((detail.live ?? detail.latest)?.bundle as AgentBundle | undefined) ?? null,
    ) ? (
      <SendUp key="send-up" agent={view} />
    ) : null,
    canDiscard(view) ? (
      <DiscardButton key="discard" agent={view} onDiscarded={onDiscarded} />
    ) : null,
  ].filter(Boolean);

  return (
    <div className="flex flex-col items-end gap-2">
      <span className="flex flex-wrap items-center justify-end gap-2" data-testid="agent-actions">
        <Link
          to={`${base}/workflows/${workflow}#try`}
          className={buttonClass("secondary", undefined, "sm")}
          data-testid="agent-try"
        >
          Try it
        </Link>
        {/* §1.253: what it would do in a scenario, without a run; a client agent's only. */}
        {view.kind === "client" && (live || draft) ? (
          <Button
            variant="secondary"
            size="sm"
            data-testid="agent-what-if"
            aria-haspopup="dialog"
            onClick={() => setWhatIf(true)}
          >
            What if
          </Button>
        ) : null}
        <Link
          to={`${base}/workflows/${workflow}`}
          className={buttonClass("secondary", undefined, "sm")}
          data-testid="agent-edit-workflow"
        >
          Edit workflow
        </Link>
        {liveTemplate ? <AssignToClient templateId={view.id} version={live.version} /> : null}
        {/* Only a draft newer than the live version publishes; a live version says Live. */}
        {draft && draft.id !== live?.id && active ? (
          <Button
            variant="primary"
            size="sm"
            data-testid="agent-publish"
            disabled={action.busy}
            onClick={publish}
          >
            {action.busy ? "Publishing…" : `Publish v${draft.version}`}
          </Button>
        ) : null}
        <MoreActions>{more}</MoreActions>
      </span>
      {whatIf ? (
        <Suspense fallback={null}>
          <WhatIfSheet
            agentId={view.id}
            agentLive={view.stage === "live"}
            live={live}
            draft={draft}
            stepLinks={(id) => `${base}/workflows/${workflow}#step-${encodeURIComponent(id)}`}
            onClose={() => setWhatIf(false)}
          />
        </Suspense>
      ) : null}
      {published !== null ? (
        <Notice tone="positive" testId="agent-publish-done">
          v{published} is live.
          {view.kind === "template" ? " Client agents take it when you merge it into each." : ""}
        </Notice>
      ) : null}
      {action.error ? (
        <Notice tone="warning" testId="agent-publish-error">
          {errorText(action.error)}
          {detailMessages(action.error).length > 0 ? (
            <ul className="mt-2 list-disc pl-5">
              {detailMessages(action.error).map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          ) : null}
        </Notice>
      ) : null}
    </div>
  );
}

/**
 * More: a button that opens a small panel of the agent's other actions. Each keeps its own way of
 * working (a form opens in place, a sheet over the page), so the panel closes on Escape, on a click
 * outside it, or on the button, never on a click inside.
 */
function MoreActions({ children }: { children: ReactNode[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (root.current && e.target instanceof Node && !root.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  if (children.length === 0) return null;
  return (
    <div className="relative" ref={root}>
      <Button
        variant="secondary"
        size="sm"
        aria-label="More actions"
        aria-expanded={open}
        data-testid="agent-more"
        onClick={() => setOpen((x) => !x)}
      >
        <Icon name="more" size={16} />
      </Button>
      {open ? (
        <div
          className="elevation-pop absolute right-0 z-30 mt-2 flex w-80 max-w-[calc(100vw-32px)] flex-col items-start gap-2 rounded-md border border-line bg-surface p-3"
          data-testid="agent-more-panel"
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}

function WorkflowTab({
  agentId,
  bundle,
  version,
}: {
  agentId: string;
  bundle: AgentBundle;
  version: VersionDetail;
}) {
  if (bundle.workflows.length === 0) {
    return <EmptyState>v{version.version} has no workflows.</EmptyState>;
  }
  return (
    <div className="flex flex-col gap-8">
      <p className="text-sm text-ink-muted">
        Steps run top to bottom; a decision takes the first path whose rules match, then goes on
        after it unless that path stops. This is v{version.version} as it was saved; the workflow
        builder edits the latest version.
      </p>
      {bundle.workflows.map((w) => (
        <section key={w.slug} data-testid={`workflow-${w.slug}`}>
          <SectionLabel>
            {w.name}
            {w.enabled ? "" : " · off"}
          </SectionLabel>
          <Suspense
            fallback={
              <Skeleton label="Opening the workflow…">
                <SkeletonBlock height={520} />
              </Skeleton>
            }
          >
            <ReadOnlyFlow agentId={agentId} workflow={w} />
          </Suspense>
        </section>
      ))}
    </div>
  );
}

type SettingsPart =
  | "about"
  | "sop"
  | "manual"
  | "security"
  | "access"
  | "people"
  | "area"
  | "price"
  | "definition"
  | "reports";

/**
 * Settings in three groups, picked from a menu at its side (owner, 2026-11-29): to read (About, the
 * old Overview; a client agent's SOP, as its client reads it; the Manual; Security's checks), what
 * applies at once and is logged (a client agent's Access and People and channels, and the Price),
 * and Definition, which makes a new draft version. A template has no SOP, access, people or
 * security of its own.
 */
function SettingsTab({
  agent,
  base,
  detail,
  bundle,
  blocked,
  shownVersion,
  skills,
  connections,
  onChanged,
}: {
  agent: AgentSummary;
  base: string;
  detail: AgentDetail;
  /** The version shown's bundle, for About. */
  bundle: AgentBundle | null;
  /** What About shows when there is no bundle to read. */
  blocked: ReactNode;
  /** The version shown, for the Manual. */
  shownVersion: number | null;
  skills: ApiState<ResponseOf<typeof apiRoutes.opsAgentSkills>>;
  connections: readonly Connection[];
  onChanged(): void;
}) {
  const { part: param } = useParams();
  const [search] = useSearchParams();
  const keep = search.toString() ? `?${search.toString()}` : "";
  const isClient = agent.kind === "client";
  const showPrice = !agent.testCopy && agent.status === "active";
  type Part = { id: SettingsPart; label: string; hint?: string };
  const groups: { label: string; parts: Part[] }[] = (
    [
      {
        label: "Read",
        parts: [
          { id: "about", label: "About" },
          // Owner, 2026-11-29: the client's SOP, only on an agent in a client's account.
          ...(isClient ? [{ id: "sop" as const, label: "SOP" }] : []),
          { id: "manual", label: "Manual" },
          ...(isClient ? [{ id: "security" as const, label: "Security" }] : []),
        ],
      },
      {
        label: "Applies at once",
        parts: [
          ...(isClient
            ? [
                {
                  id: "access" as const,
                  label: "Access",
                  hint: "Connections, grants, human release",
                },
                { id: "people" as const, label: "People and channels" },
                { id: "area" as const, label: "Business area", hint: "Whose owner watches it" },
              ]
            : []),
          ...(showPrice ? [{ id: "price" as const, label: "Price" }] : []),
        ],
      },
      {
        label: "Makes a new draft",
        parts: [
          {
            id: "definition",
            label: "Definition",
            hint: "Identity, instructions, skills, budgets",
          },
          { id: "reports", label: "Report templates", hint: "Excel and HTML reports it fills" },
        ],
      },
    ] as { label: string; parts: Part[] }[]
  ).filter((g) => g.parts.length > 0);
  const known = groups.flatMap((g) => g.parts.map((p) => p.id));
  const part: SettingsPart = known.includes(param as SettingsPart)
    ? (param as SettingsPart)
    : "about";
  // The version shown travels with the parts that read one.
  const reads = (id: SettingsPart) => id === "about" || id === "manual";

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start" data-testid="agent-settings">
      <nav
        className="flex shrink-0 flex-col gap-0.5 lg:w-60"
        aria-label="Settings"
        data-testid="agent-settings-parts"
      >
        {groups.map((g, i) => (
          <div key={g.label} className="flex flex-col gap-0.5">
            <span className={`eyebrow px-3 pb-1.5 text-ink-muted ${i === 0 ? "pt-1" : "pt-4"}`}>
              {g.label}
            </span>
            {g.parts.map((p) => (
              <Link
                key={p.id}
                to={`${base}/settings/${p.id}${reads(p.id) ? keep : ""}`}
                aria-current={part === p.id ? "page" : undefined}
                data-testid={`agent-settings-${p.id}`}
                className={`rounded-sm px-3 py-2 text-sm font-medium ${
                  part === p.id ? "bg-slate-tint text-slate" : "text-ink-muted hover:text-ink"
                }`}
              >
                {p.label}
                {p.hint ? (
                  <span className="block text-xs font-normal text-ink-muted">{p.hint}</span>
                ) : null}
              </Link>
            ))}
          </div>
        ))}
      </nav>
      <div className="flex min-w-0 flex-1 flex-col gap-6">
        {part === "about" ? (
          (blocked ??
          (bundle ? (
            <OverviewTab
              agent={agent}
              bundle={bundle}
              base={base}
              skills={skills}
              known={detail.names}
            />
          ) : null))
        ) : part === "sop" ? (
          <Suspense fallback={<Loading />}>
            <SopTab agentId={agent.id} />
          </Suspense>
        ) : part === "manual" ? (
          <Suspense fallback={<Loading />}>
            <OpsManualTab agentId={agent.id} version={shownVersion} />
          </Suspense>
        ) : part === "security" ? (
          <Suspense fallback={<Loading />}>
            <SecurityTab agentId={agent.id} />
          </Suspense>
        ) : part === "access" ? (
          <AccessPart agent={agent} connections={connections} onChanged={onChanged} />
        ) : part === "people" ? (
          <PeoplePart agent={agent} />
        ) : part === "area" ? (
          <AreaPart agent={agent} />
        ) : part === "price" ? (
          <div className="flex flex-col gap-6" data-testid="agent-settings-price-part">
            <PartHeader title="Price">
              Applies at once, with no new version. Every change is logged.
            </PartHeader>
            <PricePanel agent={agent} />
          </div>
        ) : part === "reports" ? (
          <ReportTemplatesPart
            agent={agent}
            latest={detail.latest !== null}
            bundle={(() => {
              const parsed = detail.latest ? parseBundle(detail.latest) : null;
              return parsed?.ok ? parsed.bundle : null;
            })()}
            onChanged={onChanged}
          />
        ) : (
          <DefinitionPart agent={agent} detail={detail} skills={skills} onChanged={onChanged} />
        )}
      </div>
    </div>
  );
}

function PartHeader({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="type-subheading text-ink">{title}</h2>
      <p className="mt-1 text-sm text-ink-muted">{children}</p>
    </div>
  );
}

function AccessPart({
  agent,
  connections,
  onChanged,
}: {
  agent: AgentSummary;
  connections: readonly Connection[];
  onChanged(): void;
}) {
  return (
    <div className="flex flex-col gap-6" data-testid="agent-settings-access-part">
      <PartHeader title="Access">
        Applies at once, with no new version. Every change is logged.
      </PartHeader>
      <ServicePanel agent={agent} connections={connections} onChanged={onChanged} />
    </div>
  );
}

function PeoplePart({ agent }: { agent: AgentSummary }) {
  return (
    <div className="flex flex-col gap-6" data-testid="agent-settings-people-part">
      <PartHeader title="People and channels">
        Who this agent reaches for each of its roles, and how. Applies at once. The client's admin
        can change these too; consent and opt-outs stay with each contact.
      </PartHeader>
      <Card testId="agent-people">
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_380px]">
          <OpsPeopleSection agentId={agent.id} />
          <OpsChannelsSection agentId={agent.id} />
        </div>
      </Card>
    </div>
  );
}

function DefinitionPart({
  agent,
  detail,
  skills,
  onChanged,
}: {
  agent: AgentSummary;
  detail: AgentDetail;
  skills: ApiState<ResponseOf<typeof apiRoutes.opsAgentSkills>>;
  onChanged(): void;
}) {
  const [result, setResult] = useState<
    { kind: "saved"; save: SaveResult } | { kind: "no_change"; from: number } | null
  >(null);
  const latest = detail.latest;
  const parsed = latest ? parseBundle(latest) : null;

  return (
    <div className="flex flex-col gap-4" data-testid="agent-settings-definition-part">
      <PartHeader title="Definition">
        Saving makes a new draft version; it takes effect when you publish it.{" "}
        {agent.kind === "template"
          ? "Clients' agents don't change until you merge the new version into each."
          : "Changes this client's agent only; its template is not touched."}{" "}
        Each step's model is set on the step, in the workflow builder.
      </PartHeader>
      {result?.kind === "saved" ? (
        <Notice
          tone={result.save.errors.length ? "warning" : "positive"}
          testId="agent-editor-saved"
        >
          Saved v{result.save.version.version} as a draft.
          {result.save.errors.length ? (
            <>
              {" "}
              Before it can be published:
              <ul className="mt-2 list-disc pl-5">
                {result.save.errors.map((e) => (
                  <li key={`${e.stepId}:${e.field}:${e.code}`}>
                    {e.stepId ? `Step ${e.stepId}: ` : ""}
                    {e.message}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            " Publish it from the bar above."
          )}
        </Notice>
      ) : null}
      {result?.kind === "no_change" ? (
        <Notice tone="neutral" testId="agent-editor-no-change">
          Nothing changed since v{result.from}, so no version was saved.
        </Notice>
      ) : null}
      {!latest ? <EmptyState>This agent has no versions yet.</EmptyState> : null}
      {parsed && !parsed.ok ? <ErrorNotice error={new Error(parsed.message)} /> : null}
      {skills.error ? <ErrorNotice error={skills.error} onRetry={skills.reload} /> : null}
      {latest && parsed?.ok && skills.data ? (
        <DefinitionEditor
          key={latest.id}
          agent={agent}
          from={latest}
          bundle={parsed.bundle}
          skills={skills.data.skills}
          onSaved={(save) => {
            setResult({ kind: "saved", save });
            onChanged();
          }}
          onNoChange={() => setResult({ kind: "no_change", from: latest.version })}
        />
      ) : latest && parsed?.ok && !skills.error ? (
        <Card>
          <Loading label="Loading skills…" />
        </Card>
      ) : null}
    </div>
  );
}
