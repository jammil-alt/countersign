// What if (docs/plan.md §1.253): a chat in a side sheet on a client agent's page, from its first
// draft to live. The operator describes a scenario; `opsAgentWhatIf` walks it through the
// version's outline (one model call, no run: nothing is read or written) and answers with a short
// narration and the path, step by step. Follow-ups carry the conversation. Nothing is kept: it
// lasts while the sheet is open. Its own chunk.
import {
  sopRoutes,
  WHAT_IF_MAX_TURNS,
  WHAT_IF_TEXT_MAX,
  type WhatIfResult,
  type WhatIfStage,
  type WhatIfTurn,
} from "@countersign/core";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { VersionSummary } from "../../api/routes";
import { Composer } from "../../ui/chat";
import { Icon } from "../../ui/icons";
import { Button, cx } from "../../ui/primitives";
import { SideSheet } from "../../ui/sheet";
import { errorText, Notice, useAction } from "./ui";

type Answer = Extract<WhatIfResult, { ok: true }>["answer"];

type Message =
  | { id: number; kind: "you"; text: string }
  | { id: number; kind: "answer"; answer: Answer; version: number }
  | { id: number; kind: "missed"; text: string };

export const WHAT_IF_EXAMPLES = [
  "The same invoice comes in twice.",
  "A document arrives from someone we've never dealt with.",
  "The amount is far higher than usual.",
  "Nobody answers for a week.",
] as const;

const STATUS_WORDS: Record<Answer["steps"][number]["status"], string> = {
  own: "On its own",
  waits: "Waits",
  skipped: "Skipped",
  stops: "Stops here",
};

/** An earlier answer as the model reads it back: the story and the path, short. */
export function answerText(a: Answer): string {
  const path = a.steps
    .map((s) => `${s.number} ${STATUS_WORDS[s.status].toLowerCase()}${s.why ? ` (${s.why})` : ""}`)
    .join("; ");
  const text = path ? `${a.narration} Path: ${path}.` : a.narration;
  return text.length > 1990 ? `${text.slice(0, 1989)}…` : text;
}

/**
 * The conversation sent with a new question: answered pairs only (a question we couldn't walk
 * through is left out), the newest that fit, then the question.
 */
export function whatIfTurns(messages: readonly Message[], question: string): WhatIfTurn[] {
  const pairs: WhatIfTurn[][] = [];
  for (let i = 0; i < messages.length - 1; i++) {
    const q = messages[i];
    const a = messages[i + 1];
    if (q?.kind === "you" && a?.kind === "answer") {
      pairs.push([
        { role: "you", text: q.text },
        { role: "answer", text: answerText(a.answer) },
      ]);
    }
  }
  const keep = Math.floor((WHAT_IF_MAX_TURNS - 1) / 2);
  return [...pairs.slice(-keep).flat(), { role: "you", text: question }];
}

