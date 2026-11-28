// The run's "Supervisor run" tab (owner, 2026-11-28: "a UI that allows to audit the decision
// process and even provide feedback that can get added to the memory md of the agent… make it more
// step focused… list out all the steps and make them collapsible; steps that it did not interject
// or review just grey them out to show it was there but it did not need to review"). Every step
// of the workflow in order, each run of it (a for-each's items one by one) with the supervisor's
// (the area owner's, §10.11, §10.15, §10.26) verdict on it: approved after a review, stepped in,
// asked a person, stopped the run or flagged but not reviewed open at once; passed with nothing
// off, not watched and didn't run are greyed and closed. A step it stepped in on shows what it
// decided and why, the input it changed, who it asked and the answer, a step's own question about
// a case its plan didn't cover, and what it proposed. Any step it watched takes feedback (right
// call, wrong call or a note), added to the owner's notes, its Markdown memory file.

import {
  type OversightDecisionView,
  OWNER_FEEDBACK_MAX,
  type OwnerCheckView,
  type OwnerFeedbackVerdict,
  type RunOwnerView,
} from "@countersign/core";
import { type ReactNode, useState } from "react";
import { Link } from "react-router-dom";
import type { ResponseOf } from "../../api/client";
import { apiRoutes } from "../../api/routes";
import { useApiClient } from "../../api/useApi";
import { shortTime, usd } from "../../runs/format";
import { BeforeAfter } from "../../ui/activity";
import { TextArea } from "../../ui/forms";
import { Button, Card, EmptyState, ErrorNotice, Tag } from "../../ui/primitives";
import { type ChipState, StatusChip } from "../../ui/status";
import { parseNodeId } from "./checklist";
import { OVERSIGHT_CAUSE_WORDS, OWNER_ACTION_WORDS } from "./words";

type RunDetail = ResponseOf<typeof apiRoutes.opsRun>;
type Item = RunDetail["inbox"][number];
type Step = Pick<RunDetail["steps"][number], "id" | "nodeId" | "status" | "startedAt">;

/** The supervisor's verdict on one step. */
export type StepVerdict =
  | "passed"
  | "approved"
  | "stepped_in"
  | "asked"
  | "stopped"
  | "flagged"
  | "not_watched"
  | "not_run";

const VERDICT_CHIP: Record<StepVerdict, { state: ChipState; words: string }> = {
  passed: { state: "checked", words: "Passed" },
  approved: { state: "checked", words: "Approved after review" },
  stepped_in: { state: "running", words: "Stepped in" },
  asked: { state: "person", words: "Asked a person" },
  stopped: { state: "failed", words: "Stopped the run" },
  flagged: { state: "waiting", words: "Flagged, not reviewed" },
  not_watched: { state: "idle", words: "Not watched" },
  not_run: { state: "idle", words: "Didn't run" },
};

/** Verdicts the supervisor had nothing to do with: greyed, and closed until opened. */
const QUIET: StepVerdict[] = ["passed", "not_watched", "not_run"];

/** A step of the workflow that ran, in order (`stepModel.eachStep`), with how deep it sits. */
export interface PlannedStep {
  id: string;
  name: string;
  depth: number;
}

/** One step of the workflow (or one run of it), with everything the supervisor did about it. */
export interface SupervisedStep {
  /** The node it ran as (a for-each item's `<loop>:<i>:<step>`), else the step's id. */
  nodeId: string;
  name: string | null;
  depth: number;
  /** A for-each item's place (1, 2, …) when the step ran more than once. */
  item: number | null;
  ran: boolean;
  checks: OwnerCheckView[];
  decisions: OversightDecisionView[];
  /** The step's own questions about a case its plan didn't cover (`needsHelp`). */
  helps: Item[];
  /** Proposals that name this step (an exception's instruction to build in). */
  proposals: Item[];
  verdict: StepVerdict;
}

const PROPOSAL_SUBJECTS = ["oversight_proposal", "exception_instruction"];

