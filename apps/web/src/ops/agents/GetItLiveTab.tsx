// A client agent's "Get it live" list (docs/agent-setup-plan.md §4.2, AS1; mock-up screen 2 in
// docs/design/agent-setup.html): where the agent page opens until it is live. One list the server
// holds (`GET /api/ops/agents/:id/setup-list`), read only but for the client's questions, which we
// record in place when the client answers us on a call (who did it is kept). The header says how
// far it is and what holds the trial, beside the one button, Publish and start the trial (AS4
// wires it; until then it says what holds it). Then ours, then the client's, each item with its
// state and its fix: in place where it is small, else a link to the place that fixes it. It
// replaces the activation problems, the setup checklist, the "Getting it live" card and the
// draft's validation box, which disagreed.
//
// AS4: "Test this version" test-runs the version the list reads (a draft included) on the
// client's data, in place; the item says Tested, or Changed since its test. Publish and start
// the trial is Turn on (`opsAgentTurnOn`): it publishes that version, links what can be linked,
// activates and starts the trial, in which every write is signed. It is off, with the list's own
// words, while anything holds the trial, and while Turn on's own check (its preview) says no.
import {
  type AgentBundle,
  type AgentSetupList,
  type SetupListFix,
  type SetupListItem,
  type SetupRowView,
  setupRoutes,
  type TurnOnAnswer,
  TurnOnAnswer as TurnOnAnswerSchema,
} from "@countersign/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import { type AgentSummary, apiRoutes, type VersionSummary } from "../../api/routes";
import { sendSetupFiles } from "../../api/upload";
import { useApi } from "../../api/useApi";
import { EN } from "../../i18n/i18n";
import { usePoll } from "../../runs/usePoll";
import { Badge, Button, buttonClass, ErrorNotice, type Tone } from "../../ui/primitives";
import { SkeletonRows } from "../../ui/skeleton";
import { OPS_PATHS } from "../paths";
import { liveAndDraft } from "../versions";
import { TestRun } from "./OperationPanel";
import { errorDetails, errorText, isCode, Notice, TextInput, useAction } from "./ui";

/** How often the list is read again while its test run is going. */
const TEST_POLL_MS = 3000;

/** The version the page holds as the latest, with its bundle: what Test this version runs. */
export interface ListedVersion {
  version: VersionSummary;
  bundle: AgentBundle;
}

const day = (iso: string) => EN.fmt.date(iso);

/** Where each place of the list's fixes is, from the agent's page. */
export function fixPath(
  fix: Extract<SetupListFix, { kind: "link" }>,
  input: { base: string; clientId: string | null; workflow: string },
): string {
  const wf = fix.workflow ?? input.workflow;
  switch (fix.to) {
    case "area":
      return `${input.base}/settings/area`;
    case "access":
      return `${input.base}/settings/access`;
    case "people":
      return `${input.base}/settings/people`;
    case "workflow":
      return `${input.base}/workflows/${wf}`;
    case "try":
      return `${input.base}/workflows/${wf}#try`;
    case "versions":
      return `${input.base}/versions`;
    case "connections":
      return input.clientId ? `${OPS_PATHS.client(input.clientId)}/connections` : input.base;
    case "packs":
      return OPS_PATHS.packs;
  }
}

/** The item's pill: a word always, its tone from what it means (brand book). */
export function statePill(item: SetupListItem): { tone: Tone; words: string } | null {
  // AS4: the test item says where the listed version's test stands, done or not.
  switch (item.test?.is) {
    case "tested":
      return { tone: "positive", words: "Tested" };
    case "changed":
      return { tone: "warning", words: "Changed since its test" };
    case "failed":
      return { tone: "risk", words: "Its test failed" };
    case "going":
      return { tone: "warning", words: "Testing" };
  }
  const s = item.state;
  if (s.is === "done") return null;
  if (s.is === "not_needed") return { tone: "neutral", words: "Not needed" };
  if (s.is === "waiting") {
    return { tone: "warning", words: s.waitingOn ? `Waiting on ${s.waitingOn}` : "Waiting" };
  }
  if (item.kind === "checks") {
    const n = item.lines.length;
    return { tone: "risk", words: n === 1 ? "1 problem" : `${n} problems` };
  }
  return { tone: "warning", words: item.side === "client" ? "To do" : "Ours to do" };
}