function AnswerView({
  answer,
  version,
  open,
  onToggle,
  stepLink,
}: {
  answer: Answer;
  version: number;
  open: boolean;
  onToggle(open: boolean): void;
  stepLink: (stepId: string) => string;
}) {
  const waits = answer.steps.filter((s) => s.status === "waits").length;
  const skipped = answer.steps.filter((s) => s.status === "skipped").length;
  return (
    <div className="flex flex-col gap-3" data-testid="what-if-answer">
      <span className="eyebrow text-ink-muted">Simulated on v{version} · not a run</span>
      <p className="text-ink">{answer.narration}</p>
      {answer.steps.length ? (
        <details
          open={open}
          onToggle={(e) => onToggle((e.currentTarget as HTMLDetailsElement).open)}
          className="group"
        >
          <summary className="flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-ink-muted [&::-webkit-details-marker]:hidden">
            <Icon
              name="chevron-right"
              size={14}
              className="transition-transform group-open:rotate-90"
            />
            {answer.steps.length} {answer.steps.length === 1 ? "step" : "steps"} ·{" "}
            <span className="text-copper">
              {waits} {waits === 1 ? "waits" : "wait"} for a person
            </span>
            {skipped ? ` · ${skipped} skipped` : ""}
          </summary>
          <ol className="mt-2 overflow-hidden rounded-[var(--radius-md)] border border-line">
            {answer.steps.map((s) => {
              const link = s.stepId ? stepLink(s.stepId) : null;
              return (
                <li
                  key={s.number}
                  className={cx(
                    "flex gap-3 border-line px-3.5 py-2.5 text-sm [&+&]:border-t",
                    s.status === "waits" && "bg-copper-tint",
                    (s.status === "skipped" || s.status === "stops") && "text-ink-muted",
                  )}
                  data-testid={`what-if-step-${s.number}`}
                >
                  <span
                    className={cx(
                      "w-8 shrink-0 font-mono text-xs leading-5",
                      s.status === "waits" ? "text-copper-ink" : "text-ink-muted",
                    )}
                  >
                    {s.number}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    {link ? (
                      <Link to={link} className="text-ink hover:underline">
                        {s.what}
                      </Link>
                    ) : (
                      <span>{s.what}</span>
                    )}
                    {s.why ? <span className="text-xs text-ink-muted">{s.why}</span> : null}
                  </span>
                  <span
                    className={cx(
                      "shrink-0 text-right",
                      s.status === "waits" ? "font-medium text-copper-ink" : "text-ink-muted",
                    )}
                  >
                    {STATUS_WORDS[s.status]}
                  </span>
                </li>
              );
            })}
          </ol>
        </details>
      ) : null}
      {answer.gap ? (
        <div
          className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-risk-line bg-risk-tint px-3.5 py-2.5 text-sm text-risk-ink"
          data-testid="what-if-gap"
        >
          <span className="font-medium">Gap found</span>
          <span>{answer.gap}</span>
        </div>
      ) : null}
      {answer.assumed.length ? (
        <p className="text-sm text-ink-muted">Assumed: {answer.assumed.join(" ")}</p>
      ) : null}
    </div>
  );
}

