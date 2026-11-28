// The run's "Agent run" tab (owner, 2026-11-28: "a UI that allows to audit the decision process and
// even provide feedback that can get added to the memory md of the agent"): only the run's
// interaction with its supervisor, the area owner (ARCHITECTURE §10.11, §10.15, §10.26), in the
// order it happened. Each entry says what started it (a failed step, a checkpoint, a step that
// asked how to handle a case), what the owner decided and why, what it changed, who it asked and
// what they answered, and what it proposed. Each can be marked right or wrong, with words, and the
// feedback is added to the owner's notes (its Markdown memory file) as its next version.

import {
  type OversightDecisionView,
  OWNER_FEEDBACK_MAX,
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
import { OVERSIGHT_CAUSE_WORDS, OWNER_ACTION_WORDS } from "./words";

type RunDetail = ResponseOf<typeof apiRoutes.opsRun>;
type Item = RunDetail["inbox"][number];

/** One thing in the run's interaction with its owner, in the order it happened. */
export type AgentRunEntry =
  | { kind: "decision"; at: string; decision: OversightDecisionView; asked: Item | null }
  | { kind: "help"; at: string; item: Item }
  | { kind: "proposal"; at: string; item: Item };

const PROPOSAL_SUBJECTS = ["oversight_proposal", "exception_instruction"];

/** Whether an inbox item is a step asking a person how to handle a case (`needsHelp`). */
function isHelpAsk(item: Item): boolean {
  const node = item.payload.nodeId;
  return typeof node === "string" && node.endsWith(":help");
}

/** The run's interaction with its owner: decisions, the asks they made, steps' asks, proposals. */
export function agentRunEntries(
  oversight: readonly OversightDecisionView[],
  inbox: readonly Item[],
): AgentRunEntry[] {
  const byId = new Map(inbox.map((i) => [i.id, i]));
  const entries: AgentRunEntry[] = oversight.map((d) => ({
    kind: "decision",
    at: d.createdAt,
    decision: d,
    asked: d.inboxItemId ? (byId.get(d.inboxItemId) ?? null) : null,
  }));
  for (const item of inbox) {
    if (isHelpAsk(item)) entries.push({ kind: "help", at: item.createdAt, item });
    else if (item.subjectType && PROPOSAL_SUBJECTS.includes(item.subjectType)) {
      entries.push({ kind: "proposal", at: item.createdAt, item });
    }
  }
  return entries.sort((a, b) => a.at.localeCompare(b.at));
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
    const parts = [a.choice, a.note].filter((v): v is string => typeof v === "string" && !!v);
    if (parts.length > 0) return parts.join(": ");
    return JSON.stringify(answer);
  }
  if (typeof r.note === "string" && r.note.trim()) return r.note;
  if (r.approved === true) return "Approved";
  if (r.approved === false) return "Rejected";
  return null;
}

/** "6.1k" for 6,100 tokens. */
function tokens(n: number): string {
  return n >= 1000 ? `${Math.round(n / 100) / 10}k` : String(n);
}

