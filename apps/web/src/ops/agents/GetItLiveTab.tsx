// A client agent's "Get it live" list (docs/agent-setup-plan.md §4.2, AS1; mock-up screen 2 in
// docs/design/agent-setup.html): where the agent page opens until it is live. One list the server
// holds (`GET /api/ops/agents/:id/setup-list`), read only but for the client's questions, which we
// record in place when the client answers us on a call (who did it is kept). The header says how
// far it is and what holds the trial, beside the one button, Publish and start the trial (AS4
// wires it; until then it says what holds it). Then ours, then the client's, each item with its
// state and its fix: in place where it is small, else a link to the place that fixes it. It
// replaces the activation problems, the setup checklist, the "Getting it live" card and the
// draft's validation box, which disagreed.
import {
  type AgentSetupList,
  type SetupListFix,
  type SetupListItem,
  type SetupRowView,
  setupRoutes,
} from "@countersign/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { AgentSummary, VersionSummary } from "../../api/routes";
import { sendSetupFiles } from "../../api/upload";
import { useApi } from "../../api/useApi";
import { EN } from "../../i18n/i18n";
import { Badge, Button, buttonClass, ErrorNotice, type Tone } from "../../ui/primitives";
import { SkeletonRows } from "../../ui/skeleton";
import { OPS_PATHS } from "../paths";
import { liveAndDraft } from "../versions";
import { errorText, Notice, TextInput, useAction } from "./ui";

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
  onChanged,
}: {
  agentId: string;
  clientId: string | null;
  base: string;
  /** The workflow Try it and the builder open on. */
  workflow: string;
  onChanged(): void;
}) {
  const list = useApi(setupRoutes.opsAgentSetupList, { params: { id: agentId } });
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
  return (
    <div className="flex flex-col gap-6" data-testid="agent-get-live">
      <Header data={data} />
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
            onChanged={changed}
          />
        ))}
      </div>
      <p className="text-sm text-ink-muted">
        Pause, retire, the trial's minimums and the stage moves are on Versions.
      </p>
    </div>
  );
}

function possessive(name: string): string {
  return name.endsWith("s") ? `${name}'` : `${name}'s`;
}

function Header({ data }: { data: AgentSetupList }) {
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
      <div className="flex flex-col items-end gap-1">
        {/* DECISION (AS1): the one button is drawn and stays off; AS4 wires it to Turn on. */}
        <Button variant="primary" disabled data-testid="agent-get-live-publish">
          Publish and start the trial
        </Button>
        <span className="text-xs text-ink-muted" data-testid="agent-get-live-publish-why">
          {s.trial.ours + s.trial.client > 0
            ? `${s.trial.ours + s.trial.client === 1 ? "1 item holds" : `${s.trial.ours + s.trial.client} items hold`} it.`
            : "Start the trial from Versions for now."}
        </span>
      </div>
    </div>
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
  onChanged,
}: {
  item: SetupListItem;
  n: number;
  numbers: ReadonlyMap<string, number>;
  agentId: string;
  place: { base: string; clientId: string | null; workflow: string };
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
      </div>
    </div>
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
