// `/`: Home (was "The Table"; docs/ui-plan.md C1, Review 1). A short greeting, the week's figures
// (the owner's v1 KPI tiles, design pass: runs done, changes, waiting on you, documents read), then
// each agent and how it stands (name, what it does, state in its colour, the tools it works in,
// its week's runs and changes, its last run in a line), and beside them what needs you: the top of
// the Inbox, the supervisor's findings and, for the client admin, the agent go-live checklist (each
// agent being set up and what it still needs from you). A weekly summary card when a Weekly Table was sent, the
// lead's latest message and the latest work when there is any. Each fact once: what waits on you is
// the gold tile (and the sidebar's badge), not a count on "Needs you" too; empty figures and
// sections are left out. Read from `GET /api/table` (and
// `/api/overview` for the findings, `/api/access` for each agent's tools, `/api/weekly` for the
// summary). Never a bundle, an instruction, a prompt or a cost (invariant 11).
import {
  type ClientSetupLine,
  type PortalAccessView,
  type PortalFinding,
  setupRoutes,
  type TableView,
} from "@countersign/core";
import { type FormEvent, lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { ResponseOf } from "../../api/client";
import { apiRoutes } from "../../api/routes";
import { useApi, useApiClient, useApiStore } from "../../api/useApi";
import type { PlainKey } from "../../i18n/catalog";
import { type I18n, useI18n } from "../../i18n/i18n";
import { itemTitle } from "../../inbox/titles";
import { fullTime, lastRunWords, shortTime } from "../../runs/format";
import { usePoll } from "../../runs/usePoll";
import { useAssignedAgents, useSession } from "../../session/session";
import { ActivityRow } from "../../ui/activity";
import { AgentBadge, PersonBadge } from "../../ui/badges";
import { Clamp } from "../../ui/Clamp";
import { Delta, hasRuns, KpiStrip, Sparkline, StatTile } from "../../ui/figures";
import { Field, TextArea, TextInput } from "../../ui/forms";
import { Icon } from "../../ui/icons";
import { Columns, Loaded, Page, PageGrid, Section } from "../../ui/page";
import {
  Badge,
  Button,
  buttonClass,
  Card,
  CardGo,
  EmptyState,
  ErrorNotice,
  IdCopy,
  PageHeader,
  Tag,
} from "../../ui/primitives";
import { SideSheet } from "../../ui/sheet";
import { Skeleton, SkeletonCard, SkeletonStats } from "../../ui/skeleton";
import { type ChipState, RunningCue, StatusChip } from "../../ui/status";
import { longDay, partOfDay, sameDay, stageWord } from "../agentState";
import { INBOX_COUNT_POLL_MS, useRefreshInboxCount } from "../inboxCount";
import { PORTAL_PATHS } from "../paths";
import { useSloanPanel } from "../SloanPanel";
import { agentChip, runChip, runOpen } from "../status";

const OpenIntakeRedirect = lazy(() =>
  import("./OpenIntakeRedirect").then((m) => ({ default: m.OpenIntakeRedirect })),
);

type Service = TableView["services"][number];
type DeskItem = TableView["desk"]["top"][number];
type SentWeekly = NonNullable<ResponseOf<typeof apiRoutes.portalWeekly>["table"]>;

export const KIND_LABEL: Record<string, PlainKey> = {
  external_action: "inbox.kind.external_action",
  approval: "inbox.kind.approval",
  request: "inbox.kind.request",
  review: "inbox.kind.review",
  extraction_review: "inbox.kind.extraction_review",
  change_request: "inbox.kind.change_request",
};

/** Items whose main action is an approval; the rest are answered or checked in the Inbox. */
export const APPROVED = new Set(["external_action", "approval", "change_request"]);

export function HomeScreen() {
  const i18n = useI18n();
  const { t } = i18n;
  const session = useSession();
  // Every call Home needs starts here, together (docs/audit-plan.md 1.5): the agents and figures,
  // the findings (the frame's own overview, shared), each agent's tools and the weekly summary.
  // Each section waits only for its own answer.
  const table = useApi(apiRoutes.portalTable);
  const overview = useApi(apiRoutes.portalOverview);
  // docs/plan.md §1.122: a client user limited to some agents sees their agents and what waits on
  // them; the business's figures, tools, weekly summary and quick actions are not theirs.
  const limited = useAssignedAgents() !== null;
  // Each agent's tools are the connections it is granted; the cards go without them until this
  // answers, or if it fails.
  const access = useApi(
    apiRoutes.portalAccess,
    limited
      ? null
      : {
          // The vault is never stored (docs/audit-plan.md 1.2).
          cache: "none",
        },
  );
  const weekly = useApi(apiRoutes.portalWeekly, limited ? null : { query: {} });
  usePoll(table.reload, true, INBOX_COUNT_POLL_MS, table.loading);
  const data = table.data;
  // DECISION (lead, speed run): Home does not ask for the Inbox once it has settled (1.6): it
  // would add a call to Home, and no screen's calls may go up (gate 2). Left for the owner; links
  // to the Inbox still ask for it on hover or focus.

  const now = new Date();
  // DECISION (S5.3): the greeting and the date draw at once, in the client's zone from the
  // session (it is known before Home draws), so they never flip from the browser's day to the
  // client's ("Sunday evening", then "Monday morning"). The table's zone is the fallback.
  const tz = session.timezone ?? data?.client.timezone;
  const first = session.user.name?.trim().split(/\s+/)[0];
  const part = partOfDay(now, tz);
  const greeting = first ? t(`table.greeting.${part}`, { name: first }) : t(`table.hello.${part}`);
  // §1.149.2: while an intake is open and no agent is live, Getting started is the client's home.
  // DECISION: asked only once the table shows no live agent, so Home's calls don't go up for
  // anyone with an agent at work (gate 2); the ask loads with OpenIntakeRedirect, out of the
  // first load, and a failed ask leaves Home as it is.
  // DECISION (S6.2): Sloan, the account agent, is live from the day the client is made, so it
  // doesn't count: a new client with only Sloan live is still sent to Getting started.
  const noneLive =
    data !== undefined && !data.services.some((s) => s.stage === "live" && !s.accountAgent);
  const findings = overview.data?.health?.findings ?? [];
  const sent = weekly.data?.table ?? null;
  // AS5: the client admin's way in to an agent being set up, whether or not an intake is open.
  // DECISION: asked only when the table shows an agent being set up (no stage yet, or on the
  // bench) and the person is the client admin, so Home's calls don't go up for anyone else.
  const isAdmin =
    (session.tenants.find((c) => c.id === session.activeTenantId) ?? session.tenants[0])?.role ===
    "client_admin";
  // AS5: the client admin's "<agent> needs N things from you", asked only while an agent is being
  // set up. The table says so (`settingUp`): its services are only agents started (active or
  // paused), so an agent not started yet, the very one being set up, is never among them.
  const settingUp = isAdmin && data?.settingUp === true;
  // The agent go-live checklist under "Needs you" (owner, 2026-11-30: a section there, not the
  // first thing on the page): each agent being set up that needs something from this person.
  const setups = useApi(setupRoutes.portalAgentSetups, settingUp ? {} : null);
  const goLive = settingUp ? (setups.data?.agents ?? []).filter((a) => a.needs > 0) : [];

  return (
    <Page testId="portal-home">
      {noneLive ? (
        <Suspense fallback={null}>
          <OpenIntakeRedirect />
        </Suspense>
      ) : null}
      <PageHeader
        eyebrow={longDay(now, i18n.intl, tz)}
        title={greeting}
        // The week's figures are the strip below: no line repeats them here.
        actions={
          limited ? undefined : (
            <Link
              to={PORTAL_PATHS.upload}
              className={buttonClass("secondary")}
              data-testid="home-add-documents"
            >
              {t("home.addDocuments")}
            </Link>
          )
        }
      />
      {data ? (
        data.services.length > 0 && !limited ? (
          <HomeFigures data={data} />
        ) : null
      ) : table.error ? null : (
        <Skeleton>
          <SkeletonStats count={4} />
        </Skeleton>
      )}
      <PageGrid
        rail={
          data ? (
            <>
              {data.desk.open > 0 || findings.length > 0 || goLive.length > 0 ? (
                <NeedsYou
                  desk={data.desk}
                  findings={findings}
                  goLive={goLive}
                  tz={data.client.timezone}
                  onChange={table.reload}
                />
              ) : null}
              {data.recent.length > 0 ? <Latest recent={data.recent} /> : null}
              {/* v0.19 (§10.15 "Home"): what else we could do, and the quick actions. */}
              {data.ideas.length > 0 ? <Ideas ideas={data.ideas} /> : null}
              {limited ? null : <QuickActions />}
            </>
          ) : table.error ? null : (
            <Skeleton>
              <SkeletonCard lines={4} />
            </Skeleton>
          )
        }
      >
        {data && data.owners.length > 0 ? (
          <Owners owners={data.owners} services={data.services} />
        ) : null}
        <Section title={t("home.agents")} testId="home-agents">
          <Loaded state={table} skeleton={<AgentsSkeleton />}>
            {(d) => <Agents services={d.services} access={access.data} />}
          </Loaded>
        </Section>
        {data?.lead?.message && !limited ? <LeadNote lead={data.lead} /> : null}
        {sent ? <WeeklyCard table={sent} /> : null}
      </PageGrid>
    </Page>
  );
}

/** Two agent cards' worth of shapes, as the agents' grid draws them. */
function AgentsSkeleton() {
  return (
    <Columns count={2}>
      <SkeletonCard lines={4} />
      <SkeletonCard lines={4} />
    </Columns>
  );
}

// ── This week's figures ──────────────────────────────────────────────────────────────────────────

/**
 * The KPI strip (the owner's v1 home): runs done this week with its last 14 days, changes made to
 * your tools, what waits on you (signal) and documents read, each a link to its list. A figure
 * with nothing this week or last is left out (runs always show). Each number appears once on the
 * page: "Needs you" carries no count of its own, and no line under the title repeats them.
 */
function HomeFigures({ data }: { data: TableView }) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const f = data.figures;
  const done = f.runs?.succeeded ?? f.runsDone;
  const changes = f.changes.automatic + f.changes.signed;
  const last = f.lastWeek;
  const days = f.perDay;
  const runs14 = (days ?? []).reduce((n, d) => n + d.runs, 0);
  const delta = (direction: "up" | "down" | "same", by: number) =>
    direction === "same"
      ? t("home.kpi.same")
      : t(direction === "up" ? "home.kpi.up" : "home.kpi.down", { count: by });
  const documents = f.documentsRead;
  return (
    <KpiStrip testId="home-figures">
      <StatTile
        testId="home-kpi-runs"
        to={PORTAL_PATHS.runs}
        label={t("home.kpi.runsDone")}
        value={fmt.number(done)}
        tone={done > 0 ? "positive" : undefined}
        mark={
          hasRuns(days) ? (
            <Sparkline
              days={days}
              label={t("kpi.runsDays", { count: runs14, days: days.length })}
              testId="home-kpi-runs-spark"
            />
          ) : undefined
        }
        note={hasRuns(days) ? t("kpi.runsDays", { count: runs14, days: days.length }) : undefined}
      />
      {changes > 0 || (last?.changes ?? 0) > 0 ? (
        <StatTile
          testId="home-kpi-changes"
          to={PORTAL_PATHS.reports}
          label={t("home.kpi.changes")}
          tone="slate"
          value={fmt.number(changes)}
          mark={last ? <Delta now={changes} before={last.changes} words={delta} /> : undefined}
          note={
            changes > 0
              ? t("home.kpi.changesNote", {
                  automatic: fmt.number(f.changes.automatic),
                  approved: fmt.number(f.changes.signed),
                })
              : undefined
          }
        />
      ) : null}
      {data.desk.open > 0 ? (
        <StatTile
          testId="home-kpi-waiting"
          to={PORTAL_PATHS.inbox}
          label={t("home.kpi.waiting")}
          value={fmt.number(data.desk.open)}
          tone="signal"
          note={t("home.kpi.waitingNote")}
        />
      ) : null}
      {documents !== undefined && (documents > 0 || (last?.documentsRead ?? 0) > 0) ? (
        <StatTile
          testId="home-kpi-documents"
          to={PORTAL_PATHS.upload}
          label={t("home.kpi.documents")}
          tone="slate"
          value={fmt.number(documents)}
          mark={
            last ? <Delta now={documents} before={last.documentsRead} words={delta} /> : undefined
          }
        />
      ) : null}
    </KpiStrip>
  );
}