/** The node a step's question came from (`<node>:help`), else null. */
function helpNode(item: Item): string | null {
  const node = item.payload.nodeId;
  return typeof node === "string" && node.endsWith(":help") ? node.slice(0, -":help".length) : null;
}

/** The verdict a step's checks, decisions and questions come to. */
export function stepVerdict(
  checks: readonly Pick<OwnerCheckView, "result">[],
  decisions: readonly Pick<OversightDecisionView, "action">[],
  helps: number,
): StepVerdict {
  if (decisions.some((d) => d.action === "stop")) return "stopped";
  if (helps > 0 || decisions.some((d) => d.action === "ask")) return "asked";
  if (decisions.some((d) => ["retry", "retry_with", "correct"].includes(d.action))) {
    return "stepped_in";
  }
  if (decisions.length > 0) return "approved";
  if (checks.some((c) => c.result === "flagged")) return "flagged";
  if (checks.some((c) => c.result === "clean" || c.result === "reviewed")) return "passed";
  return "not_watched";
}

/**
 * Every step of the workflow in its order, each run of it in the order it ran (a step that didn't
 * run on this path is there too, as `not_run`), then any node the workflow doesn't name; and the
 * proposals that name no step of the run.
 */
export function supervisedSteps(
  planned: readonly PlannedStep[],
  steps: readonly Step[],
  checks: readonly OwnerCheckView[],
  oversight: readonly OversightDecisionView[],
  inbox: readonly Item[],
): { steps: SupervisedStep[]; otherProposals: Item[] } {
  const ranOrder: string[] = [];
  const seen = new Set<string>();
  const add = (node: string) => {
    if (seen.has(node)) return;
    seen.add(node);
    ranOrder.push(node);
  };
  for (const s of [...steps].sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""))) {
    add(s.nodeId);
  }
  // A decision or question on a node no step row names (an older run) still gets its place.
  for (const d of oversight) add(d.nodeId.endsWith(":help") ? d.nodeId.slice(0, -5) : d.nodeId);
  for (const i of inbox) {
    const n = helpNode(i);
    if (n) add(n);
  }
  const proposals = inbox.filter((i) => i.subjectType && PROPOSAL_SUBJECTS.includes(i.subjectType));
  const placed = new Set<string>();
  const entry = (
    nodeId: string,
    at: { name: string | null; depth: number },
    item: number | null,
    ran: boolean,
  ): SupervisedStep => {
    const c = checks.filter((x) => x.nodeId === nodeId).sort((a, b) => a.attempt - b.attempt);
    // v0.26: the owner's first look at a step's question is recorded under `<node>:help`.
    const d = oversight.filter((x) => x.nodeId === nodeId || x.nodeId === `${nodeId}:help`);
    const h = inbox.filter((i) => helpNode(i) === nodeId);
    const p = proposals.filter((i) => i.payload.stepId === nodeId);
    for (const i of p) placed.add(i.id);
    return {
      nodeId,
      name: at.name,
      depth: at.depth,
      item,
      ran,
      checks: c,
      decisions: d,
      helps: h,
      proposals: p,
      verdict: ran ? stepVerdict(c, d, h.length) : "not_run",
    };
  };
  const byStep = new Map<string, string[]>();
  for (const node of ranOrder) {
    const id = parseNodeId(node).stepId;
    byStep.set(id, [...(byStep.get(id) ?? []), node]);
  }
  const used = new Set<string>();
  const out: SupervisedStep[] = [];
  for (const p of planned) {
    const nodes = byStep.get(p.id) ?? [];
    if (nodes.length === 0) out.push(entry(p.id, p, null, false));
    nodes.forEach((node, i) => {
      used.add(node);
      out.push(entry(node, p, nodes.length > 1 ? i + 1 : null, true));
    });
  }
  for (const node of ranOrder) {
    if (!used.has(node)) out.push(entry(node, { name: null, depth: 0 }, null, true));
  }
  return { steps: out, otherProposals: proposals.filter((i) => !placed.has(i.id)) };
}