/** "Done by Dana Reyes, 28 Nov · from our call", "Set by the platform". */
export function stateLine(item: SetupListItem): string | null {
  const s = item.state;
  if (s.is === "waiting") {
    return s.since ? `Asked ${day(s.since)}` : null;
  }
  if (s.is !== "done") return null;
  if (s.how === "auto" || s.by === "platform") return null;
  const who = s.who ?? (s.by === "operator" ? "us" : s.by === "client" ? "the client" : null);
  const parts = [
    who ? `Done by ${who}` : "Done",
    s.at ? day(s.at) : null,
    s.how === "call" ? "from our call" : s.how === "sloan" ? "in a chat with Sloan" : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

export function GetItLiveTab({
  agentId,
  clientId,
  base,
  workflow,
  agent,
  latest,
  onChanged,
}: {
  agentId: string;
  clientId: string | null;
  base: string;
  /** The workflow Try it and the builder open on. */
  workflow: string;
  /** AS4: the agent and its latest version, for Test this version in place. */
  agent?: AgentSummary | undefined;
  latest?: ListedVersion | null | undefined;
  onChanged(): void;
}) {
  const list = useApi(setupRoutes.opsAgentSetupList, { params: { id: agentId } });
  // A test run going: the list is read again until it says how it went.
  const testing = list.data?.items.some((i) => i.test?.is === "going") ?? false;
  usePoll(list.reload, testing, TEST_POLL_MS, list.loading);
  if (list.error) {
    return (
      <div data-testid="agent-get-live-error">
        <ErrorNotice error={list.error} onRetry={list.reload} />
      </div>
    );
  }
  if (!list.data) {
    return (
      <div data-testid="agent-get-live-loading">
        <SkeletonRows rows={6} />
      </div>
    );
  }
  const data = list.data;
  const ours = data.items.filter((i) => i.side !== "client");
  const theirs = data.items.filter((i) => i.side === "client");
  const numbers = new Map(data.items.map((i, n) => [i.id, n + 1]));
  const place = { base, clientId, workflow };
  const changed = () => {
    list.reload();
    onChanged();
  };
  // Test this version runs the version the list reads, when the page holds its bundle.
  const listed = latest && data.version && latest.version.id === data.version.id ? latest : null;
  const test: TestProps = { agent: agent ?? null, listed, onStarted: () => list.reload() };
  return (
    <div className="flex flex-col gap-6" data-testid="agent-get-live">
      <Header data={data} onChanged={changed} />
      <div className="ds-card overflow-hidden" data-testid="agent-get-live-list">
        <Group title="Ours" note="What we do" testId="agent-get-live-ours" />
        {ours.map((i) => (
          <Item
            key={i.id}
            item={i}
            n={numbers.get(i.id) ?? 0}
            numbers={numbers}
            agentId={agentId}
            place={place}
            test={test}
            onChanged={changed}
          />
        ))}
        <Group
          title={possessive(data.clientName)}
          note={`What ${data.clientName} does, as they see it`}
          testId="agent-get-live-client"
        />
        {theirs.map((i) => (
          <Item
            key={i.id}
            item={i}
            n={numbers.get(i.id) ?? 0}
            numbers={numbers}
            agentId={agentId}
            place={place}
            test={test}
            onChanged={changed}
          />
        ))}
      </div>
      <p className="text-sm text-ink-muted">
        Pause, retire, the trial's minimums and the stage moves are on Versions, where Start trial
        still is.
      </p>
    </div>
  );
}

function possessive(name: string): string {
  return name.endsWith("s") ? `${name}'` : `${name}'s`;
}

function Header({ data, onChanged }: { data: AgentSetupList; onChanged(): void }) {
  const s = data.summary;
  const share = s.total === 0 ? 0 : Math.round((s.done / s.total) * 100);
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-4 rounded-md border border-line bg-surface px-5 py-4"
      data-testid="agent-get-live-head"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-ink">
          <span className="font-semibold" data-testid="agent-get-live-done">
            {s.doneWords}
          </span>{" "}
          <span className="text-ink-muted" data-testid="agent-get-live-holds">
            {s.holdWords}
          </span>
        </p>
        <div className="h-1 overflow-hidden rounded-full bg-line" aria-hidden="true">
          <div className="h-full bg-slate" style={{ width: `${share}%` }} />
        </div>
      </div>
      <PublishAndStart data={data} onChanged={onChanged} />
    </div>
  );
}

/**
 * Why the one button is off, in the list's words; null when it can be pressed. What holds the
 * trial on the list comes first; then Turn on's own check, which the list agrees with.
 */
export function publishHeld(
  data: Pick<AgentSetupList, "version" | "summary">,
  preview: Pick<TurnOnAnswer, "items"> | undefined,
): string | null {
  if (!data.version) return "It has no version yet.";
  const s = data.summary;
  const n = s.trial.ours + s.trial.client;
  if (n > 0) return `${n === 1 ? "1 item holds" : `${n} items hold`} it. ${s.holdWords}`;
  if (!preview) return "Checking it once more…";
  const held = preview.items.filter((i) => i.holds);
  if (held.length > 0) return `Not yet: ${held.map((i) => i.title).join("; ")}.`;
  return null;
}

/**
 * Publish and start the trial (AS4): Turn on for this client agent, for the version the list
 * reads. The trial signs every write; nothing here turns an approval off (invariant 8).
 */
// DECISION (AS4): the button follows the list. It is off while any item holds publishing or the
// trial, ours or the client's, though Turn on itself holds only on ours (a build's Turn on sheet
// still starts with the client's items open, as the owner had it on 2026-11-21): the list is
// where the trial waits, so the one button waits with it. Once the trial runs, the header says
// so instead of the button; a newer draft is published from Versions.
function PublishAndStart({ data, onChanged }: { data: AgentSetupList; onChanged(): void }) {
  const action = useAction();
  const [answer, setAnswer] = useState<TurnOnAnswer | null>(null);
  const running = data.stage === "trial" || data.stage === "signoff" || data.stage === "live";
  const clear = data.version !== null && data.summary.trial.ours + data.summary.trial.client === 0;
  // Turn on's own check, read only once the list says nothing holds it.
  const preview = useApi(
    apiRoutes.opsAgentTurnOnPreview,
    !running && clear ? { params: { id: data.agentId }, query: {} } : null,
  );
  const version = data.version;

  if (running) {
    return (
      <div className="flex max-w-sm flex-col items-end gap-1" data-testid="agent-get-live-started">
        <Badge tone="positive">{data.stage === "live" ? "Live" : "In its trial"}</Badge>
        <span className="text-right text-xs text-ink-muted">
          {data.stage === "live"
            ? `It is live at ${data.clientName}.`
            : `Every write waits for a signature at ${data.clientName} until they sign off.`}
        </span>
        {answer ? <Started answer={answer} /> : null}
      </div>
    );
  }

  // DECISION (AS4): a preview that fails to load doesn't keep the button off: Turn on checks the
  // same again when pressed and holds with its reasons (409), which are shown below it.
  const held = publishHeld(data, preview.data ?? (preview.error ? { items: [] } : undefined));
  async function start() {
    if (!version) return;
    setAnswer(null);
    const res = await action.call(apiRoutes.opsAgentTurnOn, {
      params: { id: data.agentId },
      body: { versionId: version.id },
    });
    if (res.ok) {
      setAnswer(res.data);
      onChanged();
    } else if (isCode(res.error, "turn_on_held")) {
      preview.reload();
      onChanged();
    }
  }
  const heldBy = isCode(action.error, "turn_on_held") ? heldItems(action.error) : [];
  return (
    <div className="flex max-w-sm flex-col items-end gap-1">
      <Button
        variant="primary"
        disabled={held !== null || action.busy}
        onClick={start}
        data-testid="agent-get-live-publish"
      >
        {action.busy ? "Starting…" : "Publish and start the trial"}
      </Button>
      <span className="text-right text-xs text-ink-muted" data-testid="agent-get-live-publish-why">
        {held ??
          (version?.status === "draft"
            ? `Publishes v${version.number} and starts the trial. Every write waits for a signature.`
            : `Starts the trial on v${version?.number ?? "?"}. Every write waits for a signature.`)}
      </span>
      {answer ? <Started answer={answer} /> : null}
      {action.error ? (
        <Notice tone="warning" testId="agent-get-live-publish-error">
          {heldBy.length > 0 ? `Not yet: ${heldBy.join("; ")}.` : errorText(action.error)}
        </Notice>
      ) : null}
    </div>
  );
}

/** What held Turn on, from its refusal's answer. */
function heldItems(error: unknown): string[] {
  const parsed = TurnOnAnswerSchema.safeParse(errorDetails(error));
  return parsed.success ? parsed.data.items.filter((i) => i.holds).map((i) => i.title) : [];
}

/** What Turn on did: the trial started, or what it still waits on (in the activation's words). */
function Started({ answer }: { answer: TurnOnAnswer }) {
  const v = `v${answer.version ?? "?"}`;
  if (answer.started) {
    return (
      <Notice tone="positive" testId="agent-get-live-publish-done">
        {answer.stage === "live"
          ? `${v} is published. It writes nothing, so it is live.`
          : `${v} is published and its trial has started: every write waits for a signature.`}
      </Notice>
    );
  }
  return (
    <Notice tone="warning" testId="agent-get-live-publish-waits">
      {`${v} is published. The trial hasn't started yet`}
      {answer.refused && answer.refused.length > 0 ? `: ${answer.refused.join("; ")}.` : "."}
    </Notice>
  );
}

function Group({ title, note, testId }: { title: string; note: string; testId: string }) {
  return (
    <div
      className="flex flex-wrap items-baseline justify-between gap-4 border-t border-line bg-surface-subtle px-5 py-3 first:border-t-0"
      data-testid={testId}
    >
      <h2 className="type-subheading text-ink">{title}</h2>
      <span className="text-sm text-ink-muted">{note}</span>
    </div>
  );
}

function FixLink({
  fix,
  place,
  numbers,
}: {
  fix: SetupListFix;
  place: { base: string; clientId: string | null; workflow: string };
  numbers: ReadonlyMap<string, number>;
}) {
  if (fix.kind === "link") {
    return (
      <Link to={fixPath(fix, place)} className="text-sm text-link">
        {fix.label}
      </Link>
    );
  }
  if (fix.kind === "run") {
    return (
      <Link to={`/ops/runs/${fix.runId}`} className="text-sm text-link">
        {fix.label}
      </Link>
    );
  }
  if (fix.kind === "item") {
    const n = numbers.get(fix.item);
    return (
      <a href={`#setup-item-${fix.item}`} className="text-sm text-link">
        {n ? `Go to item ${n}` : fix.label}
      </a>
    );
  }
  return null;
}

function Item({
  item,
  n,
  numbers,
  agentId,
  place,
  test,
  onChanged,
}: {
  item: SetupListItem;
  n: number;
  numbers: ReadonlyMap<string, number>;
  agentId: string;
  place: { base: string; clientId: string | null; workflow: string };
  test: TestProps;
  onChanged(): void;
}) {
  const done = item.state.is === "done";
  const pill = statePill(item);
  const line = stateLine(item);
  return (
    <div
      id={`setup-item-${item.id}`}
      className="grid grid-cols-[28px_1fr] gap-4 border-t border-line px-5 py-5"
      data-testid={`agent-get-live-item-${item.id}`}
      data-state={item.state.is}
      data-side={item.side}
    >
      <span
        className={`mt-px grid h-6 w-6 place-items-center rounded-full border font-mono text-xs ${
          done
            ? "border-positive bg-positive text-on-slate"
            : "border-line-strong bg-surface text-ink-muted"
        }`}
        title={done ? "Done" : `Item ${n}`}
      >
        {done ? "✓" : n}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-medium text-ink">{item.words.what}</h3>
          {pill ? (
            <Badge tone={pill.tone} testId={`agent-get-live-pill-${item.id}`}>
              {pill.words}
            </Badge>
          ) : null}
          {item.holds && !done ? (
            <span className="text-xs text-ink-muted">
              {item.holds === "publish"
                ? "Before publishing"
                : item.holds === "trial"
                  ? "Before the trial"
                  : "Before going live"}
            </span>
          ) : null}
        </div>
        <p className="text-sm text-ink-muted">{item.words.why}</p>
        {item.lines.length > 0 ? (
          <dl className="mt-2 grid grid-cols-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[180px_1fr]">
            {item.lines.map((l) => (
              <div
                key={`${l.label}: ${l.words}`}
                className="contents"
                data-testid="agent-get-live-line"
              >
                <dt className={l.done ? "text-ink-muted" : "font-medium text-ink"}>{l.label}</dt>
                <dd className="m-0 flex flex-wrap items-center gap-2 text-ink">
                  <span className={l.done ? "text-ink-muted" : undefined}>{l.words}</span>
                  {l.fix ? <FixLink fix={l.fix} place={place} numbers={numbers} /> : null}
                </dd>
              </div>
            ))}
          </dl>
        ) : null}
        {line ? <p className="text-sm text-ink-muted">{line}</p> : null}
        {item.fix && item.fix.kind !== "action" ? (
          <div className="mt-1">
            {item.fix.kind === "link" && !done ? (
              <Link
                to={fixPath(item.fix, place)}
                className={buttonClass("secondary", undefined, "sm")}
                data-testid={`agent-get-live-fix-${item.id}`}
              >
                {item.fix.label}
              </Link>
            ) : (
              <FixLink fix={item.fix} place={place} numbers={numbers} />
            )}
          </div>
        ) : null}
        {item.setup && !done ? (
          <RecordInPlace agentId={agentId} row={item.setup} onChanged={onChanged} />
        ) : null}
        {item.fix?.kind === "action" && item.fix.action === "test" && !done ? (
          <TestInPlace
            {...test}
            label={item.fix.label}
            fallback={fixPath({ kind: "link", to: "try", workflow: null, label: "" }, place)}
          />
        ) : null}
      </div>
    </div>
  );
}

interface TestProps {
  agent: AgentSummary | null;
  listed: ListedVersion | null;
  onStarted(): void;
}

/** Test this version, in place: the listed version's test run on the client's data. */
function TestInPlace({
  agent,
  listed,
  onStarted,
  label,
  fallback,
}: TestProps & { label: string; fallback: string }) {
  const [open, setOpen] = useState(false);
  if (!agent || !listed) {
    // The page doesn't hold the listed version's bundle: Try it opens on its workflow instead.
    return (
      <Link
        to={fallback}
        className={`${buttonClass("secondary", undefined, "sm")} mt-1 self-start`}
        data-testid="agent-get-live-test-try"
      >
        {label}
      </Link>
    );
  }
  if (!open) {
    return (
      <Button
        size="sm"
        className="mt-1 self-start"
        data-testid="agent-get-live-test-open"
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
    );
  }
  return (
    <TestRun
      agent={agent}
      live={listed.version}
      liveBundle={listed.bundle}
      listed
      onStarted={onStarted}
    />
  );
}

/** A client's question, answered on a call and recorded for them: who did it is kept. */
function RecordInPlace({
  agentId,
  row,
  onChanged,
}: {
  agentId: string;
  row: SetupRowView;
  onChanged(): void;
}) {
  const action = useAction();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(row.suggested ?? "");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<unknown>(undefined);

  async function record() {
    const res = await action.call(setupRoutes.opsSetupItem, {
      params: { id: agentId, itemId: row.id },
      body: value.trim() ? { value: value.trim() } : {},
    });
    if (res.ok) {
      setOpen(false);
      onChanged();
    }
  }

  async function send(files: File[]) {
    if (files.length === 0) return;
    setSending(true);
    setSendError(undefined);
    try {
      await sendSetupFiles(agentId, row.id, files);
      onChanged();
    } catch (e) {
      setSendError(e);
    } finally {
      setSending(false);
    }
  }

  if (row.kind === "file") {
    return (
      <div className="mt-1 flex flex-col gap-2">
        <label className="ds-btn ds-btn--ghost ds-btn--sm self-start">
          {sending ? "Sending…" : "Send a file for them"}
          <input
            type="file"
            className="sr-only"
            multiple
            disabled={sending}
            data-testid={`agent-get-live-file-${row.id}`}
            onChange={(e) => void send([...(e.target.files ?? [])])}
          />
        </label>
        {sendError ? <Notice tone="warning">{errorText(sendError)}</Notice> : null}
      </div>
    );
  }
  return (
    <div className="mt-1 flex flex-col gap-2">
      {open ? (
        <div className="flex flex-wrap items-end gap-2">
          <TextInput
            aria-label={row.label}
            data-testid={`agent-get-live-value-${row.id}`}
            value={value}
            maxLength={2000}
            placeholder={row.kind === "confirm" ? "A note (optional)" : "Their answer"}
            onChange={(e) => setValue(e.target.value)}
          />
          <Button
            size="sm"
            data-testid={`agent-get-live-save-${row.id}`}
            disabled={action.busy || (row.kind === "answer" && !value.trim())}
            onClick={record}
          >
            {action.busy ? "Saving…" : row.kind === "confirm" ? "Confirm" : "Save"}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          className="self-start"
          data-testid={`agent-get-live-record-${row.id}`}
          onClick={() => setOpen(true)}
        >
          Answer on a call
        </Button>
      )}
      {row.setsValue ? (
        <p className="text-xs text-ink-muted">The answer becomes the agent's setting.</p>
      ) : null}
      {action.error ? <Notice tone="warning">{errorText(action.error)}</Notice> : null}
    </div>
  );
}

/** Whether a client's own agent opens on its list: until it is live (a retired one never does). */
export function opensOnGetItLive(agent: Pick<AgentSummary, "stage" | "runStatus" | "testCopy">) {
  return !agent.testCopy && agent.stage !== "live" && agent.runStatus !== "retired";
}

type OpenBuild = { id: string; title: string; agentId: string | null; createdAt: string };

/**
 * The agent's open build, only while it is this agent's current draft: the build is the agent's,
 * and the agent has a draft newer than its live version, made since the build was opened. An old
 * open build (its draft published elsewhere, or none made) shows no banner.
 */
// DECISION (AS1): "current" is read from what the page has: the build's agent and when it was
// opened, and the agent's newest draft and when it was made. A draft made in the build's own
// transaction is made at the same instant, so it counts.
export function currentBuild<B extends OpenBuild>(
  build: B | null,
  agent: Pick<AgentSummary, "id" | "liveVersionId">,
  versions: readonly VersionSummary[],
): B | null {
  if (!build || build.agentId !== agent.id) return null;
  const { draft } = liveAndDraft(agent, versions);
  if (!draft) return null;
  return Date.parse(draft.createdAt) >= Date.parse(build.createdAt) ? build : null;
}

/** One line above the builder: how far the list is, and the way to it (and to the build). */
export function GetItLiveLine({
  agentId,
  base,
  build,
}: {
  agentId: string;
  base: string;
  build: { id: string; title: string } | null;
}) {
  const list = useApi(setupRoutes.opsAgentSetupList, { params: { id: agentId } });
  const s = list.data?.summary;
  return (
    <div
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border border-line bg-surface px-4 py-3"
      data-testid="agent-get-live-line"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        {build ? (
          <Link to={OPS_PATHS.build(build.id)} className="ui-back" data-testid="agent-back-build">
            Back to the build: {build.title}
          </Link>
        ) : null}
        <p className="text-sm text-ink">
          <span className="font-medium">Get it live</span>
          <span className="text-ink-muted"> · </span>
          <span className="text-ink-muted">
            {s ? `${s.doneWords} ${s.holdWords}` : "Checking the list…"}
          </span>
        </p>
      </div>
      <Link
        to={`${base}/live`}
        className={buttonClass("secondary", undefined, "sm")}
        data-testid="agent-get-live-open"
      >
        Open the list
      </Link>
    </div>
  );
}