// ── Your agents ──────────────────────────────────────────────────────────────────────────────────

function Agents({
  services,
  access,
}: {
  services: Service[];
  access: PortalAccessView | undefined;
}) {
  const { t } = useI18n();
  if (services.length === 0) return <EmptyState>{t("overview.noServices")}</EmptyState>;
  return (
    <Columns count={2}>
      {services.map((s) => (
        <AgentCard key={s.id} service={s} tools={toolsOf(s.id, access)} />
      ))}
    </Columns>
  );
}

/** The connections an agent is granted (not revoked), by name. */
function toolsOf(agentId: string, access: PortalAccessView | undefined): string[] {
  if (!access) return [];
  return access.items
    .filter((item) => item.agents.some((a) => a.agentId === agentId && !a.revoked))
    .map((item) => item.name);
}

/**
 * One agent as the owner's v1 home draws it: its name and what it does, its state (and its go-live
 * stage before it is live), the tools it works in, and its last run in one line.
 */
function AgentCard({ service: s, tools }: { service: Service; tools: string[] }) {
  const i18n = useI18n();
  const { t } = i18n;
  const chip = agentChip(s, t);
  const stage = stageWord(s.stage, t);
  const tone = agentAccent(s, chip.state);
  return (
    <Link
      to={PORTAL_PATHS.agent(s.id)}
      data-testid={`portal-service-${s.id}`}
      data-tone={tone}
      className={`ui-cardlink ds-card flex min-w-0 flex-col gap-4 p-6 text-ink no-underline ${
        tone ? "ui-accent" : ""
      } ${chip.state === "setup" ? "border-dashed" : ""}`}
    >
      {/* Staging, 2026-11-30: the name and what it does take the card's width, the state on its
          own row under them, so a long stage ("Waiting for your approval to go live") never
          squeezes the name to a word a line. */}
      <span className="flex items-start gap-3">
        <AgentBadge name={s.name} seed={s.id} />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="type-subheading">{s.name}</span>
          {s.description ? (
            <span className="line-clamp-2 text-sm text-ink-muted">{s.description}</span>
          ) : null}
          <IdCopy id={s.id} plain testId={`home-agent-id-${s.id}`} />
        </span>
        <CardGo />
      </span>
      <span className="flex flex-wrap items-center gap-1.5">
        <StatusChip state={chip.state} testId={`table-agent-state-${s.id}`}>
          {chip.label}
        </StatusChip>
        {stage ? <Tag>{stage}</Tag> : null}
      </span>
      {tools.length > 0 ? (
        <span className="flex flex-wrap gap-1.5" data-testid={`home-agent-tools-${s.id}`}>
          {tools.map((name) => (
            <Tag key={name}>{name}</Tag>
          ))}
        </span>
      ) : null}
      <AgentFigures service={s} />
      <span
        className="border-t border-line pt-3.5 text-sm text-ink-muted"
        data-testid={`table-agent-now-${s.id}`}
      >
        {lastRunLine(s, i18n)}
      </span>
    </Link>
  );
}

