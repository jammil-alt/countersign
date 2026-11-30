// `/ops`, O1 Command center (docs/design/prototype.html `#O1-Command`; ARCHITECTURE §13.1): every
// agent, every client, right now. Up to four figures, each a link to its filtered list (Needs us,
// waiting for approval, running now, failed today; a figure at 0 is left out); "Needs us", the
// escalations sorted by how long a client has been blocked, beside the recent runs (by client and
// status); all agents by client, template or status; then client health with the supervisor's
// findings, low-confidence readings and run oversight. Back office only: cost is shown here (invariant 11).
// Polls every 30 s; the recent runs every 10 s.
import {
  APPROVAL_OVERDUE_HOURS,
  BLOCKED_LONG_HOURS,
  type CommandCenter,
  type DayRuns,
  type Escalation,
  goLiveCounts,
  HEALTH_DAYS,
  KPI_DAYS,
  shortRunId,
} from "@countersign/core";
import { type ReactNode, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  type AgentStageWords,
  type AgentWords,
  agentActivity,
  agentStage,
} from "../../agents/status";
import { apiRoutes } from "../../api/routes";
import { useApi } from "../../api/useApi";
import { EN } from "../../i18n/i18n";
import { shortTime, usd } from "../../runs/format";
import { opsRunTitle } from "../../runs/subject";
import { usePoll } from "../../runs/usePoll";
import { useSession } from "../../session/session";
import { ActivityRow } from "../../ui/activity";
import { AgentBadge, AgentHuesProvider } from "../../ui/badges";
import { cx } from "../../ui/cx";
import { hasRuns, Sparkbars, Sparkline, StatTile } from "../../ui/figures";
import { Select } from "../../ui/forms";
import { Columns, Loaded, Page } from "../../ui/page";
import { Button, buttonClass, Card, EmptyState, PageHeader, Tag } from "../../ui/primitives";
import { SkeletonLine, SkeletonRows, SkeletonStat } from "../../ui/skeleton";
import { type ChipState, StatusChip } from "../../ui/status";
import { useShareCounts } from "../OpsLayout";
import { OPS_PATHS } from "../paths";
import { failedRunsSince, runsLink, startOfLocalDay, WAITING_RUNS } from "../run/links";
import { age, hoursWords, oversightLine, percent, plural, runChip } from "../run/words";
import { escalationAction, escalationChip, escalationLine, escalationTone } from "./escalations";
import { useKept } from "./kept";
import { usePrefetchOnIntent } from "./prefetch";

/** How often the figures reload, and the recent runs. */
export const COMMAND_POLL_MS = 30_000;
export const RUNS_POLL_MS = 10_000;
/** The feed keeps this many items on screen. */
export const RECENT_RUNS_SHOWN = 8;
/** "Needs us" shows this many before "Show all". */
export const NEEDS_US_SHOWN = 6;

type Agent = CommandCenter["agents"][number];
type Grouping = "client" | "template" | "status";

export function CommandCenterScreen() {
  // QA (2026-11-22): "today" is this browser's day, sent as its start (an instant), so the
  // figures, their links and Recent runs beside them read one day.
  const state = useApi(apiRoutes.opsCommandCenter, { query: { today: startOfLocalDay() } });
  usePoll(state.reload, true, COMMAND_POLL_MS, state.loading);
  // DECISION: one request for the page (docs/plan.md §1.84). The agents table's "N versions behind"
  // and Run oversight come with the command center, and so do the badges' counts, which the frame
  // takes from here instead of computing Needs us again.
  const behind = useMemo(
    () =>
      new Map(
        (state.data?.agents ?? []).flatMap((a) => (a.behind ? [[a.id, a.behind] as const] : [])),
      ),
    [state.data],
  );
  const counts = useMemo(
    () =>
      state.data
        ? { needsUs: state.data.needUs.count, clients: state.data.clientCounts ?? [] }
        : null,
    [state.data],
  );
  useShareCounts(counts);

  // DECISION: each section has its own `Loaded` and skeleton (docs/audit-plan.md 1.5), and Recent
  // runs sits outside them, so its call starts with the command center's in the first render and
  // the page shows after one round trip past the session. A failed first load is one notice, not
  // one per section.
  const firstLoadFailed = state.data === undefined && Boolean(state.error);
  return (
    <Page testId="ops-command">
      <PageHeader
        title="Command center"
        subtitle={state.data ? todayLine(state.data) : "Every agent, every client, right now."}
        actions={
          <span className="flex flex-wrap items-center gap-3">
            {state.data ? (
              <StatusChip state="checked" testId="ops-command-at">
                Live · {shortTime(state.data.at)}
              </StatusChip>
            ) : null}
            <Link to={OPS_PATHS.lab} className={buttonClass("secondary")}>
              Open agent lab
            </Link>
          </span>
        }
      />
      {firstLoadFailed ? (
        <Loaded state={state}>{() => null}</Loaded>
      ) : (
        <AgentHuesProvider
          agents={(state.data?.agents ?? []).map((a) => ({ id: a.id, group: a.client.id }))}
        >
          <Loaded state={state} skeleton={<FiguresSkeleton />}>
            {(data) => <Figures data={data} />}
          </Loaded>
          {state.data && state.data.agents.length > 0 ? <ClientCards data={state.data} /> : null}
          {/* What needs us beside what just ran: the two lists read side by side. */}
          <Columns count={2}>
            <Loaded
              state={state}
              skeleton={<ListCardSkeleton title="Needs us" kind="needs" rows={NEEDS_US_SHOWN} />}
            >
              {(data) => (
                <NeedsUs
                  escalations={data.escalations}
                  count={data.needUs.count}
                  waiting={data.waitingOnClients}
                />
              )}
            </Loaded>
            <RecentRuns />
          </Columns>
          <Loaded state={state} skeleton={<AgentsSkeleton />}>
            {(data) => <AllAgents agents={data.agents} behind={behind} />}
          </Loaded>
          {state.data ? (
            <>
              <ClientHealth data={state.data} />
              <LowConfidence data={state.data} />
              <Oversight data={state.data.oversight} />
            </>
          ) : null}
        </AgentHuesProvider>
      )}
    </Page>
  );
}

