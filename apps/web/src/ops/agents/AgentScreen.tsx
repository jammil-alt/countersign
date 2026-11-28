// One agent page for templates and client agents (docs/ui-plan.md "Agent page (back office)", in
// the style of the prototype's `#O6-Builder` agent bar): the agent's bar with its versions, which
// agent it is (a template, or whose copy of which template), Test run and Publish, then five tabs
// (the owner's review): Overview, Workflow (its triggers first, then the builder), Runs, Versions
// (a client agent's run status and go-live stage, its history, and the test bench: test before you
// publish) and Settings, split into Access (applies at once, logged) and Definition (a new draft
// version). The old Triggers and Tests addresses open their new homes. `/revise` asks the Builder
// for a new draft. `?version=N` shows an older version on the bundle tabs.
import type { AgentBundle } from "@countersign/core";
import type { ReactNode } from "react";
import { lazy, Suspense, useState } from "react";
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
  Loading,
  SectionLabel,
  Tabs,
} from "../../ui/primitives";
import { RequestAction } from "../../ui/RequestAction";
import { Skeleton, SkeletonBlock, SkeletonCard, SkeletonLine } from "../../ui/skeleton";
import { StatusChip } from "../../ui/status";
import type { Member } from "../builder/Inspector";
import { BuildView } from "../builds/BuildView";
import { StepsBuildBar } from "../builds/PublishBar";
import { labPath } from "../lab/back";
import { AssignToClient, TurnOnInSandbox } from "../lab/TemplateParts";
import { OPS_PATHS } from "../paths";
import { TriggersPanel } from "../triggers/TriggersScreen";
import { liveAndDraft, parseBundle, versionBadges } from "../versions";
import { stepCountWords, workflowStats } from "../workflow/describe";
import { ReviseTab } from "./BuilderParts";
import { DefinitionEditor, type SaveResult } from "./DefinitionEditor";
import { canDiscard, DiscardButton, DiscardedNotice } from "./DiscardDraft";
import { AgentLineage, agentKindBadge } from "./Lineage";
import { OperationPanel, ServicePanel } from "./OperationPanel";
import { LatestRuns, OverviewTab } from "./OverviewTab";
import { PricePanel } from "./PricePanel";
import { type Prefetch, prefetchWorkflowTab, useIntent } from "./prefetch";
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