/**
 * A card's state colour, beside its chip (brand book): waiting on you in signal, a last run that
 * failed in risk, working or ready and live in positive ("working fine"). Setting up and paused
 * have none: the chip says it.
 */
export function agentAccent(
  s: Pick<Service, "now">,
  state: ChipState,
): "signal" | "risk" | "positive" | undefined {
  if (state === "waiting") return "signal";
  if (state === "setup" || state === "paused") return undefined;
  if (s.now && !runOpen(s.now) && s.now.status === "failed") return "risk";
  return "positive";
}

/**
 * The agent's own figures this week: runs (with its last 14 days) and changes to your tools. Left
 * out until it has run at all in those days or changed something.
 */
function AgentFigures({ service: s }: { service: Service }) {
  const { t, fmt } = useI18n();
  const runs = s.runs?.total ?? s.runsDone;
  const changes = s.changes ?? 0;
  const days = s.perDay;
  if (!hasRuns(days) && runs === 0 && changes === 0) return null;
  const runs14 = (days ?? []).reduce((n, d) => n + d.runs, 0);
  return (
    <span className="ui-figs" data-testid={`home-agent-figures-${s.id}`}>
      <span className="ui-fig">
        <span className="ui-fig__value">{fmt.number(runs)}</span>
        <span className="ui-fig__label">{t("home.card.runsWeek", { count: runs })}</span>
      </span>
      {changes > 0 ? (
        <span className="ui-fig">
          <span className="ui-fig__value">{fmt.number(changes)}</span>
          <span className="ui-fig__label">{t("home.card.changes", { count: changes })}</span>
        </span>
      ) : null}
      {hasRuns(days) ? (
        <span className="ui-figs__spark">
          <Sparkline
            days={days}
            label={t("kpi.runsDays", { count: runs14, days: days.length })}
            testId={`home-agent-spark-${s.id}`}
          />
        </span>
      ) : null}
    </span>
  );
}