export function WhatIfSheet({
  agentId,
  agentLive,
  live,
  draft,
  stepLinks,
  onClose,
}: {
  agentId: string;
  /** The agent is live: there is no "once live" reading. */
  agentLive: boolean;
  live: VersionSummary | null;
  draft: VersionSummary | null;
  /** A step's link in the builder, by its id. */
  stepLinks: (stepId: string) => string;
  onClose(): void;
}) {
  const action = useAction();
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [version, setVersion] = useState<number | null>(draft?.version ?? live?.version ?? null);
  const [stage, setStage] = useState<WhatIfStage>("now");
  const [openId, setOpenId] = useState<number | null>(null);
  const nextId = useRef(1);
  const body = useRef<HTMLDivElement>(null);

  // The newest message in sight.
  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls on each new message.
  useEffect(() => {
    const el = body.current?.parentElement;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length, action.busy]);

  async function ask(question: string) {
    const q = question.trim();
    if (!q || action.busy || version === null) return;
    const turns = whatIfTurns(messages, q);
    const you: Message = { id: nextId.current++, kind: "you", text: q };
    setMessages((m) => [...m, you]);
    setText("");
    const res = await action.call(sopRoutes.opsAgentWhatIf, {
      params: { id: agentId },
      body: { version, stage, turns },
    });
    if (!res.ok) {
      // The question stays; the error shows under the conversation.
      return;
    }
    const id = nextId.current++;
    const out: Message = res.data.ok
      ? { id, kind: "answer", answer: res.data.answer, version: res.data.version.number }
      : { id, kind: "missed", text: res.data.message };
    setMessages((m) => [...m, out]);
    // Only the newest answer's path stays open.
    if (out.kind === "answer") setOpenId(id);
  }

  function startOver() {
    setMessages([]);
    setText("");
    setOpenId(null);
    action.clear();
  }

  const versions = [draft, live].filter((v): v is VersionSummary => v !== null);

  return (
    <SideSheet
      title="What if"
      onClose={onClose}
      wide
      compact
      testId="what-if"
      actions={
        <>
          {versions.length > 1 ? (
            <select
              className="ui-quiet-select"
              aria-label="Version"
              value={version ?? ""}
              onChange={(e) => setVersion(Number(e.target.value))}
              data-testid="what-if-version"
            >
              {versions.map((v) => (
                <option key={v.id} value={v.version}>
                  v{v.version} {v.id === live?.id ? "live" : "draft"}
                </option>
              ))}
            </select>
          ) : version !== null ? (
            <span className="px-1 text-[13px] font-medium text-ink-muted">v{version}</span>
          ) : null}
          {agentLive ? null : (
            <>
              <span className="text-ink-muted" aria-hidden="true">
                ·
              </span>
              <select
                className="ui-quiet-select"
                aria-label="Read it as"
                value={stage}
                onChange={(e) => setStage(e.target.value as WhatIfStage)}
                data-testid="what-if-stage"
              >
                <option value="now">as it is now</option>
                <option value="live">once live</option>
              </select>
            </>
          )}
          <span className="flex-1" />
          {messages.length ? (
            <Button variant="ghost" size="sm" onClick={startOver} data-testid="what-if-start-over">
              Start over
            </Button>
          ) : null}
        </>
      }
      footer={
        <div className="w-full">
          <Composer
            compact
            label="Your scenario"
            placeholder="What would happen if…"
            value={text}
            onValueChange={setText}
            maxLength={WHAT_IF_TEXT_MAX}
            busy={action.busy}
            disabled={version === null}
            words={{
              send: "Ask",
              sending: "Walking it through…",
              hint: "Enter to ask, Shift+Enter for a new line",
            }}
            onSend={async (words) => {
              await ask(words);
              return true;
            }}
            inputTestId="what-if-input"
            sendTestId="what-if-ask"
          />
        </div>
      }
    >
      <div ref={body} className="flex min-h-full flex-col gap-5" data-testid="what-if-chat">
        {messages.length === 0 ? (
          <div className="my-auto flex flex-col gap-3" data-testid="what-if-empty">
            <p className="text-ink">
              Describe a situation this agent could meet, and we'll walk its steps and tell you what
              it would do.
            </p>
            <p className="text-sm text-ink-muted">It's not a run: nothing is read or written.</p>
            <div className="flex flex-col gap-1.5">
              {WHAT_IF_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  className="rounded-[var(--radius-md)] border border-line bg-surface px-3 py-2.5 text-left text-sm text-ink hover:border-line-strong"
                  onClick={() => void ask(ex)}
                  disabled={action.busy || version === null}
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) =>
            m.kind === "you" ? (
              <p
                key={m.id}
                className="max-w-[85%] self-end whitespace-pre-wrap rounded-[var(--radius-md)] bg-surface-subtle px-3.5 py-2.5 text-ink"
                data-testid="what-if-question"
              >
                {m.text}
              </p>
            ) : m.kind === "answer" ? (
              <AnswerView
                key={m.id}
                answer={m.answer}
                version={m.version}
                open={openId === m.id}
                onToggle={(o) => setOpenId((cur) => (o ? m.id : cur === m.id ? null : cur))}
                stepLink={stepLinks}
              />
            ) : (
              <p key={m.id} className="text-sm text-ink-muted" data-testid="what-if-missed">
                {m.text}
              </p>
            ),
          )
        )}
        {action.busy ? (
          <p className="flex items-center gap-2 text-sm text-ink-muted" data-testid="what-if-busy">
            <span className="h-2 w-2 rounded-full bg-slate" aria-hidden="true" />
            Walking the steps of v{version}…
          </p>
        ) : null}
        {action.error ? (
          <Notice tone="warning" testId="what-if-error">
            {errorText(action.error)}
          </Notice>
        ) : null}
      </div>
    </SideSheet>
  );
}
