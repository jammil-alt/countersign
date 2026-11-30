// A client agent's Runs tab, where its page opens (owner, 2026-11-29, staging feedback: "the build
// and the overview are not all that relevant… the runs are. We should open to the runs with some
// KPIs, maybe open items or other working parts"). The design agreed before it was built:
// its open build as a banner, how far it is from live, the period's figures (the agent report's),
// what needs someone (runs waiting on a person, and failed runs), its working parts (what starts
// it, its connections, a template update) and its runs, filtered by live or test, status and text.
// Each run opens the run page as before; the full report is a link away.
import { type AgentBundle, agentReportRoutes, allTriggers } from "@countersign/core";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { agentStage } from "../../agents/status";
import type { ResponseOf } from "../../api/client";
import { type AgentSummary, apiRoutes } from "../../api/routes";
import { useApi } from "../../api/useApi";
import { connectionStatusLabel } from "../../connections/ConnectorMark";
import { msWords, shortTime } from "../../runs/format";
import { opsRunTitle } from "../../runs/subject";
import { useDebounced } from "../../runs/useDebounced";
import { KpiStrip, StatTile } from "../../ui/figures";
import { TextInput } from "../../ui/forms";
import { Badge, buttonClass, Card, ErrorNotice, Tag } from "../../ui/primitives";
import { SkeletonRows } from "../../ui/skeleton";
import { StatusChip } from "../../ui/status";
import { cost } from "../../usage/format";
import { phaseLabel } from "../builds/words";
import { OPS_PATHS } from "../paths";
import { runsLink } from "../run/links";
import { age, errorGroupLabel, runChip, runErrorLine, waitOnWords } from "../run/words";
import type { RunLinkState } from "../screens/RunView";
import { triggerTitle } from "../workflow/describe";
import { useConnectorNames } from "./OperationPanel";
import { prefetchRun, useIntent } from "./prefetch";

type AgentDetail = ResponseOf<typeof apiRoutes.opsAgent>;
type Connection = ResponseOf<typeof apiRoutes.opsClient>["connections"][number];
type Build = ResponseOf<typeof apiRoutes.opsBuilds>["builds"][number];
type Run = ResponseOf<typeof apiRoutes.opsRuns>["runs"][number];

export const PERIODS = [
  { id: "today", label: "Today", days: 1 },
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
] as const;
type PeriodId = (typeof PERIODS)[number]["id"];

/** `YYYY-MM-DD` of this browser's own day (the report reads days in the client's time zone). */
function localDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** The period's days, both ends included, and the instant it starts. */
export function periodRange(id: PeriodId, now: Date = new Date()) {
  const days = PERIODS.find((p) => p.id === id)?.days ?? 7;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1));
  return { from: localDay(start), to: localDay(now), since: start.toISOString() };
}

function share(part: number, whole: number): string {
  return whole === 0 ? "–" : `${Math.round((part / whole) * 100)}%`;
}