/**
 * The card's one line: what it is doing now ("Now: Match items · Step 3 of 6"), since when it
 * waits on you, or its last run ("Last run 7:04 · Done"), with this week's KPIs after it.
 */
export function lastRunLine(s: Service, i18n: I18n): string {
  const { t } = i18n;
  const kpis = s.kpis.slice(0, 2).map((k) => `${k.label}: ${k.value}`);
  const at = (iso: string | null) => (iso ? shortTime(iso, undefined, i18n) : "");
  const now = s.now;
  if (!now) return [t("table.noRunsYet"), ...kpis].join(" · ");
  if (runOpen(now) && now.waitingOnYou) {
    return [t("home.card.waitingSince", { time: at(now.since) }), ...kpis].join(" · ");
  }
  if (runOpen(now)) {
    const step = now.step;
    return [
      step ? t("home.card.now", { step: step.label }) : runChip(now, t).label,
      step ? t("table.stepOf", { index: step.index, total: step.total }) : null,
      ...kpis,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return [
    now.since ? t("home.card.lastRun", { time: at(now.since) }) : t("table.lastRun"),
    runChip(now, t).label,
    ...kpis,
  ].join(" · ");
}

// ── The weekly summary ───────────────────────────────────────────────────────────────────────────

function WeeklyCard({ table }: { table: SentWeekly }) {
  const i18n = useI18n();
  const { t } = i18n;
  const lead = table.noteBy?.name;
  return (
    <Card
      testId="home-weekly"
      title={t("home.weekly.title")}
      meta={t("weekly.weekOf", { date: i18n.fmt.date(`${table.weekStart}T12:00:00Z`) })}
      footer={
        <Link
          to={PORTAL_PATHS.weekly}
          className="ui-link text-sm text-link hover:underline"
          data-testid="home-weekly-open"
        >
          {t("home.weekly.open")}
        </Link>
      }
    >
      {table.note ? (
        <>
          <p className="line-clamp-3 whitespace-pre-line text-ink">{table.note}</p>
          {lead ? (
            <p className="mt-2 text-sm text-ink-muted">{t("weekly.fromLead", { name: lead })}</p>
          ) : null}
        </>
      ) : (
        <p className="text-ink-muted">{t("home.weekly.ready")}</p>
      )}
    </Card>
  );
}

// ── Latest from your agents ──────────────────────────────────────────────────────────────────────

function Latest({ recent }: { recent: TableView["recent"] }) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <Card
      flush
      titleAbove
      testId="table-latest"
      title={t("table.latest")}
      meta={
        <Link to={PORTAL_PATHS.runs} className="ui-link text-sm text-link hover:underline">
          {t("table.seeAllRuns")}
        </Link>
      }
    >
      {recent.slice(0, 5).map((r) => (
        <ActivityRow
          key={`${r.runId}:${r.label}:${r.at ?? ""}`}
          testId={`table-latest-${r.runId}`}
          time={r.at ? shortTime(r.at, undefined, i18n) : ""}
          badge={<AgentBadge name={r.service.name} seed={r.service.id} size="sm" />}
          to={`/runs/${r.runId}`}
        >
          <span className="font-medium">{r.service.name}</span> {r.summary ?? r.label}
        </ActivityRow>
      ))}
    </Card>
  );
}