/** What a person answered, in words: the answer itself, else their note, else the decision. */
export function answerWords(resolution: unknown): string | null {
  if (resolution === null || resolution === undefined) return null;
  if (typeof resolution === "string") return resolution;
  if (typeof resolution !== "object") return String(resolution);
  const r = resolution as Record<string, unknown>;
  const answer = r.answer;
  if (typeof answer === "string" && answer.trim()) return answer;
  if (answer && typeof answer === "object") {
    const a = answer as Record<string, unknown>;
    // A step's question (owner, 2026-11-28): the words, and whether they were for this once.
    if (typeof a.answer === "string" && a.answer.trim()) {
      return a.keep === "once" ? `${a.answer} (just this once)` : a.answer;
    }
    const parts = [a.choice, a.note].filter((v): v is string => typeof v === "string" && !!v);
    if (parts.length > 0) return parts.join(": ");
    return JSON.stringify(answer);
  }
  if (typeof r.note === "string" && r.note.trim()) return r.note;
  if (r.approved === true) return "Approved";
  if (r.approved === false) return "Rejected";
  return null;
}

/** Whether the person said to use their answer just this once. */
function keptOnce(resolution: unknown): boolean {
  const answer =
    resolution && typeof resolution === "object"
      ? (resolution as Record<string, unknown>).answer
      : null;
  return !!answer && typeof answer === "object" && (answer as { keep?: unknown }).keep === "once";
}

/** "6.1k" for 6,100 tokens. */
function tokens(n: number): string {
  return n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n);
}

const STEPPED_IN: StepVerdict[] = ["stepped_in", "asked", "stopped"];

/** How many steps the supervisor stepped in on (the tab's count). */
export function steppedInCount(list: readonly Pick<SupervisedStep, "verdict">[]): number {
  return list.filter((s) => STEPPED_IN.includes(s.verdict)).length;
}