// ── Skeletons ──

/** The figures' place: a row of stat tiles (Needs us, waiting, runs today, failed). */
function FiguresSkeleton() {
  return (
    <div aria-hidden className="ops-tiles">
      {[0, 1, 2, 3].map((i) => (
        <SkeletonStat key={i} />
      ))}
    </div>
  );
}

/**
 * A list card while it loads: its title at once, then rows built from the real rows' own classes
 * (a Needs us row, or a Recent runs row), so the card is the height it will be.
 */
function ListCardSkeleton({
  title,
  kind,
  rows,
}: {
  title: string;
  kind: "needs" | "runs";
  rows: number;
}) {
  return (
    <Card flush titleAbove title={title}>
      <ListRowsSkeleton kind={kind} rows={rows} />
    </Card>
  );
}

function ListRowsSkeleton({ kind, rows }: { kind: "needs" | "runs"; rows: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: rows }, (_, i) =>
        kind === "needs" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows.
          <div key={i} className="ops-row ops-row--compact">
            <span className="ui-skel" style={{ width: 28, height: 28 }} />
            <span className="ops-row__text">
              <SkeletonLine width={i % 2 ? "half" : "long"} />
              <SkeletonLine width="full" size="small" />
              <SkeletonLine width="half" size="small" />
            </span>
            <span className="ops-row__end">
              <SkeletonLine width={88} size="small" />
              <SkeletonLine width={56} size="small" />
            </span>
          </div>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: identical placeholder rows.
          <div key={i} className="ui-activity">
            <span className="ui-activity__time">
              <SkeletonLine width={44} size="small" />
              <SkeletonLine width={36} size="small" />
            </span>
            <span className="ui-activity__text">
              <SkeletonLine width={i % 2 ? "half" : "long"} />
              <SkeletonLine width="half" size="small" />
            </span>
            <span className="ui-activity__end">
              <SkeletonLine width={72} size="small" />
            </span>
          </div>
        ),
      )}
    </div>
  );
}

/** All agents while it loads: its title at once, a table of six columns under it. */
function AgentsSkeleton() {
  return (
    <section className="ui-cardgroup">
      <div className="ui-section__head">
        <h3 className="type-subheading text-ink">All agents</h3>
      </div>
      <SkeletonRows rows={6} columns={6} />
    </section>
  );
}

// ── Figures ──

/**
 * "$41.80 model spend today · 2 agents live · 1 in trial": under the title. Today's runs are the
 * first figure, so they aren't repeated here. "Live" is core's `isLiveAgent` (switched on, at the
 * live stage); trial and sign-off are named as such.
 */
export function todayLine(data: CommandCenter): string {
  return [`${usd(data.spendToday.costUsd)} model spend today`, liveWords(data.agents)].join(" · ");
}