// ── Needs you: the top of the Inbox and the supervisor's findings ────────────────────────────────

/** "Not now" from Home: back tomorrow at 8:00 on the reader's clock. */
export function tomorrowMorning(now: Date = new Date()): string {
  const d = new Date(now);
  d.setDate(d.getDate() + 1);
  d.setHours(8, 0, 0, 0);
  return d.toISOString();
}

/** The most rows "Needs you" shows on Home; the Inbox has the rest. */
export const NEEDS_YOU_ROWS = 3;

function NeedsYou({
  desk,
  findings,
  goLive,
  tz,
  onChange,
}: {
  desk: TableView["desk"];
  findings: PortalFinding[];
  /** The agents being set up that need something from this person (AS5). */
  goLive: readonly ClientSetupLine[];
  tz: string;
  onChange: () => void;
}) {
  const { t } = useI18n();
  // DECISION (owner, design pass 2): Home shows at most three short rows, the Inbox's top first,
  // then the supervisor's findings in what room is left; the rest is one link to the Inbox.
  // DECISION: "Not now" is reversible and ours alone (1.8): the row goes at once and comes back,
  // with the server's reason, if the snooze is refused. Plain state rather than `useOptimistic`:
  // the row must stay gone after the answer, until the refreshed table no longer lists it.
  const [putOff, setPutOff] = useState<ReadonlySet<string>>(new Set());
  const [refused, setRefused] = useState<unknown>(null);
  // Only items the table still lists are held back: once a refreshed table leaves an item out, it
  // is counted out of `desk.open` by the server, and it is forgotten here, so it shows again if it
  // comes back (a snooze that ended while Home stayed open).
  const hidden = desk.top.filter((item) => putOff.has(item.id));
  const topIds = desk.top.map((item) => item.id).join(",");
  useEffect(() => {
    const listed = new Set(topIds.split(","));
    setPutOff((old) => {
      const kept = [...old].filter((id) => listed.has(id));
      return kept.length === old.size ? old : new Set(kept);
    });
  }, [topIds]);
  const shown = desk.top.filter((item) => !putOff.has(item.id));
  const rows = shown.slice(0, NEEDS_YOU_ROWS);
  const shownFindings = findings.slice(0, NEEDS_YOU_ROWS - rows.length);
  const more = Math.max(0, desk.open - hidden.length - rows.length);
  const putOffItem = (id: string, back: boolean) =>
    setPutOff((old) => {
      const next = new Set(old);
      if (back) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <Card
      flush
      titleAbove
      testId="table-desk"
      title={t("home.needsYou")}
      footer={
        <Link
          to={PORTAL_PATHS.inbox}
          className="ui-link text-sm text-link hover:underline"
          data-testid="home-open-inbox"
        >
          {more > 0 ? t("home.moreInInbox", { count: more }) : t("home.openInbox")}
        </Link>
      }
    >
      {refused ? (
        <div className="ui-card__body">
          <ErrorNotice error={refused} />
        </div>
      ) : null}
      <div className="divide-y divide-line">
        {rows.map((item) => (
          <DeskRow
            key={item.id}
            item={item}
            tz={tz}
            onPutOff={() => {
              setRefused(null);
              putOffItem(item.id, false);
            }}
            onRefused={(e) => {
              putOffItem(item.id, true);
              setRefused(e);
            }}
            onChange={onChange}
          />
        ))}
        {shownFindings.map((f) => (
          <FindingRow key={f.id} finding={f} />
        ))}
      </div>
      {goLive.length > 0 ? <GoLiveChecklist agents={goLive} /> : null}
    </Card>
  );
}

/**
 * "Agent go-live checklist" (docs/agent-setup-plan.md AS5; owner, 2026-11-30): a section of
 * "Needs you", one row per agent being set up with what it still needs from you, each opening
 * "Get <agent> ready".
 */
function GoLiveChecklist({ agents }: { agents: readonly ClientSetupLine[] }) {
  const { t } = useI18n();
  return (
    <section className="border-t border-line" data-testid="home-golive">
      <h4 className="eyebrow px-6 pt-3 text-ink-muted">{t("home.goLive.title")}</h4>
      <div className="divide-y divide-line">
        {agents.map((a) => (
          <div
            key={a.agentId}
            className="ui-accent ui-accent--left flex flex-col gap-2 px-6 py-3"
            data-tone="signal"
            data-testid={`agent-setup-card-${a.agentId}`}
          >
            <p className="font-medium text-ink">{a.name}</p>
            <p className="text-sm text-ink-muted">
              {t("home.goLive.needs", { count: a.needs })}{" "}
              {t("agentSetup.card.minutes", { count: Math.max(1, a.minutes) })}
            </p>
            <span>
              <Link
                to={PORTAL_PATHS.agentSetup(a.agentId)}
                className={buttonClass("primary", undefined, "sm")}
                data-testid={`agent-setup-card-open-${a.agentId}`}
              >
                {t("agentSetup.card.open")}
              </Link>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

function DeskRow({
  item,
  tz,
  onPutOff,
  onRefused,
  onChange,
}: {
  item: DeskItem;
  tz: string;
  onPutOff: () => void;
  onRefused: (error: unknown) => void;
  onChange: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const api = useApiClient();
  const refreshCount = useRefreshInboxCount();
  const kind = KIND_LABEL[item.kind];
  const due = item.dueAt ? new Date(item.dueAt) : null;

  // DECISION: Home never approves or answers. Its main action opens the item in the Inbox, where
  // the change shows with its before and after; "Not now" snoozes it to tomorrow 8:00, and the
  // Inbox offers the other times.
  const notNow = async () => {
    onPutOff();
    try {
      await api.call(apiRoutes.portalSnoozeInbox, {
        params: { id: item.id },
        body: { until: tomorrowMorning() },
      });
      refreshCount();
      onChange();
    } catch (e) {
      onRefused(e);
    }
  };

  return (
    <div
      className="ui-accent ui-accent--left flex flex-col gap-2 px-6 py-3"
      data-tone="signal"
      data-testid={`table-desk-item-${item.id}`}
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <Tag>{kind ? t(kind) : item.kind}</Tag>
        {due ? (
          <StatusChip state="waiting">
            {sameDay(due, new Date(), tz)
              ? t("table.dueToday")
              : t("table.due", { time: shortTime(item.dueAt, undefined, i18n) })}
          </StatusChip>
        ) : null}
      </span>
      <p className="line-clamp-2 font-medium text-ink">{itemTitle(item, t)}</p>
      <span className="flex flex-wrap gap-2">
        <Link
          to={`${PORTAL_PATHS.inbox}?item=${encodeURIComponent(item.id)}`}
          className={buttonClass("primary", undefined, "sm")}
          data-testid={`table-desk-open-${item.id}`}
        >
          {APPROVED.has(item.kind) ? t("table.reviewSign") : t("table.openItem")}
        </Link>
        <Button
          variant="ghost"
          size="sm"
          onClick={notNow}
          data-testid={`table-desk-later-${item.id}`}
        >
          {t("table.notNow")}
        </Button>
      </span>
    </div>
  );
}

// ── The lead's note ──────────────────────────────────────────────────────────────────────────────

function LeadNote({ lead }: { lead: NonNullable<TableView["lead"]> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const api = useApiClient();
  const name = lead.name ?? t("nav.lead");
  const first = name.split(/\s+/)[0] ?? name;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<unknown>(null);
  if (!lead.message) return null;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    setState("sending");
    setError(null);
    try {
      // The lead thread is opened on first ask; the reply goes into it.
      const { threads } = await api.call(apiRoutes.portalThreads, {
        query: { subject: "lead" },
      });
      const thread = threads.find((th) => th.subject === "lead");
      if (!thread) throw new Error("no lead thread");
      await api.call(apiRoutes.portalPostMessage, {
        params: { id: thread.id },
        body: { text: text.trim() },
      });
      setText("");
      setOpen(false);
      setState("sent");
    } catch (err) {
      setError(err);
      setState("idle");
    }
  };

  return (
    <div
      data-testid="table-lead"
      className="ds-card flex flex-col gap-3 border-copper-tint bg-copper-tint p-6"
    >
      <PersonBadge
        name={name}
        line={`${t("nav.lead")} · ${shortTime(lead.message.at, undefined, i18n)}`}
        size="sm"
      />
      <p className="text-ink whitespace-pre-line">{lead.message.text}</p>
      {state === "sent" ? (
        <p className="text-sm text-ink-muted" role="status">
          {t("table.lead.sent", { name: first })}
        </p>
      ) : null}
      {open ? (
        <form onSubmit={send} className="flex flex-col gap-2">
          <Field label={t("table.lead.yourReply")}>
            <TextArea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              data-testid="table-lead-text"
            />
          </Field>
          {error ? <ErrorNotice error={error} /> : null}
          <span className="flex gap-2">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              disabled={state === "sending" || !text.trim()}
              data-testid="table-lead-send"
            >
              {state === "sending" ? t("common.sending") : t("common.send")}
            </Button>
            <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
          </span>
        </form>
      ) : (
        <button
          type="button"
          className="ui-link self-start text-sm text-copper-ink hover:underline"
          onClick={() => {
            setOpen(true);
            setState("idle");
          }}
          data-testid="table-lead-reply"
        >
          {t("table.lead.reply", { name: first })}
        </button>
      )}
    </div>
  );
}

/** A finding of the supervisor's account check: its title and plain steps, in their language. */
function FindingRow({ finding: f }: { finding: PortalFinding }) {
  const i18n = useI18n();
  const { t } = i18n;
  return (
    <div
      className="ui-accent ui-accent--left flex flex-col gap-2 px-6 py-3"
      data-tone="signal"
      data-testid={`portal-finding-${f.id}`}
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <Tag>{t("overview.findings")}</Tag>
        {f.remindedAt ? (
          <StatusChip state="waiting">{t("overview.findingReminder")}</StatusChip>
        ) : (
          <span className="text-sm text-ink-muted">{shortTime(f.createdAt, undefined, i18n)}</span>
        )}
      </span>
      <p className="line-clamp-2 font-medium text-ink">{f.title}</p>
      {/* What to do, step by step, is on the item in the Inbox: Home stays a short list. */}
      <Link
        to={PORTAL_PATHS.inbox}
        className="ui-link self-start text-sm text-link hover:underline"
        data-testid={`portal-finding-open-${f.id}`}
      >
        {t("table.openItem")}
      </Link>
    </div>
  );
}

// ── v0.19 (ARCHITECTURE §10.15 "Home"): owners, ideas and quick actions ─────────────────────────

// Waiting on you is signal (the design system's warning tone), always with its word.
const HEALTH_TONE = { working: "positive", needs_you: "warning", paused: "neutral" } as const;

/** The client's area owners: who looks after what, how its week went, and Ask. */
function Owners({
  owners,
  services,
}: {
  owners: TableView["owners"];
  services: readonly Service[];
}) {
  const { t } = useI18n();
  const session = useSession();
  // v0.19: the client admin may rename an owner (the one change a client makes to an agent).
  const isAdmin =
    (session.tenants.find((c) => c.id === session.activeTenantId)?.role ??
      session.tenants[0]?.role) === "client_admin";
  return (
    <Section title={t("home.owners")} testId="home-owners">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {owners.map((o) => (
          <OwnerCard key={o.id} owner={o} services={services} isAdmin={isAdmin} />
        ))}
      </div>
    </Section>
  );
}

/**
 * An area owner as the back office's card shows it (owner, 2026-12-02): who it is and what it
 * covers, each agent it watches with its last run and state in columns that line up, "Ask" with a
 * chat icon, and, for the client admin, a gear opening its settings (its name) in a side sheet.
 */
function OwnerCard({
  owner: o,
  services,
  isAdmin,
}: {
  owner: TableView["owners"][number];
  services: readonly Service[];
  isAdmin: boolean;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const panel = useSloanPanel();
  const [settings, setSettings] = useState(false);
  const when = {
    time: (iso: string) => shortTime(iso, undefined, i18n),
    days: (n: number) => t("home.owner.daysAgo", { count: n }),
    weeks: (n: number) => t("home.owner.weeksAgo", { count: n }),
  };
  return (
    <Card testId={`home-owner-${o.area}`}>
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <AgentBadge name={o.name} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-ink">{o.name}</p>
            {/* Owner feedback (2026-11-30): a name alone says nothing; say which area it
                looks after and what that covers, under the client's chosen name. */}
            <p className="text-sm text-ink-muted" data-testid={`home-owner-covers-${o.area}`}>
              {t(`home.owner.covers.${o.area}`)}
            </p>
          </div>
          <Badge tone={HEALTH_TONE[o.health]}>{t(`home.owner.health.${o.health}`)}</Badge>
          {isAdmin ? (
            <Button
              variant="ghost"
              size="sm"
              className="ds-btn--icon shrink-0"
              aria-label={t("home.owner.settings", { name: o.name })}
              aria-haspopup="dialog"
              data-testid={`home-owner-settings-${o.area}`}
              onClick={() => setSettings(true)}
            >
              <Icon name="settings" size={16} />
            </Button>
          ) : null}
        </div>
        {o.agents.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <span className="eyebrow text-ink-muted">
              {t("home.owner.supervises", { count: o.agents.length })}
            </span>
            <ul className="ui-runlist" data-testid={`home-owner-agents-${o.area}`}>
              <li className="ui-runlist__head" aria-hidden="true">
                <span />
                <span />
                <span>{t("home.owner.lastRun")}</span>
                <span />
                <span>{t("home.owner.status")}</span>
              </li>
              {o.agents.map((a) => {
                const now = services.find((s) => s.id === a.id)?.now ?? null;
                const chip = now ? runChip(now, t) : null;
                return (
                  <li key={a.id} data-testid={`home-owner-agent-${a.id}`}>
                    <AgentBadge name={a.name} seed={a.id} size="sm" />
                    <Link to={PORTAL_PATHS.agent(a.id)} className="ui-link truncate text-link">
                      {a.name}
                    </Link>
                    <span className="ui-runlist__when">
                      {now?.since ? (
                        <Clamp lines={1} tip={fullTime(now.since)}>
                          {lastRunWords(now.since, new Date(), when)}
                        </Clamp>
                      ) : (
                        t("home.owner.noRuns")
                      )}
                    </span>
                    <span className="ui-runlist__state">
                      {now?.status === "running" && chip ? <RunningCue label={chip.label} /> : null}
                    </span>
                    <span className="ui-runlist__state">
                      {chip ? (
                        <Link
                          to={`${PORTAL_PATHS.runs}/${now?.runId ?? ""}`}
                          className="no-underline"
                        >
                          <StatusChip state={chip.state} testId={`home-owner-agent-${a.id}-status`}>
                            {chip.label}
                          </StatusChip>
                        </Link>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}
        <p className="text-sm text-ink-muted">
          {t("home.owner.week", { runs: o.runs, corrected: o.corrected })}
        </p>
        {o.last ? <p className="text-sm text-ink">{o.last}</p> : null}
        <div>
          <Button
            size="sm"
            className="gap-1.5"
            data-testid={`home-owner-ask-${o.area}`}
            onClick={() => panel.open({ ownerId: o.id })}
          >
            <Icon name="message" size={16} />
            {t("home.owner.ask", { name: o.name })}
          </Button>
        </div>
      </div>
      {settings ? (
        <SideSheet
          title={t("home.owner.settings", { name: o.name })}
          onClose={() => setSettings(false)}
          testId={`home-owner-sheet-${o.area}`}
        >
          <p className="text-sm text-ink-muted">{t(`home.owner.covers.${o.area}`)}</p>
          <Field label={t("home.owner.name")}>
            <RenameOwner
              id={o.id}
              name={o.name}
              area={o.area}
              open
              onSaved={() => setSettings(false)}
            />
          </Field>
        </SideSheet>
      ) : null}
    </Card>
  );
}

/** The areas the client doesn't use yet, each with "Ask us about this". */
function Ideas({ ideas }: { ideas: TableView["ideas"] }) {
  const { t } = useI18n();
  const panel = useSloanPanel();
  return (
    <Card title={t("home.ideas")} testId="home-ideas">
      <ul className="flex flex-col gap-3">
        {ideas.map((i) => (
          <li key={i.area} className="text-sm">
            <p className="font-medium text-ink">{i.title}</p>
            <p className="text-ink-muted">{i.line}</p>
            <Button
              size="sm"
              variant="ghost"
              className="mt-1 px-0"
              data-testid={`home-idea-${i.area}`}
              onClick={() => panel.open(t("home.ideas.prompt", { title: i.title }))}
            >
              {t("home.ideas.ask")}
            </Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function QuickActions() {
  const { t } = useI18n();
  const panel = useSloanPanel();
  return (
    <Card title={t("home.quick")} testId="home-quick">
      <div className="flex flex-col gap-2">
        <Link
          to={PORTAL_PATHS.contactsImport}
          className={buttonClass("secondary")}
          data-testid="home-quick-upload"
        >
          {t("home.quick.upload")}
        </Link>
        <Button
          data-testid="home-quick-feedback"
          onClick={() => panel.open(t("home.quick.feedbackPrompt"))}
        >
          {t("home.quick.feedback")}
        </Button>
      </div>
    </Card>
  );
}

/** The client admin's rename of an owner: 2 to 12 letters, not Sloan; the API says why not. */
function RenameOwner({
  id,
  name,
  area,
  open = false,
  onSaved,
}: {
  id: string;
  name: string;
  area: string;
  /** In the owner's settings sheet: the form at once, Cancel closing the sheet. */
  open?: boolean;
  onSaved?: () => void;
}) {
  const { t } = useI18n();
  const api = useApiClient();
  const refresh = useApiStore();
  const [editing, setEditing] = useState(open);
  const [value, setValue] = useState(name);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  if (!editing) {
    return (
      <Button
        size="sm"
        variant="ghost"
        data-testid={`home-owner-rename-${area}`}
        onClick={() => setEditing(true)}
      >
        {t("home.owner.rename")}
      </Button>
    );
  }
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.call(apiRoutes.ownerRename, { params: { id }, body: { name: value.trim() } });
      setEditing(open);
      refresh.clear();
      onSaved?.();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={save}>
      <TextInput
        aria-label={t("home.owner.renameLabel", { name })}
        value={value}
        className="w-32"
        data-testid={`home-owner-rename-input-${area}`}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button
        type="submit"
        size="sm"
        disabled={busy}
        data-testid={`home-owner-rename-save-${area}`}
      >
        {t("home.owner.save")}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        disabled={busy}
        data-testid={`home-owner-rename-cancel-${area}`}
        onClick={() => {
          setEditing(open);
          setValue(name);
          setError(null);
          if (open) onSaved?.();
        }}
      >
        {t("common.cancel")}
      </Button>
      {error ? <ErrorNotice error={error} /> : null}
    </form>
  );
}