/** The page's tabs; the Workflow tab opens the builder on `workflow` (its first workflow). */
function AgentTabs({
  base,
  keep,
  workflow,
  versions,
  workflowActive,
  stepsActive = false,
  build = false,
  agentId,
  isClient = false,
}: {
  base: string;
  keep: string;
  workflow: string | null;
  versions: number | null;
  workflowActive: boolean;
  /** docs/plan.md §1.108: the Steps tab is open (the builder's list view). */
  stepsActive?: boolean;
  /** The agent has an open build: its Build tab comes first. */
  build?: boolean;
  /** Known: hovering or focusing a tab fetches that tab's own data (1.5, 1.6). */
  agentId?: string | undefined;
  /** A client agent; a template's Runs and Versions tabs prefetch nothing. */
  isClient?: boolean;
}) {
  const intent = useIntent();
  // The tabs are shared links (ui/primitives' `Tabs`): which one the pointer or focus is on is
  // read from the link's address, one prefetch per tab.
  const onIntent = (target: EventTarget | null) => {
    if (!agentId || !(target instanceof Element)) return null;
    const href = target.closest("a")?.getAttribute("href") ?? "";
    const tab = href.slice(base.length).split(/[/?]/)[1] ?? "";
    // A template has no runs, activation or go-live stage: its Runs and Versions tabs ask none.
    if (!isClient && (tab === "runs" || tab === "versions")) return null;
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
          ...(build ? [{ to: `${base}/build`, label: "Build" }] : []),
          { to: `${base}${keep}`, label: "Overview", end: true },
          {
            to: workflow ? `${base}/workflows/${workflow}` : `${base}/workflow`,
            label: "Workflow",
            active: workflowActive || stepsActive,
          },
          // DECISION (owner, 2026-11-22, staging feedback: "Steps is basically just the list view
          // below… let's get rid of this up here"): no Steps tab. The builder's own Chart and List
          // switch shows the steps as a list; `/steps/:workflow` still opens it that way, with the
          // Workflow tab lit.
          // docs/builder-plan.md §5 (B3): the agent's manual.
          { to: `${base}/manual${keep}`, label: "Manual" },
          { to: `${base}/runs${keep}`, label: "Runs" },
          // R4: a client agent's report.
          ...(isClient ? [{ to: `${base}/report`, label: "Report" }] : []),
          // docs/agent-assurance-plan.md §5: a client agent's architecture and security checks.
          ...(isClient ? [{ to: `${base}/security${keep}`, label: "Security" }] : []),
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
  workflow: prefetchWorkflowTab,
  workflows: prefetchWorkflowTab,
  runs: (p, id) => p(apiRoutes.opsRuns, { query: { agent: id, limit: 50 } }),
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
      isClient={summary?.kind === "client"}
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
        <Card>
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
  const agent = useApi(apiRoutes.opsAgent, { params: { id: agentId } });
  // The agent's open build, if it has one: the Build tab shows it.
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
  const tabs = (
    <AgentTabs
      base={base}
      keep={keep}
      workflow={builderStart}
      versions={versions.length}
      workflowActive={canvas !== null || workflowTab !== null}
      stepsActive={stepsTab !== null}
      build={openBuild !== null}
      agentId={view.id}
      isClient={view.kind === "client"}
    />
  );
  const lineage = (
    <AgentLineage view={view} detail={data} clientName={clientName} template={template} />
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
            build={openBuild}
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
              {openBuild ? <StepsBuildBar key={latest.id} build={openBuild} /> : null}
              <TriggersPanel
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
        build={openBuild}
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
        {shown && shown.id !== live?.id ? (
          <p className="mb-4 text-sm text-ink-muted" data-testid="agent-shown-version">
            Showing v{shown.version} ({shown.status}).
          </p>
        ) : null}
        <Routes>
          <Route
            index
            element={
              blocked ??
              (bundle ? (
                <OverviewTab
                  agent={view}
                  bundle={bundle}
                  base={base}
                  skills={skills}
                  known={data.names}
                />
              ) : null)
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
          {/* docs/plan.md §1.108: the Steps tab opens on the first workflow; the Build tab shows the
              agent's open build. */}
          <Route path="steps" element={<Navigate to={`${base}/steps/${builderStart}`} replace />} />
          <Route
            path="build"
            element={
              openBuild ? (
                <BuildView id={openBuild.id} embedded />
              ) : builds.loading ? (
                <Loading />
              ) : (
                <EmptyState>
                  This agent has no open build.{" "}
                  <Link to="/ops/lab?tab=drafts">See every build in the Agent lab</Link>.
                </EmptyState>
              )
            }
          />
          {/* docs/builder-plan.md §5 (B3): the manual of the version shown, with its notes. */}
          <Route
            path="manual"
            element={
              <Suspense fallback={<Loading />}>
                <OpsManualTab agentId={view.id} version={shown?.version ?? null} />
              </Suspense>
            }
          />
          {/* docs/agent-assurance-plan.md §5: the architecture and every check, with its evidence. */}
          <Route
            path="security"
            element={
              <Suspense fallback={<Loading />}>
                <SecurityTab agentId={view.id} />
              </Suspense>
            }
          />
          {/* R4 (docs/plan.md §1.214): a client agent's report. */}
          <Route
            path="report"
            element={
              isClient ? (
                <Suspense fallback={<Loading />}>
                  <ReportTab agentId={view.id} />
                </Suspense>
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
            path="runs"
            element={
              isClient ? (
                <LatestRuns agentId={view.id} limit={50} />
              ) : (
                <EmptyState>
                  Templates don't run for clients. Their test runs belong to their test copy in the
                  Sandbox client.
                </EmptyState>
              )
            }
          />
          {/* People moved into Settings; the old tab's address still opens it. */}
          <Route path="people" element={<Navigate to={`${base}/settings`} replace />} />
          <Route
            path="versions"
            element={
              <div className="flex flex-col gap-6">
                {isClient ? (
                  <OperationPanel
                    agent={view}
                    live={live}
                    liveBundle={liveBundle}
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
                  tests={
                    <TestsTab agent={view} detail={data} liveBundle={liveBundle} base={base} />
                  }
                />
              </div>
            }
          />
          {/* Tests moved into Versions (test before you publish); the old address opens it. */}
          <Route path="tests" element={<Navigate to={`${base}/versions${keep}`} replace />} />
          {["settings", "settings/:part"].map((path) => (
            <Route
              key={path}
              path={path}
              element={
                <SettingsTab
                  agent={view}
                  base={base}
                  detail={data}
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

/** Back to the build an agent is being made in. */
function BackToBuild({ build }: { build: { id: string; title: string } }) {
  return (
    <Link to={OPS_PATHS.build(build.id)} className="ui-back" data-testid="agent-back-build">
      <Icon name="arrow" size={14} className="rotate-180" />
      Back to the build: {build.title}
    </Link>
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
  build = null,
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
  /** The agent's open build: while it is being built, back goes to its build. */
  build?: { id: string; title: string } | null;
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
    bundle && bundle.definition.skills.length > 0
      ? plural(bundle.definition.skills.length, "skill")
      : null,
  ].filter(Boolean);
  const client = view.kind === "client" && view.tenantId ? view.tenantId : null;
  return (
    <div className="flex flex-col gap-3">
      {/* Back to where this agent is worked on: its open build while it has one (owner,
          2026-11-16: the build's draft opened an agent page that led back to the lab), else the
          list it came from, the lab's view as left or its client's agents. */}
      {build ? (
        <BackToBuild build={build} />
      ) : (
        <Link
          to={client ? `${OPS_PATHS.client(client)}/agents` : labPath()}
          className="ui-back"
          data-testid="agent-back"
        >
          <Icon name="arrow" size={14} className="rotate-180" />
          {client ? `All ${clientName ?? "client"} agents` : "All agents"}
        </Link>
      )}
      <Card testId="agent-bar">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 px-6 pt-5 pb-1">
          <div className="flex min-w-0 items-start gap-4">
            <AgentBadge name={title} seed={view.id} size="lg" />
            <div className="min-w-0">
              {/* Where it is (its client, or the lab) and the switcher to the client's others. */}
              <div className="ui-crumbs mb-1.5" data-testid="agent-bar-crumbs">
                <p className="eyebrow text-ink-muted">
                  {view.kind === "client" && view.tenantId ? (
                    <Link to={OPS_PATHS.client(view.tenantId)} className="hover:underline">
                      {clientName ?? "Client"}
                    </Link>
                  ) : (
                    <Link to={OPS_PATHS.lab} className="hover:underline">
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
            </div>
          </div>
          {actions}
        </div>
        <div className="overflow-x-auto px-6 [&>nav]:border-b-0">{children}</div>
      </Card>
    </div>
  );
}

/** Discard, revise with the Builder, Test run and Publish the newest draft. */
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
  /** The workflow the step builder opens first (the Turn on sheet's Try it goes there). */
  workflow: string;
  onChanged(): void;
  onDiscarded(): void;
}) {
  const action = useAction();
  const [published, setPublished] = useState<number | null>(null);
  const { live, draft } = liveAndDraft(view, detail.versions);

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

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {canDiscard(view) ? <DiscardButton agent={view} onDiscarded={onDiscarded} /> : null}
        {canRevise && !view.testCopy && view.status === "active" ? (
          <Link
            to={`${base}/revise`}
            className={buttonClass("ghost", undefined, "sm")}
            data-testid="agent-revise"
          >
            Revise with the Builder
          </Link>
        ) : null}
        <Link
          to={`${base}/versions#tests`}
          className={buttonClass("secondary", undefined, "sm")}
          data-testid="agent-test-run"
        >
          Test run
        </Link>
        {view.kind === "template" && live && view.status === "active" ? (
          <>
            <TurnOnInSandbox templateId={view.id} base={base} workflow={workflow} />
            <AssignToClient templateId={view.id} version={live.version} />
          </>
        ) : null}
        {/* Staging feedback (2026-11-28): every button on one line. Request an action is a
            button there; open (its form) or sent, it takes a row of its own below them. */}
        <div className="text-left [&:not(:has(>button))]:order-last [&:not(:has(>button))]:basis-full [&:not(:has(>button))]:max-w-md">
          <RequestAction
            as="operator"
            // A template has no client; its request carries only the words.
            {...(view.kind === "client" && view.tenantId
              ? { agentId: view.id, clientId: view.tenantId }
              : {})}
            testId="agent-request-action"
          />
        </div>
        {/* Only a draft newer than the live version publishes; a live version says Live. */}
        {draft && draft.id !== live?.id && view.status === "active" ? (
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
      </div>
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

type SettingsPart = "access" | "definition";

/**
 * Settings in two clearly different parts (the owner's review): Access applies at once and is
 * logged (a client agent's service, connections, grants, human release, people and channels, and
 * its price); Definition makes a new draft version (identity, instructions, skills, permissions,
 * budgets). A template has no access of its own: its part is its price.
 */
function SettingsTab({
  agent,
  base,
  detail,
  skills,
  connections,
  onChanged,
}: {
  agent: AgentSummary;
  base: string;
  detail: AgentDetail;
  skills: ApiState<ResponseOf<typeof apiRoutes.opsAgentSkills>>;
  connections: readonly Connection[];
  onChanged(): void;
}) {
  const navigate = useNavigate();
  const { part: param } = useParams();
  const isClient = agent.kind === "client";
  const showPrice = !agent.testCopy && agent.status === "active";
  const hasAccess = isClient || showPrice;
  const part: SettingsPart =
    param === "definition" || !hasAccess
      ? "definition"
      : param === "access"
        ? "access"
        : isClient
          ? "access"
          : "definition";
  const parts: { id: SettingsPart; label: string }[] = hasAccess
    ? [
        { id: "access", label: isClient ? "Access" : "Price" },
        { id: "definition", label: "Definition" },
      ]
    : [];

  return (
    <div className="flex flex-col gap-5">
      {parts.length > 1 ? (
        <div className="ds-seg self-start" data-testid="agent-settings-parts">
          {parts.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={part === p.id}
              data-testid={`agent-settings-${p.id}`}
              onClick={() => navigate(`${base}/settings/${p.id}`)}
            >
              {p.label}
            </button>
          ))}
        </div>
      ) : null}
      {part === "access" ? (
        <AccessPart
          agent={agent}
          connections={connections}
          showPrice={showPrice}
          onChanged={onChanged}
        />
      ) : (
        <DefinitionPart agent={agent} detail={detail} skills={skills} onChanged={onChanged} />
      )}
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
  showPrice,
  onChanged,
}: {
  agent: AgentSummary;
  connections: readonly Connection[];
  showPrice: boolean;
  onChanged(): void;
}) {
  const isClient = agent.kind === "client";
  return (
    <div className="flex flex-col gap-6" data-testid="agent-settings-access-part">
      <PartHeader title={isClient ? "Access" : "Price"}>
        Applies at once, with no new version. Every change is logged.
      </PartHeader>
      {isClient ? (
        <ServicePanel agent={agent} connections={connections} onChanged={onChanged} />
      ) : null}

      {isClient ? (
        <Card title="People and channels" testId="agent-people" pad>
          <p className="mb-4 text-sm text-ink-muted">
            Who this agent reaches for each of its roles, and how. The client's admin can change
            these too; consent and opt-outs stay with each contact.
          </p>
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_380px]">
            <OpsPeopleSection agentId={agent.id} />
            <OpsChannelsSection agentId={agent.id} />
          </div>
        </Card>
      ) : null}

      {showPrice ? <PricePanel agent={agent} /> : null}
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
        <Card className="p-5">
          <Loading label="Loading skills…" />
        </Card>
      ) : null}
    </div>
  );
}