/** "2 agents live · 1 in trial · 1 in sign-off", from the agents' go-live stages. */
export function liveWords(agents: readonly Pick<Agent, "status" | "stage">[]): string {
  const n = goLiveCounts(agents.map((a) => ({ runStatus: a.status, stage: a.stage })));
  return [
    `${plural(n.live, "agent", "agents")} live`,
    n.trial > 0 ? `${n.trial} in trial` : null,
    n.signoff > 0 ? `${n.signoff} in sign-off` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** A day's failed runs as a sparkline's points. */
const failedDays = (days: readonly DayRuns[]) => days.map((d) => ({ runs: d.failed }));

/**
 * Up to four figures, each a link to its list filtered (UI cleanup, stream A), in its state colour
 * (design pass): Needs us (risk, Escalations), waiting for approval (signal), runs today (slate,
 * with live runs each day for 14 days; always shown) and failed today (risk). Needs us, waiting
 * and failed are left out at 0.
 */
function Figures({ data }: { data: CommandCenter }) {
  const waiting = data.waitingForApproval ?? {
    runs: 0,
    oldestSince: null,
    overdue: 0,
    nobodyToAct: 0,
  };
  const failed = data.failedToday?.runs ?? 0;
  const days = data.perDay;
  const runs14 = (days ?? []).reduce((n, d) => n + d.runs, 0);
  const failed14 = (days ?? []).reduce((n, d) => n + d.failed, 0);
  const clean = percent(data.runsToday.cleanShare);
  const running = data.runningNow.runs;
  return (
    <div className="ops-tiles" data-testid="ops-command-figures">
      {data.needUs.count > 0 ? (
        <StatTile
          testId="ops-command-need-us"
          to={OPS_PATHS.escalations}
          label="Needs us"
          value={data.needUs.count}
          alert
          tone="risk"
          note={
            data.needUs.blockedLong > 0
              ? `${data.needUs.blockedLong} blocked over ${BLOCKED_LONG_HOURS} h`
              : "None blocked long"
          }
          {...(data.needUs.blockedLong > 0 ? { noteTone: "risk" as const } : {})}
        />
      ) : null}
      {waiting.runs > 0 ? (
        <StatTile
          testId="ops-command-waiting"
          to={WAITING_RUNS}
          label="Waiting for approval"
          value={waiting.runs}
          tone="signal"
          note={
            waiting.nobodyToAct > 0
              ? `Nobody can approve ${waiting.nobodyToAct}`
              : waiting.overdue > 0
                ? `${waiting.overdue} over ${APPROVAL_OVERDUE_HOURS} h`
                : `Oldest ${age(waiting.oldestSince)}`
          }
          {...(waiting.nobodyToAct > 0 ? { noteTone: "risk" as const } : {})}
        />
      ) : null}
      <StatTile
        testId="ops-command-runs-today"
        // DECISION (QA, 2026-11-22): the tile counts today's live runs, so it opens them, even
        // while some run now (its note says how many): one day for the figure and its list.
        to={runsLink({ mode: "live", since: data.today })}
        label="Live runs today"
        value={data.runsToday.runs}
        tone="slate"
        mark={
          hasRuns(days) ? (
            <Sparkline
              days={days}
              label={`Live runs each day, last ${days.length} days: ${runs14} in all, ${failed14} failed`}
              testId="ops-command-runs-spark"
            />
          ) : undefined
        }
        note={
          running > 0
            ? `${plural(running, "run", "runs")} running now, ${plural(data.runningNow.steps, "step", "steps")} in flight`
            : clean
              ? `${clean} clean`
              : "None yet today"
        }
      />
      {failed > 0 ? (
        <StatTile
          testId="ops-command-failed"
          to={failedRunsSince(data.today)}
          label="Failed today"
          value={failed}
          tone="risk"
          mark={
            days && failed14 > 0 ? (
              <Sparkline
                days={failedDays(days)}
                label={`Failed live runs each day, last ${days.length} days: ${failed14} in all`}
              />
            ) : undefined
          }
          note="Live runs"
          noteTone="risk"
        />
      ) : null}
    </div>
  );
}

// ── Needs us ──

/** The Needs us type filter: each kind of escalation in words. */
const NEEDS_KINDS: [Escalation["kind"], string][] = [
  ["approval", "Approvals"],
  ["failed_run", "Failed runs"],
  ["connection", "Connections"],
  ["item", "Items for us"],
  ["low_confidence", "Low confidence"],
];

/**
 * Needs us, longest blocked first, filtered by client and by type in the browser (the list is
 * already here, polled with the figures). Its filters match Recent runs' beside it.
 */
function NeedsUs({
  escalations,
  count,
  waiting,
}: {
  escalations: Escalation[];
  count: number;
  /** What only the clients can answer: not in Needs us, said under it with a link. */
  waiting?: CommandCenter["waitingOnClients"] | undefined;
}) {
  const [all, setAll] = useState(false);
  const [client, setClient] = useState("");
  const [kind, setKind] = useState("");
  const clients = useMemo(() => {
    const byId = new Map(escalations.map((e) => [e.client.id, e.client.name]));
    return [...byId].sort((a, b) => a[1].localeCompare(b[1]));
  }, [escalations]);
  const kinds = NEEDS_KINDS.filter(([k]) => escalations.some((e) => e.kind === k));
  const filtered = escalations.filter(
    (e) => (!client || e.client.id === client) && (!kind || e.kind === kind),
  );
  const narrowed = Boolean(client || kind);
  const shown = all ? filtered : filtered.slice(0, NEEDS_US_SHOWN);
  const total = narrowed ? filtered.length : count;
  const intent = usePrefetchOnIntent();

  const filters =
    escalations.length > 0 ? (
      <span className="flex items-center gap-2">
        <Select
          aria-label="Client"
          data-testid="ops-needs-client"
          className="h-7 w-36 text-xs"
          value={client}
          onChange={(e) => setClient(e.target.value)}
        >
          <option value="">All clients</option>
          {clients.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Type"
          data-testid="ops-needs-kind"
          className="h-7 w-32 text-xs"
          value={kind}
          onChange={(e) => setKind(e.target.value)}
        >
          <option value="">All types</option>
          {kinds.map(([k, words]) => (
            <option key={k} value={k}>
              {words}
            </option>
          ))}
        </Select>
      </span>
    ) : undefined;

  return (
    <Card
      flush
      titleAbove
      title="Needs us"
      meta={filters}
      testId="ops-command-needs-us"
      footer={
        filtered.length > NEEDS_US_SHOWN || total > filtered.length ? (
          <>
            <span className="text-sm text-ink-muted">
              Showing {shown.length} of {total}, longest blocked first.
            </span>
            {filtered.length > NEEDS_US_SHOWN ? (
              <Button variant="link" size="sm" onClick={() => setAll(!all)}>
                {all ? "Show fewer" : "Show all"}
              </Button>
            ) : null}
          </>
        ) : undefined
      }
    >
      {escalations.length === 0 ? (
        <EmptyState
          compact
          tone="done"
          testId="ops-command-clear"
          title="Nothing needs us."
          line="Failed runs, broken connections, low-confidence readings, items for us and approvals nobody at a client can act on show here."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          compact
          icon="filter"
          testId="ops-needs-none"
          line="Nothing needs us here. Pick another client or type."
          action={{
            label: "Show all",
            onClick: () => {
              setClient("");
              setKind("");
            },
          }}
        />
      ) : (
        <div data-testid="ops-needs-list" {...intent}>
          {shown.map((e) => {
            const chip = escalationChip(e);
            const action = escalationAction(e);
            const who = e.agent ? (e.agent.serviceName ?? e.agent.name) : null;
            return (
              <div
                key={`${e.kind}:${e.id}`}
                className="ops-row ops-row--link ops-row--compact ui-accent ui-accent--left"
                data-tone={escalationTone(chip.state)}
                data-testid={`ops-needs-${e.id}`}
              >
                {who ? <AgentBadge name={who} seed={e.agent?.id} size="sm" /> : <span />}
                <span className="ops-row__text">
                  <span className="truncate text-sm font-medium text-ink">
                    {[who, e.client.name].filter(Boolean).join(" · ")}
                  </span>
                  <span className="ops-row__clamp text-xs text-ink-muted" title={escalationLine(e)}>
                    {escalationLine(e)}
                  </span>
                </span>
                <span className="ops-row__end">
                  <StatusChip state={chip.state}>{chip.words}</StatusChip>
                  <Link to={action.to} className="ops-row__link text-xs text-link">
                    {action.label}
                  </Link>
                </span>
              </div>
            );
          })}
        </div>
      )}
      {waiting && waiting.count > 0 ? <WaitingOnClientsLine waiting={waiting} /> : null}
    </Card>
  );
}

/**
 * Under Needs us: what waits only on the clients, so it is seen without counting as ours. "24
 * items wait on clients, 22 over 24 h. Only they can answer them."
 */
export function WaitingOnClientsLine({ waiting }: { waiting: CommandCenter["waitingOnClients"] }) {
  const overdue = waiting.overdue ?? 0;
  return (
    <p className="ui-card__body text-sm text-ink-muted" data-testid="ops-needs-waiting-clients">
      {plural(waiting.count, "item waits", "items wait")} on clients
      {overdue > 0 ? `, ${overdue} over ${APPROVAL_OVERDUE_HOURS} h` : ""}.{" "}
      {waiting.count === 1 ? "Only they can answer it." : "Only they can answer them."}{" "}
      <Link
        to={`${OPS_PATHS.escalations}?view=clients`}
        className="ui-link text-link hover:underline"
        data-testid="ops-needs-waiting-clients-link"
      >
        See what waits on clients
      </Link>
    </p>
  );
}

// ── All agents ──

/**
 * An agent's Status chip: where it is on its way live (agents/status: Paused, Not started, In
 * trial, Live, …), the same words as the client page and the agent's own page.
 */
export function agentChip(a: Pick<Agent, "status" | "stage">): AgentStageWords {
  return agentStage({ runStatus: a.status, stage: a.stage });
}

/**
 * What its runs are doing (agents/status): waiting for approval when any of its runs waits on a
 * person, running with other open runs, its last run failed, else idle.
 */
export function agentNowState(
  a: Pick<Agent, "openRuns" | "recentRuns"> & { waitingRuns?: number | undefined },
): AgentWords {
  const waiting =
    (a.waitingRuns ?? 0) > 0 || a.recentRuns.some((r) => r.status === "waiting" || r.waiting);
  return agentActivity({
    openRuns: a.openRuns,
    waitingRuns: waiting ? Math.max(1, a.waitingRuns ?? 0) : 0,
    lastRunStatus: a.recentRuns[0]?.status,
  });
}

/** The Now column, after the Status chip (the one order: stage, then what it is doing). */
function agentNow(a: Agent): ReactNode {
  const words: string[] = [];
  const waiting = a.waitingRuns ?? 0;
  if (waiting > 0) words.push(`${plural(waiting, "run", "runs")} waiting`);
  if (a.openRuns - waiting > 0) {
    words.push(`${plural(a.openRuns - waiting, "run", "runs")} running`);
  }
  if (words.length > 0) return words.join(" · ");
  // Idle, or its last run failed; an agent that isn't switched on has nothing to say here.
  if (a.status === "active") return agentNowState(a).words;
  return <span className="text-ink-muted">Nothing open</span>;
}

function groupKey(a: Agent, by: Grouping): string {
  if (by === "client") return a.client.name;
  if (by === "template") return a.template?.name ?? "Built for this client";
  return agentChip(a).words;
}

function AllAgents({ agents, behind }: { agents: Agent[]; behind: Map<string, number> }) {
  const [by, setBy] = useState<Grouping>("client");
  const groups = useMemo(() => {
    const out = new Map<string, Agent[]>();
    for (const a of agents) {
      const k = groupKey(a, by);
      out.set(k, [...(out.get(k) ?? []), a]);
    }
    return [...out].sort(([a], [b]) => a.localeCompare(b));
  }, [agents, by]);
  const intent = usePrefetchOnIntent();

  return (
    <Card
      flush
      titleAbove
      title="All agents"
      testId="ops-command-agents"
      meta={
        <fieldset className="ds-seg m-0">
          <legend className="sr-only">Group agents by</legend>
          {(
            [
              ["client", "By client"],
              ["template", "By template"],
              ["status", "By status"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={by === value}
              data-testid={`ops-agents-by-${value}`}
              onClick={() => setBy(value)}
            >
              {label}
            </button>
          ))}
        </fieldset>
      }
    >
      {agents.length === 0 ? (
        <EmptyState
          compact
          icon="team"
          title="No client agents yet"
          line="Fork a template into a client from the agent lab."
          action={{ label: "Open agent lab", to: OPS_PATHS.lab }}
        />
      ) : (
        <div className="dt dt-ana overflow-x-auto rounded-none border-0" {...intent}>
          <table>
            <thead>
              <tr className="dt-cols">
                <th>Agent</th>
                <th>Template</th>
                <th>Status</th>
                <th>Now</th>
                <th>Runs, {KPI_DAYS} days</th>
                <th className="text-right">Cost 7d</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(([name, list]) => (
                <AgentGroup
                  key={name}
                  name={name}
                  agents={list}
                  behind={behind}
                  showClient={by !== "client"}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function AgentGroup({
  name,
  agents,
  behind,
  showClient,
}: {
  name: string;
  agents: Agent[];
  behind: Map<string, number>;
  showClient: boolean;
}) {
  return (
    <>
      <tr className="ops-group" data-testid={`ops-agents-group-${name}`}>
        <td colSpan={6}>
          <span className="font-medium text-ink">{name}</span>
          <span className="ml-2 text-sm text-ink-muted">
            {plural(agents.length, "agent", "agents")}
          </span>
        </td>
      </tr>
      {agents.map((a) => {
        const chip = agentChip(a);
        const runs = [...a.recentRuns].reverse();
        const failed = runs.filter((r) => r.status === "failed").length;
        const late = behind.get(a.id);
        // Fix 1 of the design pass: the name the client knows (the service name); the bundle's
        // own name is on the agent page, under its title.
        const name = a.serviceName ?? a.name;
        const days = a.perDay;
        const days14 = (days ?? []).reduce((n, d) => n + d.runs, 0);
        const failed14 = (days ?? []).reduce((n, d) => n + d.failed, 0);
        return (
          <tr key={a.id} data-testid={`ops-agent-${a.id}`}>
            <td>
              <Link
                to={`/ops/agents/${a.id}`}
                className="ui-link flex items-center gap-2 font-medium text-ink hover:underline"
              >
                <AgentBadge name={name} seed={a.id} size="sm" />
                <span>
                  {name}
                  {showClient ? (
                    <span className="block text-xs font-normal text-ink-muted">
                      {a.client.name}
                    </span>
                  ) : null}
                </span>
              </Link>
            </td>
            <td className="text-sm">
              {a.template ? a.template.name : <span className="text-ink-muted">Custom</span>}
              {late ? (
                <Link to={`/ops/agents/${a.id}/merge`} className="ml-2 inline-flex">
                  <Tag>{plural(late, "version", "versions")} behind</Tag>
                </Link>
              ) : null}
            </td>
            <td>
              <StatusChip state={chip.state}>{chip.words}</StatusChip>
            </td>
            <td className="whitespace-nowrap text-sm text-ink">{agentNow(a)}</td>
            <td>
              {days ? (
                hasRuns(days) ? (
                  <Sparkline
                    days={days}
                    label={`Runs each day, last ${days.length} days: ${days14} in all, ${failed14} failed`}
                    testId={`ops-agent-spark-${a.id}`}
                  />
                ) : (
                  <span className="text-sm text-ink-muted">No runs</span>
                )
              ) : runs.length > 0 ? (
                <Sparkbars
                  values={runs.map((r) => ({ value: 1, failed: r.status === "failed" }))}
                  label={`Last ${runs.length} runs: ${failed} failed`}
                />
              ) : (
                <span className="text-sm text-ink-muted">No runs</span>
              )}
            </td>
            <td className="n">{usd(a.cost7dUsd)}</td>
          </tr>
        );
      })}
    </>
  );
}

// ── Clients as cards ──

/** An active agent's health, as a square's colour and its word (brand book: never colour alone). */
type Health = "good" | "waiting" | "failed";
const HEALTH: Record<Health, { label: string; square: string }> = {
  good: { label: "fine", square: "bg-positive" },
  waiting: { label: "waiting on a person", square: "bg-signal" },
  failed: { label: "last run failed", square: "bg-risk" },
};

/** Null for an agent that isn't on (paused, setting up, retired): it gets no square. */
export function agentHealth(a: Agent): Health | null {
  if (a.status !== "active") return null;
  const now = agentNowState(a);
  if (now.state === "failed") return "failed";
  if (now.state === "waiting") return "waiting";
  return "good";
}

/**
 * Feedback (2026-11-06): "cards and lists; the number of agents in coloured squares, green,
 * yellow and red for the status of each agent that is active". A card per client: its agents,
 * a square per active agent (each a link to it, named in its tooltip and for screen readers),
 * and the count of each colour in words. Clients with a failure come first, then a wait.
 */
function ClientCards({ data }: { data: CommandCenter }) {
  const needs = new Map((data.clientCounts ?? []).map((c) => [c.id, c.needsUs]));
  const clients = useMemo(() => {
    const by = new Map<string, { id: string; name: string; agents: Agent[] }>();
    for (const a of data.agents) {
      const c = by.get(a.client.id) ?? { id: a.client.id, name: a.client.name, agents: [] };
      c.agents.push(a);
      by.set(a.client.id, c);
    }
    const rank = (c: { agents: Agent[] }) =>
      c.agents.some((a) => agentHealth(a) === "failed")
        ? 0
        : c.agents.some((a) => agentHealth(a) === "waiting")
          ? 1
          : 2;
    return [...by.values()].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  }, [data.agents]);
  return (
    <section aria-label="Clients" data-testid="ops-command-clients">
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {clients.map((c) => {
          const active = c.agents
            .map((a) => ({ a, health: agentHealth(a) }))
            .filter((x): x is { a: Agent; health: Health } => x.health !== null);
          const count = (h: Health) => active.filter((x) => x.health === h).length;
          const off = c.agents.length - active.length;
          const needsUs = needs.get(c.id) ?? 0;
          return (
            <li
              key={c.id}
              className="ds-card flex flex-col gap-3 p-5"
              data-testid={`ops-client-card-${c.id}`}
            >
              <div className="flex items-start justify-between gap-3">
                <Link
                  to={OPS_PATHS.client(c.id)}
                  className="ui-link min-w-0 truncate font-medium text-ink hover:underline"
                >
                  {c.name}
                </Link>
                {needsUs > 0 ? (
                  <StatusChip state="waiting">
                    {plural(needsUs, "thing needs", "things need")} us
                  </StatusChip>
                ) : null}
              </div>
              <p className="flex items-baseline gap-2">
                <span className="type-title figures text-ink">{c.agents.length}</span>
                <span className="text-sm text-ink-muted">
                  {c.agents.length === 1 ? "agent" : "agents"}
                  {off > 0 ? ` · ${off} not on` : ""}
                </span>
              </p>
              {active.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5" aria-label="Active agents">
                  {active.map(({ a, health }) => {
                    const name = a.serviceName ?? a.name;
                    return (
                      <li key={a.id}>
                        <Link
                          to={`/ops/agents/${a.id}`}
                          title={`${name}: ${HEALTH[health].label}`}
                          aria-label={`${name}: ${HEALTH[health].label}`}
                          data-testid={`ops-client-card-agent-${a.id}`}
                          data-health={health}
                          className={cx(
                            "block size-5 rounded-sm outline-offset-2 hover:opacity-80",
                            HEALTH[health].square,
                          )}
                        />
                      </li>
                    );
                  })}
                </ul>
              ) : null}
              <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-muted">
                {active.length === 0 ? (
                  <span>No agent is on yet</span>
                ) : (
                  (["good", "waiting", "failed"] as const)
                    .filter((h) => count(h) > 0)
                    .map((h) => (
                      <span key={h} className="flex items-center gap-1.5">
                        <span
                          aria-hidden
                          className={cx("size-2 rounded-[2px]", HEALTH[h].square)}
                        />
                        {count(h)} {HEALTH[h].label}
                      </span>
                    ))
                )}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

// ── Recent runs ──

/** The status filter's choices and the run statuses each one stands for. */
const RUN_STATES = [
  ["all", "All statuses", null],
  ["going", "In progress", ["queued", "running", "waiting"]],
  ["succeeded", "Success", ["succeeded"]],
  ["failed", "Failed", ["failed"]],
] as const;
type RunState = (typeof RUN_STATES)[number][0];

/** "10 Nov" over "08:23": the date stacked on the time, so the time column stays narrow. */
export function dayTime(iso: string): ReactNode {
  const day = EN.fmt.day(iso);
  const time = EN.fmt.clock(iso);
  return (
    <span className="ops-when" title={`${day} ${time}`}>
      <span>{day}</span>
      <span>{time}</span>
    </span>
  );
}

/**
 * The latest live runs across the clients served, by client and by status, each a link to the run.
 * DECISION: the Command center lists runs, not the activity feed (2026-11-10): the owner reads this
 * card as runs; every step, write and sign-off stays on the run itself.
 */
function RecentRuns() {
  const session = useSession();
  const clients = useMemo(() => new Map(session.tenants.map((t) => [t.id, t.name])), [session]);
  const [client, setClient] = useState("");
  const [state, setState] = useState<RunState>("all");
  const statuses = RUN_STATES.find(([v]) => v === state)?.[2] ?? null;
  // A status filter keeps the rows on screen, dimmed, while the narrower list loads (1.8): the
  // press answers at once and nothing jumps. A client filter does not (`keep` is never for a query
  // that names a client, §1.91): one client's runs never show under another's name.
  const query = {
    mode: "live" as const,
    limit: String(RECENT_RUNS_SHOWN),
    ...(client ? { client } : {}),
    ...(statuses ? { status: statuses.join(",") } : {}),
  };
  const runs = useApi(apiRoutes.opsRuns, { query, keep: !client });
  const kept = useKept(JSON.stringify(query), runs.data);
  usePoll(runs.reload, true, RUNS_POLL_MS, runs.loading);
  const intent = usePrefetchOnIntent();

  // Two compact dropdowns, so the heading stays one line in its half of the row (beside Needs us).
  const filters = (
    <span className="flex items-center gap-2">
      <Select
        aria-label="Client"
        data-testid="ops-recent-client"
        className="h-7 w-36 text-xs"
        value={client}
        onChange={(e) => setClient(e.target.value)}
      >
        <option value="">All clients</option>
        {session.tenants.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Status"
        data-testid="ops-recent-status"
        className="h-7 w-32 text-xs"
        value={state}
        onChange={(e) => setState(e.target.value as RunState)}
      >
        {RUN_STATES.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </Select>
    </span>
  );

  return (
    <Card
      flush
      titleAbove
      title="Recent runs"
      meta={filters}
      testId="ops-command-runs"
      className="ops-recent"
    >
      <Loaded state={runs} skeleton={<ListRowsSkeleton kind="runs" rows={RECENT_RUNS_SHOWN} />}>
        {(data) => {
          const agents = new Map(data.agents.map((a) => [a.id, a.name]));
          if (data.runs.length === 0) {
            return (
              <EmptyState
                compact
                icon={client || statuses ? "filter" : "table"}
                line={client || statuses ? "No runs match these filters." : "No runs yet."}
                action={
                  client || statuses
                    ? {
                        label: "Show all",
                        onClick: () => {
                          setClient("");
                          setState("all");
                        },
                      }
                    : undefined
                }
              />
            );
          }
          return (
            <div
              className={cx("transition-opacity", kept && "opacity-60")}
              aria-busy={kept || undefined}
              inert={kept}
              data-testid="ops-recent-list"
              {...intent}
            >
              {data.runs.map((r) => {
                const chip = runChip(r);
                return (
                  <ActivityRow
                    key={r.id}
                    time={dayTime(r.startedAt ?? r.createdAt)}
                    to={`/ops/runs/${r.id}`}
                    testId={`ops-recent-${r.id}`}
                    end={
                      <StatusChip state={chip.state} testId={`ops-recent-${r.id}-status`}>
                        {/* The status alone ("Waiting for approval"); who it waits on is on the run. */}
                        {chip.words.split(" · ")[0]}
                      </StatusChip>
                    }
                  >
                    {/* Two short lines, as the Needs us rows beside it: who, then what. */}
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-medium text-ink">
                        {agents.get(r.agentId) ?? "Agent"} · {clients.get(r.tenantId) ?? "Client"}
                      </span>
                      <span className="truncate text-xs text-ink-muted">
                        {opsRunTitle(r.subject, shortRunId(r.id))}
                      </span>
                    </span>
                  </ActivityRow>
                );
              })}
              <div className="ui-card__body">
                <Link
                  to={OPS_PATHS.runs}
                  className="ui-link text-sm text-link hover:underline"
                  data-testid="ops-recent-all"
                >
                  All runs
                </Link>
              </div>
            </div>
          );
        }}
      </Loaded>
    </Card>
  );
}

// ── Client health ──

// UI cleanup (stream A): health is a chip with its word (the bars drew nothing for a client with no
// clean runs this week); "bad" reads "At risk" so it isn't mistaken for Needs us.
const HEALTH_WORDS = { good: "Good", watch: "Watch", bad: "At risk" } as const;
const HEALTH_CHIP: Record<keyof typeof HEALTH_WORDS, ChipState> = {
  good: "done",
  watch: "idle",
  bad: "blocked",
};

function ClientHealth({ data }: { data: CommandCenter }) {
  const agents = new Map(data.agentsLive.clients.map((c) => [c.id, c.agents]));
  const intent = usePrefetchOnIntent();
  return (
    <Card
      flush
      titleAbove
      title="Client health"
      testId="ops-command-health"
      footer={
        <span className="text-sm text-ink-muted">
          Health is clean runs, how fast the client answers and open escalations, last {HEALTH_DAYS}{" "}
          days. The supervisor is the agent that checks each client's account every day; what it
          finds is listed under each client.
        </span>
      }
    >
      {data.health.length === 0 ? (
        <p className="ui-card__body text-ink-muted">No clients yet.</p>
      ) : (
        <div {...intent}>
          {data.health.map((c) => (
            <HealthRow key={c.id} client={c} agents={agents.get(c.id) ?? 0} />
          ))}
        </div>
      )}
    </Card>
  );
}

function HealthRow({
  client,
  agents,
}: {
  client: CommandCenter["health"][number];
  agents: number;
}) {
  const [open, setOpen] = useState(false);
  const clean = percent(client.cleanShare);
  const facts = [
    clean ? `${clean} of ${plural(client.runs, "run", "runs")} clean` : "no live runs",
    client.medianResponseHours === null
      ? null
      : `answers in ${hoursWords(Math.round(client.medianResponseHours))}`,
    plural(client.openEscalations, "escalation", "escalations"),
  ].filter(Boolean);
  return (
    <div className="ops-row" data-testid={`ops-health-${client.id}`}>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-center justify-between gap-3 text-sm">
          <span className="flex min-w-0 items-center gap-2">
            <StatusChip
              state={HEALTH_CHIP[client.status]}
              testId={`ops-health-${client.id}-status`}
            >
              {HEALTH_WORDS[client.status]}
            </StatusChip>
            <Link
              to={OPS_PATHS.client(client.id)}
              className="ui-link truncate font-medium text-ink hover:underline"
            >
              {client.name}
            </Link>
          </span>
          <span className="shrink-0 text-ink-muted">{plural(agents, "agent", "agents")} live</span>
        </span>
        <span className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span data-testid={`ops-health-${client.id}-facts`}>{facts.join(" · ")}</span>
          <Button
            variant="link"
            size="sm"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            data-testid={`ops-health-${client.id}-findings`}
          >
            {open ? "Hide what the supervisor found" : "What the supervisor found"}
          </Button>
        </span>
        {open ? <SupervisorFindings clientId={client.id} /> : null}
      </div>
    </div>
  );
}

/** The supervisor's open findings for one client (docs/plan.md §1.28). */
function SupervisorFindings({ clientId }: { clientId: string }) {
  const state = useApi(apiRoutes.opsClientHealth, {
    params: { id: clientId },
    query: { status: "open" },
  });
  return (
    <Loaded state={state}>
      {(data) =>
        !data.supervisor ? (
          <p className="text-sm text-ink-muted">
            No supervisor on this client.{" "}
            <Link to={OPS_PATHS.client(clientId)} className="ui-link text-link underline">
              Add one on the client page
            </Link>
            .
          </p>
        ) : data.findings.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No open findings
            {data.summary ? ` at the last check, ${shortTime(data.summary.checkedAt)}` : ""}.
          </p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm" data-testid={`ops-health-${clientId}-list`}>
            {data.findings.map((f) => (
              <li key={f.id}>
                <span className="text-ink">{f.title}</span>
                <span className="text-ink-muted">
                  {" "}
                  · for {f.audience === "operator" ? "us" : "the client admin"}
                </span>
              </li>
            ))}
          </ul>
        )
      }
    </Loaded>
  );
}

// ── Low confidence and oversight ──

function LowConfidence({ data }: { data: CommandCenter }) {
  if (data.lowConfidence.length === 0) return null;
  return (
    <Card flush titleAbove title="Low confidence today" testId="ops-command-low-confidence">
      {data.lowConfidence.map((l) => {
        const share = percent(Number(l.threshold));
        return (
          <div key={`${l.client.id}:${l.versionId ?? "none"}`} className="ops-row">
            <span className="ops-row__text">
              <span className="text-sm font-medium text-ink">
                {[l.agent?.name ?? "Background readings", l.client.name].join(" · ")}
              </span>
              <span className="text-sm text-ink-muted">
                {plural(l.readings, "reading", "readings")} under {share}, lowest{" "}
                {percent(Number(l.lowest))}.
                {l.template ? ` ${l.template.name} v${l.template.version}.` : ""}
              </span>
            </span>
          </div>
        );
      })}
    </Card>
  );
}

function Oversight({ data }: { data: CommandCenter["oversight"] }) {
  if (!data || data.decisions.length === 0) return null;
  const { totals, decisions } = data;
  return (
    <Card
      flush
      titleAbove
      title="Run oversight"
      meta={`${plural(totals.count, "decision", "decisions")} · ${usd(totals.costUsd)}`}
      testId="ops-command-oversight"
      footer={
        <span className="text-sm text-ink-muted">
          When a step fails or reaches a checkpoint, the agent decides to go on, retry, correct the
          input, ask a person or stop. Its latest decisions.
        </span>
      }
    >
      {decisions.map((d) => (
        <ActivityRow key={d.id} time={shortTime(d.createdAt)} to={`/ops/runs/${d.runId}`}>
          <span className="text-sm">{oversightLine(d)}</span>
        </ActivityRow>
      ))}
    </Card>
  );
}