export function RunsTab({
  agent,
  detail,
  bundle,
  base,
  build,
  connections,
  workflow,
}: {
  agent: AgentSummary;
  detail: AgentDetail;
  /** The live version's bundle, else the latest's: what starts it. */
  bundle: AgentBundle | null;
  base: string;
  /** The agent's open build. */
  build: Build | null;
  connections: readonly Connection[];
  /** The workflow Try it opens on. */
  workflow: string;
}) {
  const [search, setSearch] = useSearchParams();
  const param = search.get("period");
  const period: PeriodId = PERIODS.some((p) => p.id === param) ? (param as PeriodId) : "7d";
  const range = periodRange(period);
  const stage = agentStage(agent);
  const hasLive = detail.live !== null;
  const tryIt = `${base}/workflows/${workflow}#try`;

  return (
    <div className="flex flex-col gap-6" data-testid="agent-runs-tab">
      {build ? <BuildBanner build={build} /> : null}
      {!hasLive || stage.key !== "live" ? (
        <GettingLive base={base} build={build} hasLive={hasLive} stage={stage.key} tryIt={tryIt} />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="type-subheading text-ink">
            {period === "today" ? "Today" : `Last ${PERIODS.find((p) => p.id === period)?.label}`}
          </h2>
          {detail.live ? (
            <span className="text-sm text-ink-muted">Live v{detail.live.version}</span>
          ) : null}
          <Link
            to={`${base}/report`}
            className="ui-link text-sm text-link"
            data-testid="agent-full-report"
          >
            See the full report
          </Link>
        </div>
        <fieldset className="ds-seg" aria-label="Period" data-testid="agent-runs-period">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={period === p.id}
              onClick={() =>
                setSearch(
                  (was) => {
                    const next = new URLSearchParams(was);
                    if (p.id === "7d") next.delete("period");
                    else next.set("period", p.id);
                    return next;
                  },
                  { replace: true },
                )
              }
            >
              {p.label}
            </button>
          ))}
        </fieldset>
      </div>
      <Figures agentId={agent.id} from={range.from} to={range.to} />
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_360px]">
        <NeedsAttention agentId={agent.id} since={range.since} />
        <WorkingParts
          agent={agent}
          detail={detail}
          bundle={bundle}
          base={base}
          connections={connections}
        />
      </div>
      <RunsList agentId={agent.id} tryIt={tryIt} />
    </div>
  );
}

/** The agent's open build: where it is, and the way to it (it was the Build tab). */
function BuildBanner({ build }: { build: Build }) {
  return (
    <section
      className="ds-card flex flex-wrap items-center justify-between gap-4 border-slate-tint bg-slate-tint px-6 py-5"
      data-testid="agent-build-banner"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <span className="eyebrow text-slate">Being built · {phaseLabel(build.phase)}</span>
        <span className="text-base font-medium text-ink">{build.title}</span>
        {build.openItems > 0 ? (
          <span className="text-sm text-ink-muted">
            {build.openItems === 1 ? "1 open item" : `${build.openItems} open items`}
            {build.waitingOnClient > 0 ? `, ${build.waitingOnClient} with the client` : ""}.
          </span>
        ) : null}
      </div>
      <Link
        to={OPS_PATHS.build(build.id)}
        className={buttonClass("primary", undefined, "sm")}
        data-testid="agent-build-open"
      >
        Open the build
      </Link>
    </section>
  );
}

type StepState = "done" | "now" | "todo";