export function SupervisorRun({
  runId,
  tenantId,
  owner,
  planned,
  steps,
  checks,
  oversight,
  inbox,
  stepName,
}: {
  runId: string;
  tenantId: string;
  owner: RunOwnerView | null;
  /** The workflow's steps in order. */
  planned: readonly PlannedStep[];
  steps: readonly Step[];
  checks: readonly OwnerCheckView[];
  oversight: readonly OversightDecisionView[];
  inbox: readonly Item[];
  /** A node's step name, for a node the workflow doesn't name. */
  stepName: (nodeId: string) => string | null;
}) {
  const { steps: list, otherProposals } = supervisedSteps(planned, steps, checks, oversight, inbox);
  const asked = new Map(inbox.map((i) => [i.id, i]));
  const who = owner ? owner.name : "The supervisor";
  const ran = list.filter((s) => s.ran);
  const watched = ran.filter((s) => s.verdict !== "not_watched");
  const reviewed = ran.filter((s) => !QUIET.includes(s.verdict) && s.verdict !== "flagged");
  const steppedIn = steppedInCount(ran);
  const flagged = ran.filter((s) => s.verdict === "flagged").length;
  // Open: what it reviewed or stepped in on, and what was flagged; the rest stay closed.
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const isOpen = (s: SupervisedStep) => open[s.nodeId] ?? !QUIET.includes(s.verdict);
  const setAll = (value: boolean) =>
    setOpen(Object.fromEntries(list.map((s) => [s.nodeId, value])));
  return (
    <div className="flex flex-col gap-6" data-testid="ops-run-supervisor">
      <div className="flex flex-col gap-1">
        <p className="text-ink" data-testid="ops-run-supervisor-summary">
          {watched.length === 0
            ? `${who} watched none of the ${ran.length} steps that ran.`
            : `${who} watched ${watched.length} of the ${ran.length} steps that ran, reviewed ${reviewed.length} and stepped in on ${steppedIn}${flagged ? `; ${flagged} flagged but not reviewed` : ""}. The greyed steps needed nothing.`}
        </p>
        <p className="text-sm text-ink-muted">
          {owner ? (
            <>
              {owner.name} supervises {owner.area} for this client. Mark any step's review right or
              wrong; your words go into{" "}
              <Link to={`/ops/clients/${tenantId}/agents`} className="text-link underline">
                {owner.name}'s notes
              </Link>{" "}
              and every later review reads them.
            </>
          ) : (
            "No area owner supervised this run, so there are no notes to add feedback to."
          )}
        </p>
      </div>
      {list.length === 0 ? (
        <EmptyState>No step has run yet.</EmptyState>
      ) : (
        <div className="flex flex-col gap-2">
          <div className="flex gap-2 self-end">
            <Button
              size="sm"
              onClick={() => setAll(true)}
              data-testid="ops-run-supervisor-open-all"
            >
              Expand all
            </Button>
            <Button
              size="sm"
              onClick={() => setAll(false)}
              data-testid="ops-run-supervisor-close-all"
            >
              Collapse all
            </Button>
          </div>
          <ol className="flex flex-col gap-2" data-testid="ops-run-supervisor-steps">
            {list.map((s, i) => (
              <li key={s.nodeId} style={{ marginLeft: `${Math.min(s.depth, 3) * 1.5}rem` }}>
                <StepCard
                  n={i + 1}
                  step={s}
                  name={
                    (s.name ?? stepName(s.nodeId) ?? s.nodeId) + (s.item ? ` · item ${s.item}` : "")
                  }
                  who={who}
                  runId={runId}
                  owner={owner}
                  asked={asked}
                  open={isOpen(s)}
                  onToggle={() => setOpen((was) => ({ ...was, [s.nodeId]: !isOpen(s) }))}
                />
              </li>
            ))}
          </ol>
        </div>
      )}
      {otherProposals.length > 0 ? (
        <div className="flex flex-col gap-3">
          {otherProposals.map((p) => (
            <ProposalCard key={p.id} item={p} />
          ))}
        </div>
      ) : null}
      {owner ? (
        <Card title="About the run as a whole" testId="ops-run-supervisor-overall">
          <div className="ui-card__body">
            <Feedback
              runId={runId}
              ownerName={owner.name}
              decisionId={null}
              step={null}
              testId="ops-run-supervisor-feedback-run"
              open
            />
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function StepCard({
  n,
  step,
  name,
  who,
  runId,
  owner,
  asked,
  open,
  onToggle,
}: {
  n: number;
  step: SupervisedStep;
  name: string;
  who: string;
  runId: string;
  owner: RunOwnerView | null;
  /** The run's inbox items by id: the questions decisions asked. */
  asked: ReadonlyMap<string, Item>;
  open: boolean;
  onToggle: () => void;
}) {
  const chip = VERDICT_CHIP[step.verdict];
  const quiet = QUIET.includes(step.verdict);
  const last = step.decisions.at(-1);
  const testId = `ops-run-supervisor-step-${step.nodeId}`;
  return (
    <Card
      dashed={quiet}
      {...(quiet ? { className: "opacity-70" } : {})}
      title={
        <span
          className={`flex flex-wrap items-center gap-2${quiet ? " text-ink-muted" : ""}`}
          data-quiet={quiet || undefined}
        >
          <span className="ds-num text-ink-muted">{n}</span>
          <span>{name}</span>
        </span>
      }
      meta={
        <StatusChip state={chip.state} testId={`${testId}-verdict`}>
          {chip.words}
        </StatusChip>
      }
      fold={{ open, onToggle, testId: `${testId}-fold` }}
      testId={testId}
    >
      {open ? (
        <div className="ui-card__body flex flex-col gap-3">
          {step.checks.length > 0 ? (
            <ul className="flex flex-col gap-0.5 text-sm text-ink-muted">
              {step.checks.map((c) => (
                <li key={c.id}>
                  {step.checks.length > 1 ? `Attempt ${c.attempt}: ` : ""}
                  {c.words}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink-muted">
              {step.verdict === "not_run"
                ? "This step didn't run: the run took another path."
                : `${who} wasn't asked to check this step.`}
            </p>
          )}
          {step.helps.map((h) => (
            <HelpBlock key={h.id} item={h} />
          ))}
          {step.decisions.map((d) => (
            <DecisionBlock key={d.id} decision={d} who={who} asked={asked} />
          ))}
          {step.proposals.map((p) => (
            <ProposalLine key={p.id} item={p} />
          ))}
          {owner && step.ran && step.verdict !== "not_watched" ? (
            <Feedback
              runId={runId}
              ownerName={owner.name}
              decisionId={last?.id ?? null}
              step={name}
              testId={`${testId}-feedback`}
              open={!quiet}
            />
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}

function DecisionBlock({
  decision: d,
  who,
  asked,
}: {
  decision: OversightDecisionView;
  who: string;
  asked: ReadonlyMap<string, Item>;
}) {
  return (
    <div
      className="flex flex-col gap-3 border-t border-line pt-3"
      data-testid={`ops-run-supervisor-decision-${d.id}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-ink">
          {who}: {OWNER_ACTION_WORDS[d.action]} {OVERSIGHT_CAUSE_WORDS[d.cause]}
        </p>
        <span className="text-sm text-ink-muted">{shortTime(d.createdAt)}</span>
      </div>
      <p className="text-sm text-ink-muted">
        {[
          `review ${d.seq}`,
          d.model,
          usd(d.costUsd),
          `${tokens(d.tokensIn)} in / ${tokens(d.tokensOut)} out`,
        ].join(" · ")}
      </p>
      <Labeled label="Why">
        <p className="whitespace-pre-wrap text-ink">{d.note}</p>
      </Labeled>
      {d.action === "retry_with" || d.action === "correct" ? (
        <BeforeAfter
          before={<pre className="ops-code">{JSON.stringify(d.inputBefore, null, 2)}</pre>}
          after={<pre className="ops-code">{JSON.stringify(d.inputAfter, null, 2)}</pre>}
          beforeLabel={d.action === "correct" ? "Result before" : "Input before"}
          afterLabel={d.action === "correct" ? "Corrected result" : "Corrected input"}
        />
      ) : null}
      {d.inboxItemId ? <AskedLine item={asked.get(d.inboxItemId) ?? null} /> : null}
      {d.proposal ? (
        <Labeled label="Proposed">
          <p className="text-ink">{d.proposal.summary}</p>
        </Labeled>
      ) : null}
      {d.sources.length > 0 ? (
        <p className="text-sm text-ink-muted">Relied on: {d.sources.join(", ")}</p>
      ) : null}
    </div>
  );
}

/** The question a decision asked and its answer, from the run's inbox items. */
function AskedLine({ item }: { item: Item | null }) {
  if (!item) {
    return (
      <p className="text-sm">
        <Link to="/ops/inbox" className="text-link underline">
          It asked a person
        </Link>
      </p>
    );
  }
  const answer = answerWords(item.resolution);
  return (
    <Labeled label="Asked">
      <p className="text-ink">{item.title}</p>
      <p className="text-sm text-ink-muted">
        {answer ? `Answer: ${answer}` : `No answer yet (${item.status})`}
      </p>
    </Labeled>
  );
}

function HelpBlock({ item }: { item: Item }) {
  const tried = Array.isArray(item.payload.tried)
    ? item.payload.tried.filter((t): t is string => typeof t === "string")
    : [];
  const answer = answerWords(item.resolution);
  return (
    <div
      className="flex flex-col gap-3 border-t border-line pt-3"
      data-testid={`ops-run-supervisor-help-${item.id}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-ink">The step asked how to handle a case its plan didn't cover</p>
        <span className="text-sm text-ink-muted">{shortTime(item.createdAt)}</span>
      </div>
      <Labeled label="Asked">
        <p className="text-ink">{item.title}</p>
      </Labeled>
      {tried.length > 0 ? (
        <Labeled label="It checked">
          <ul className="list-disc pl-5 text-sm text-ink">
            {tried.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </Labeled>
      ) : null}
      <Labeled label="Answer">
        <p className="text-ink">{answer ?? `No answer yet (${item.status})`}</p>
      </Labeled>
      {answer ? (
        <p className="text-sm text-ink-muted">
          {keptOnce(item.resolution)
            ? "Used just this once: not kept for next time."
            : "Kept as an instruction for this step: it follows it next time without asking."}
        </p>
      ) : null}
    </div>
  );
}

function ProposalLine({ item }: { item: Item }) {
  return (
    <p className="text-sm text-ink" data-testid={`ops-run-supervisor-proposal-${item.id}`}>
      <Tag>{item.status === "open" ? "Waiting for you" : item.status}</Tag> Proposed building it
      into the workflow:{" "}
      {typeof item.payload.instruction === "string" ? item.payload.instruction : item.title}{" "}
      <Link to="/ops/inbox" className="text-link underline">
        Open in the inbox
      </Link>
    </p>
  );
}

function ProposalCard({ item }: { item: Item }) {
  return (
    <Card title={item.title} meta={shortTime(item.createdAt)}>
      <div className="ui-card__body">
        <ProposalLine item={item} />
      </div>
    </Card>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs uppercase tracking-wide text-ink-muted">{label}</span>
      {children}
    </div>
  );
}

const VERDICTS: [OwnerFeedbackVerdict, string][] = [
  ["right", "Right call"],
  ["wrong", "Wrong call"],
  ["note", "Just a note"],
];

/** Right, wrong or a note, with words, added to the owner's notes. */
function Feedback({
  runId,
  ownerName,
  decisionId,
  step,
  testId,
  open: startOpen,
}: {
  runId: string;
  ownerName: string;
  decisionId: string | null;
  step: string | null;
  testId: string;
  /** Shown at once; else behind a "Give feedback" link (a step that passed). */
  open: boolean;
}) {
  const api = useApiClient();
  const [open, setOpen] = useState(startOpen);
  const [verdict, setVerdict] = useState<OwnerFeedbackVerdict | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [added, setAdded] = useState<{ version: number; line: string } | null>(null);
  if (added) {
    return (
      <p className="text-sm text-ink" data-testid={`${testId}-added`}>
        Added to {ownerName}'s notes (version {added.version}): {added.line.replace(/^- /, "")}
      </p>
    );
  }
  if (!open) {
    return (
      <button
        type="button"
        className="self-start text-sm text-link underline"
        onClick={() => setOpen(true)}
        data-testid={`${testId}-open`}
      >
        Give feedback
      </button>
    );
  }
  const save = async () => {
    if (!verdict || !text.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const out = await api.call(apiRoutes.opsRunOwnerFeedback, {
        params: { id: runId },
        body: {
          verdict,
          text: text.trim(),
          ...(decisionId ? { decisionId } : {}),
          ...(step ? { step } : {}),
        },
      });
      setAdded({ version: out.version, line: out.line });
    } catch (e) {
      setError(e);
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="flex flex-col gap-2" data-testid={testId}>
      <fieldset className="ds-seg self-start" aria-label="Was this right?">
        {VERDICTS.map(([v, words]) => (
          <button
            key={v}
            type="button"
            aria-pressed={verdict === v}
            data-testid={`${testId}-${v}`}
            onClick={() => setVerdict(v)}
          >
            {words}
          </button>
        ))}
      </fieldset>
      {verdict ? (
        <>
          <TextArea
            aria-label={`Feedback for ${ownerName}`}
            placeholder={
              verdict === "wrong"
                ? "What it should have done, so it does next time"
                : "What to keep doing, or what to know next time"
            }
            value={text}
            maxLength={OWNER_FEEDBACK_MAX}
            rows={2}
            autoSize
            onChange={(e) => setText(e.target.value)}
            data-testid={`${testId}-text`}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              working={saving}
              disabled={!text.trim()}
              onClick={save}
              data-testid={`${testId}-save`}
            >
              Add to {ownerName}'s notes
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setVerdict(null);
                if (!startOpen) setOpen(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </>
      ) : null}
      {error ? <ErrorNotice error={error} /> : null}
    </div>
  );
}