export function AgentRun({
  runId,
  tenantId,
  owner,
  oversight,
  inbox,
  stepName,
}: {
  runId: string;
  tenantId: string;
  owner: RunOwnerView | null;
  oversight: readonly OversightDecisionView[];
  inbox: readonly Item[];
  /** A node's step name, from the workflow that ran. */
  stepName: (nodeId: string) => string | null;
}) {
  const entries = agentRunEntries(oversight, inbox);
  const who = owner ? owner.name : "The owner";
  return (
    <div className="flex flex-col gap-6" data-testid="ops-run-agent">
      <p className="text-sm text-ink-muted">
        {owner ? (
          <>
            {owner.name} owns {owner.area} for this client and watched this run. Mark what it did
            right or wrong; your words go into{" "}
            <Link to={`/ops/clients/${tenantId}/agents`} className="text-link underline">
              {owner.name}'s notes
            </Link>{" "}
            and every later review reads them.
          </>
        ) : (
          "No area owner watched this run, so there's nothing to add feedback to."
        )}
      </p>
      {entries.length === 0 ? (
        <EmptyState>
          {who} hasn't stepped in on this run. When a step fails, reaches a checkpoint or asks how
          to handle a case, what happened shows here.
        </EmptyState>
      ) : (
        <ol className="flex flex-col gap-4">
          {entries.map((e) => (
            <li key={e.kind === "decision" ? e.decision.id : e.item.id}>
              <EntryCard
                entry={e}
                who={who}
                stepName={stepName}
                feedback={
                  owner && e.kind === "decision" ? (
                    <Feedback
                      runId={runId}
                      ownerName={owner.name}
                      decisionId={e.decision.id}
                      step={stepName(e.decision.nodeId)}
                    />
                  ) : null
                }
              />
            </li>
          ))}
        </ol>
      )}
      {owner ? (
        <Card title="About the run as a whole" testId="ops-run-agent-overall">
          <div className="ui-card__body">
            <Feedback
              runId={runId}
              ownerName={owner.name}
              decisionId={null}
              step={null}
              divider={false}
            />
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function EntryCard({
  entry,
  who,
  stepName,
  feedback,
}: {
  entry: AgentRunEntry;
  who: string;
  stepName: (nodeId: string) => string | null;
  feedback: ReactNode;
}) {
  if (entry.kind === "decision") {
    const d = entry.decision;
    const answer = entry.asked ? answerWords(entry.asked.resolution) : null;
    return (
      <Card
        title={`${who}: ${OWNER_ACTION_WORDS[d.action]} ${OVERSIGHT_CAUSE_WORDS[d.cause]}`}
        meta={shortTime(d.createdAt)}
        testId={`ops-run-agent-decision-${d.id}`}
      >
        <div className="ui-card__body flex flex-col gap-3">
          <p className="text-sm text-ink-muted">
            {[
              stepName(d.nodeId) ?? d.nodeId,
              `review ${d.seq}`,
              d.model,
              usd(d.costUsd),
              `${tokens(d.tokensIn)} in / ${tokens(d.tokensOut)} out`,
            ].join(" · ")}
          </p>
          <Labeled label="Why">
            <p className="text-ink whitespace-pre-wrap">{d.note}</p>
          </Labeled>
          {d.action === "retry_with" ? (
            <BeforeAfter
              before={<pre className="ops-code">{JSON.stringify(d.inputBefore, null, 2)}</pre>}
              after={<pre className="ops-code">{JSON.stringify(d.inputAfter, null, 2)}</pre>}
              beforeLabel="Input before"
              afterLabel="Corrected input"
            />
          ) : null}
          {entry.asked ? (
            <Labeled label="Asked">
              <p className="text-ink">{entry.asked.title}</p>
              <p className="text-sm text-ink-muted">
                {answer ? `Answer: ${answer}` : `No answer yet (${entry.asked.status})`}
              </p>
            </Labeled>
          ) : null}
          {d.proposal ? (
            <Labeled label="Proposed">
              <p className="text-ink">{d.proposal.summary}</p>
            </Labeled>
          ) : null}
          {d.sources.length > 0 ? (
            <p className="text-sm text-ink-muted">Relied on: {d.sources.join(", ")}</p>
          ) : null}
          {feedback}
        </div>
      </Card>
    );
  }
  const item = entry.item;
  if (entry.kind === "help") {
    const node = String(item.payload.nodeId ?? "").replace(/:help$/, "");
    const tried = Array.isArray(item.payload.tried)
      ? item.payload.tried.filter((t): t is string => typeof t === "string")
      : [];
    const answer = answerWords(item.resolution);
    return (
      <Card
        title={`${stepName(node) ?? "A step"} asked how to handle a case`}
        meta={shortTime(item.createdAt)}
        testId={`ops-run-agent-help-${item.id}`}
      >
        <div className="ui-card__body flex flex-col gap-3">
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
              Kept as an instruction for this step: it follows it next time without asking.
            </p>
          ) : null}
        </div>
      </Card>
    );
  }
  const payload = item.payload;
  return (
    <Card
      title={item.title}
      meta={shortTime(item.createdAt)}
      testId={`ops-run-agent-proposal-${item.id}`}
    >
      <div className="ui-card__body flex flex-col gap-2">
        {typeof payload.case === "string" ? (
          <p className="text-sm text-ink">
            <span className="text-ink-muted">Case: </span>
            {payload.case}
          </p>
        ) : null}
        {typeof payload.instruction === "string" ? (
          <p className="text-sm text-ink">
            <span className="text-ink-muted">Instruction: </span>
            {payload.instruction}
          </p>
        ) : null}
        <p className="text-sm">
          <Tag>{item.status === "open" ? "Waiting for you" : item.status}</Tag>{" "}
          <Link to="/ops/inbox" className="text-link underline">
            Open in the inbox
          </Link>
        </p>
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
  divider = true,
}: {
  runId: string;
  ownerName: string;
  decisionId: string | null;
  step: string | null;
  /** A line above it, inside a decision's card. */
  divider?: boolean;
}) {
  const api = useApiClient();
  const [verdict, setVerdict] = useState<OwnerFeedbackVerdict | null>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [added, setAdded] = useState<{ version: number; line: string } | null>(null);
  const testId = `ops-run-agent-feedback-${decisionId ?? "run"}`;
  if (added) {
    return (
      <p className="text-sm text-ink" data-testid={`${testId}-added`}>
        Added to {ownerName}'s notes (version {added.version}): {added.line.replace(/^- /, "")}
      </p>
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
          ...(decisionId ? { decisionId, ...(step ? { step } : {}) } : {}),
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
    <div
      className={`flex flex-col gap-2${divider ? " border-t border-line pt-3" : ""}`}
      data-testid={testId}
    >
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
            <Button size="sm" onClick={() => setVerdict(null)}>
              Cancel
            </Button>
          </div>
        </>
      ) : null}
      {error ? <ErrorNotice error={error} /> : null}
    </div>
  );
}