/** How far the agent is from live: build, publish, trial, sign-off, live. */
function GettingLive({
  base,
  build,
  hasLive,
  stage,
  tryIt,
}: {
  base: string;
  build: Build | null;
  hasLive: boolean;
  stage: ReturnType<typeof agentStage>["key"];
  tryIt: string;
}) {
  if (stage === "paused" || stage === "retired") return null;
  // DECISION: where it stands, from the build, the live version and the go-live stage.
  // An open build comes first; then it needs a live version; then its go-live stage.
  const at = build ? 0 : !hasLive ? 1 : stage === "trial" ? 3 : stage === "signoff" ? 4 : 2;
  const steps: { title: string; words: string; link?: { to: string; label: string } }[] = [
    {
      title: "Build",
      words: "Intake, fit-gap, then the Builder's draft.",
      ...(build ? { link: { to: OPS_PATHS.build(build.id), label: "Open the build" } } : {}),
    },
    {
      title: "Try it and publish",
      words: "Test runs never write. Publish makes the draft the live version.",
      link: { to: tryIt, label: "Try it" },
    },
    {
      title: "Turn it on",
      words: "Start its trial on the Versions tab.",
      link: { to: `${base}/versions`, label: "Open Versions" },
    },
    { title: "Trial", words: "Real work, every write signed by a person." },
    { title: "Client signs off", words: "Then writes follow the client's settings." },
  ];
  const state = (i: number): StepState => (i < at ? "done" : i === at ? "now" : "todo");
  return (
    <Card title="Getting it live" testId="agent-getting-live">
      <ol className="grid grid-cols-1 gap-3 p-5 sm:grid-cols-2 xl:grid-cols-5">
        {steps.map((s, i) => (
          <li
            key={s.title}
            data-testid={`agent-getting-live-${i}`}
            data-state={state(i)}
            className={`flex flex-col gap-1.5 rounded-md border bg-surface p-3.5 ${
              state(i) === "now" ? "border-2 border-slate" : "border-line"
            }`}
          >
            <span className={`eyebrow ${state(i) === "now" ? "text-slate" : "text-ink-muted"}`}>
              {i + 1}
              {state(i) === "now" ? " · Now" : state(i) === "done" ? " · Done" : ""}
            </span>
            <span className="font-semibold text-ink">{s.title}</span>
            <span className="text-sm text-ink-muted">{s.words}</span>
            {s.link && state(i) !== "done" ? (
              <Link to={s.link.to} className="ui-link text-sm text-link">
                {s.link.label}
              </Link>
            ) : null}
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** The period's figures, from the agent's report. */
function Figures({ agentId, from, to }: { agentId: string; from: string; to: string }) {
  const report = useApi(agentReportRoutes.opsAgentReport, {
    params: { id: agentId },
    query: { from, to },
  });
  if (report.error) return <ErrorNotice error={report.error} onRetry={report.reload} />;
  const r = report.data;
  if (!r) return <SkeletonRows rows={1} columns={6} />;
  const o = r.outcomes;
  const total = r.runs.count;
  const prev = r.previous;
  const firstError = r.errors[0];
  return (
    <KpiStrip testId="agent-runs-figures">
      <StatTile
        label="Runs"
        value={total.toLocaleString("en-US")}
        note={`${o.done.count} done, ${o.going.count} going, ${o.waiting.count} waiting`}
        to={runsLink(r.runs.filter ?? { agents: [agentId] })}
        testId="agent-figure-runs"
      />
      <StatTile
        label="Done"
        value={share(o.done.count, total)}
        note={prev.runs > 0 ? `${share(prev.done, prev.runs)} the period before` : undefined}
        tone={total > 0 ? "positive" : undefined}
        to={o.done.filter ? runsLink(o.done.filter) : undefined}
        testId="agent-figure-done"
      />
      <StatTile
        label="Waiting on someone"
        value={o.waiting.count}
        note={
          r.waitingOnPeople.medianMs !== null
            ? `Median wait ${msWords(r.waitingOnPeople.medianMs)}`
            : undefined
        }
        tone={o.waiting.count > 0 ? "signal" : undefined}
        to={o.waiting.filter ? runsLink(o.waiting.filter) : undefined}
        testId="agent-figure-waiting"
      />
      <StatTile
        label="Failed"
        value={o.failed.count}
        note={firstError ? `Most: ${errorGroupLabel(firstError.key)}` : undefined}
        tone={o.failed.count > 0 ? "risk" : undefined}
        to={o.failed.filter ? runsLink(o.failed.filter) : undefined}
        testId="agent-figure-failed"
      />
      <StatTile
        label="Cost per run"
        value={r.spend.costPerRunUsd === null ? "–" : cost(r.spend.costPerRunUsd)}
        note={`${cost(r.spend.costUsd)} in all`}
        testId="agent-figure-cost"
      />
      <StatTile
        label="Time per run"
        value={r.timeToFinish.medianMs === null ? "–" : msWords(r.timeToFinish.medianMs)}
        note="Median, start to finish"
        testId="agent-figure-time"
      />
    </KpiStrip>
  );
}

/** Runs waiting on a person (any time) and runs that failed in the period. */
function NeedsAttention({ agentId, since }: { agentId: string; since: string }) {
  const waiting = useApi(apiRoutes.opsRuns, {
    query: { agent: agentId, status: "waiting", limit: 10 },
  });
  const failed = useApi(apiRoutes.opsRuns, {
    query: { agent: agentId, status: "failed", since, limit: 10 },
  });
  const error = waiting.error ?? failed.error;
  const rows = [...(waiting.data?.runs ?? []), ...(failed.data?.runs ?? [])];
  const loading = !waiting.data || !failed.data;
  return (
    <Card
      title={rows.length > 0 ? `Needs attention · ${rows.length}` : "Needs attention"}
      testId="agent-needs-attention"
      meta={
        <Link to={OPS_PATHS.escalations} className="ui-link text-sm text-link">
          Open Your call
        </Link>
      }
    >
      {error ? (
        <div className="p-5">
          <ErrorNotice
            error={error}
            onRetry={() => {
              waiting.reload();
              failed.reload();
            }}
          />
        </div>
      ) : loading ? (
        <div className="p-5">
          <SkeletonRows rows={3} columns={3} />
        </div>
      ) : rows.length === 0 ? (
        <p className="px-5 py-4 text-sm text-ink-muted">
          Nothing waits on anyone, and nothing failed.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {rows.map((r) => (
            <AttentionRow key={r.id} run={r} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function AttentionRow({ run }: { run: Run }) {
  const intent = useIntent();
  const failed = run.status === "failed";
  const wait = run.waiting ?? null;
  return (
    <li className="flex items-center gap-3 px-5 py-3" data-testid={`agent-attention-${run.id}`}>
      <Badge tone={failed ? "risk" : "warning"}>{failed ? "Failed" : "Waiting"}</Badge>
      <Link
        to={`${OPS_PATHS.runs}/${run.id}`}
        state={{ run } satisfies RunLinkState}
        className="ui-link min-w-0 flex-1 truncate text-ink hover:underline"
        {...intent(run.id, (p) => prefetchRun(p, run.id))}
      >
        {failed
          ? runErrorLine(run.error, run.errorStep)
          : opsRunTitle(run.subject, run.workflowName ?? run.workflowSlug)}
      </Link>
      {wait ? (
        <span className="shrink-0 text-sm text-ink-muted">
          {waitOnWords(wait)} · {age(wait.since)}
        </span>
      ) : (
        <span className="shrink-0 text-sm text-ink-muted figures">
          {shortTime(run.finishedAt ?? run.createdAt)}
        </span>
      )}
    </li>
  );
}

/** What starts it, the connections it uses and a template update. */
function WorkingParts({
  agent,
  detail,
  bundle,
  base,
  connections,
}: {
  agent: AgentSummary;
  detail: AgentDetail;
  bundle: AgentBundle | null;
  base: string;
  connections: readonly Connection[];
}) {
  const names = useConnectorNames(agent.id, detail.names?.connectors);
  const bound = Object.entries(agent.bindings);
  return (
    <Card title="Working parts" testId="agent-working-parts">
      <div className="flex flex-col px-5 pb-3">
        <p className="eyebrow pt-3 text-ink-muted">Starts when</p>
        {(bundle?.workflows ?? []).map((w) => {
          const triggers = allTriggers(w.workflow);
          return (
            <div
              key={w.slug}
              className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-sm"
            >
              <span className="min-w-0">
                {triggers.length > 0 ? triggers.map(triggerTitle).join(", ") : w.name}
              </span>
              <Badge tone={w.enabled ? "positive" : "neutral"}>{w.enabled ? "On" : "Off"}</Badge>
            </div>
          );
        })}
        {!bundle || bundle.workflows.length === 0 ? (
          <p className="py-2.5 text-sm text-ink-muted">No workflows yet.</p>
        ) : null}
        <p className="eyebrow pt-4 text-ink-muted">Connections</p>
        {bound.length === 0 ? (
          <p className="py-2.5 text-sm text-ink-muted">No connections bound yet.</p>
        ) : (
          bound.map(([connector, id]) => {
            const c = connections.find((x) => x.id === id);
            const ok = c?.status === "connected" || c?.status === "active";
            return (
              <div
                key={connector}
                className="flex items-center justify-between gap-3 border-b border-line py-2.5 text-sm last:border-b-0"
              >
                <span>{names(connector)}</span>
                <Badge tone={ok ? "positive" : "warning"}>
                  {c ? connectionStatusLabel(c.status) : "Not found"}
                </Badge>
              </div>
            );
          })
        )}
        {detail.update?.available ? (
          <>
            <p className="eyebrow pt-4 text-ink-muted">Template</p>
            <div className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span>A template update is out</span>
              <Link to={`${base}/versions`} className="ui-link text-link">
                Review the merge
              </Link>
            </div>
          </>
        ) : null}
      </div>
    </Card>
  );
}

const MODES = [
  { id: "all", label: "All" },
  { id: "live", label: "Live" },
  { id: "test", label: "Tests" },
] as const;
const STATUSES = [
  { id: "any", label: "Any status" },
  { id: "waiting", label: "Waiting" },
  { id: "failed", label: "Failed" },
] as const;

/** The agent's runs, newest first, each opening the run page. */
function RunsList({ agentId, tryIt }: { agentId: string; tryIt: string }) {
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("all");
  const [status, setStatus] = useState<(typeof STATUSES)[number]["id"]>("any");
  const [text, setText] = useState("");
  const words = useDebounced(text.trim());
  const runs = useApi(apiRoutes.opsRuns, {
    query: {
      agent: agentId,
      limit: 50,
      ...(mode === "all" ? {} : { mode }),
      ...(status === "any" ? {} : { status }),
      ...(words ? { text: words } : {}),
    },
  });
  const intent = useIntent();
  const filtered = mode !== "all" || status !== "any" || words !== "";
  return (
    <Card
      title="Runs"
      testId="agent-latest-runs"
      meta={
        <div className="flex flex-wrap items-center gap-2.5">
          <fieldset className="ds-seg" aria-label="Which runs" data-testid="agent-runs-mode">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={mode === m.id}
                onClick={() => setMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </fieldset>
          <fieldset className="ds-seg" aria-label="Status" data-testid="agent-runs-status">
            {STATUSES.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={status === s.id}
                onClick={() => setStatus(s.id)}
              >
                {s.label}
              </button>
            ))}
          </fieldset>
          <TextInput
            type="search"
            aria-label="Find a run"
            placeholder="Find a run"
            className="w-56"
            data-testid="agent-runs-search"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      }
    >
      {runs.error ? (
        <div className="p-5">
          <ErrorNotice error={runs.error} onRetry={runs.reload} />
        </div>
      ) : !runs.data ? (
        <div className="p-5">
          <SkeletonRows rows={5} columns={5} />
        </div>
      ) : runs.data.runs.length === 0 ? (
        <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
          <span className="text-base font-medium text-ink">
            {filtered ? "No runs match" : "No runs yet"}
          </span>
          {filtered ? null : (
            <>
              <span className="max-w-md text-sm text-ink-muted">
                Try it on the workflow and each test run shows here.
              </span>
              <Link to={tryIt} className={buttonClass("secondary", undefined, "sm")}>
                Try it
              </Link>
            </>
          )}
        </div>
      ) : (
        <div className="dt dt-ana overflow-x-auto">
          <table>
            <thead>
              <tr className="dt-cols">
                <th>Started</th>
                <th>Run</th>
                <th>Workflow</th>
                <th>Status</th>
                <th className="n">Cost</th>
              </tr>
            </thead>
            <tbody>
              {runs.data.runs.map((r) => {
                const chip = runChip(r);
                return (
                  <tr key={r.id} data-testid={`agent-run-${r.id}`}>
                    <td className="whitespace-nowrap text-ink-muted figures">
                      {shortTime(r.startedAt ?? r.createdAt)}
                    </td>
                    <td>
                      <Link
                        to={`${OPS_PATHS.runs}/${r.id}`}
                        state={{ run: r } satisfies RunLinkState}
                        className="ui-link hover:underline"
                        {...intent(r.id, (p) => prefetchRun(p, r.id))}
                      >
                        {opsRunTitle(r.subject, r.workflowName ?? r.workflowSlug)}
                      </Link>
                      {r.mode === "test" ? <Tag className="ml-2">Test</Tag> : null}
                    </td>
                    <td className="text-ink-muted">
                      {r.workflowName ?? r.workflowSlug.replace(/[-_]+/g, " ")}
                    </td>
                    <td>
                      <StatusChip state={chip.state} testId={`agent-run-${r.id}-status`}>
                        {chip.words}
                      </StatusChip>
                    </td>
                    <td className="n figures">{cost(r.costUsd)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
