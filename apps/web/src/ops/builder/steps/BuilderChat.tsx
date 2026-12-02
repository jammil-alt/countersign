// The Builder beside the step builder (feedback, 2026-11-26: "Where is the builder? There is no
// builder in this screen. How do I engage it?"). The v4 builder's conversation went with it (#707);
// this is the same conversation on a step-model draft: a turn starts from what the chart shows
// (unsaved edits are saved as a draft version first, and the conversation carries on from it, with
// its turns, when the chart moved on), and the Builder's draft of this workflow comes back onto the chart as one
// undoable edit. Nothing is published here: the operator saves, tries and publishes as before.
// The conversation outlives a reload: its id is kept for the browser session, per agent.
// Check the steps (owner, 2026-11-30: "work with the builder in this stage") uses it too: on a
// draft, as here; on a list typed by hand, which has no agent yet, as a new agent's conversation
// that carries on from the steps on screen (`newAgent`), nothing saved until the build is drafted.
// DECISION: only this workflow comes back from the Builder's draft. A workflow it adds or changes
// elsewhere in the agent is in the conversation's draft, for the operator to open from the Build
// tab; the chart shows one workflow and its undo covers one.
import { canonicalJson, steps } from "@countersign/core";
import { useEffect, useState } from "react";
import type { ResponseOf } from "../../../api/client";
import { type AgentSummary, apiRoutes } from "../../../api/routes";
import { useApiClient } from "../../../api/useApi";
import { Icon } from "../../../ui/icons";
import { Button } from "../../../ui/primitives";
import { errorText, isCode, Notice, useAction } from "../../agents/ui";
import { BuilderMark, Composer, Turns } from "../chat";
import type { Workflow } from "./types";

type Detail = ResponseOf<typeof apiRoutes.opsBuilderSession>;

const CHAT_PREFIX = "countersign:builder-chat:";

function rememberedChat(agentId: string): string | null {
  try {
    return window.sessionStorage.getItem(`${CHAT_PREFIX}${agentId}`);
  } catch {
    return null;
  }
}

function rememberChat(agentId: string, sessionId: string | null) {
  try {
    if (sessionId) window.sessionStorage.setItem(`${CHAT_PREFIX}${agentId}`, sessionId);
    else window.sessionStorage.removeItem(`${CHAT_PREFIX}${agentId}`);
  } catch {
    // Storage may be blocked; the conversation then lasts as long as the page.
  }
}

/** This workflow in the conversation's draft (null slug: its first), if it reads in the step model. */
export function draftWorkflow(detail: Detail | null, slug: string | null): Workflow | null {
  const b = detail?.session.bundle as { workflows?: { slug: string; workflow: unknown }[] } | null;
  const entry = slug === null ? b?.workflows?.[0] : b?.workflows?.find((w) => w.slug === slug);
  if (!entry) return null;
  const p = steps.Workflow.safeParse(entry.workflow);
  return p.success ? p.data : null;
}

export interface BuilderSession {
  detail: Detail | null;
  /** The chart shows exactly the conversation's draft of this workflow. */
  inSync: boolean;
  busy: boolean;
  error: unknown;
  pending: string | null;
  send(text: string, options?: { focusStepId?: string | undefined }): Promise<boolean>;
  undo(turnId: string, changeId: string): Promise<void>;
  /** This agent's conversations, newest first (loaded when asked for). */
  past: Past[] | null;
  /** Past conversations can be listed (an agent's; a new agent has none to list). */
  hasPast: boolean;
  loadPast(): Promise<void>;
  /** Opens a past conversation; the next message carries it on from the chart as it is. */
  open(id: string): Promise<void>;
  /** Leaves this conversation: the next message starts a new one. */
  startNew(): void;
}

export type Past = ResponseOf<typeof apiRoutes.opsBuilderSessions>["sessions"][number];

/** A new agent's conversation: no agent yet, so it carries on from the steps on screen. */
export interface NewAgentChat {
  /** What the conversation is kept under for the browser session (the build's id). */
  key: string;
  name: string;
  clientId: string | null;
}

export function useBuilderSession({
  agent,
  newAgent,
  slug,
  workflow,
  ensureSaved,
  onDraft,
}: {
  /** The agent; null for a list with no agent yet (`newAgent`). */
  agent: AgentSummary | null;
  newAgent?: NewAgentChat | undefined;
  /** The workflow's slug in the draft; null for its first. */
  slug: string | null;
  /** What the chart shows now. */
  workflow: Workflow;
  /** The version the chart is saved as, saving unsaved edits first; null when saving failed. */
  ensureSaved(): Promise<{ id: string } | null>;
  /** The conversation's draft of this workflow, onto the chart. */
  onDraft(next: Workflow): void;
}): BuilderSession {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const action = useAction();
  const api = useApiClient();

  const [past, setPast] = useState<Past[] | null>(null);
  const key = agent ? agent.id : `new:${newAgent?.key ?? ""}`;

  // The conversation to come back to (owner, 2026-11-26: the history should follow you): this
  // tab's, else the newest open one this operator started about this agent, on any device. A
  // conversation another operator started is listed in Past conversations, never opened unasked.
  // biome-ignore lint/correctness/useExhaustiveDependencies: read once per agent.
  useEffect(() => {
    let live = true;
    const load = async () => {
      let id = rememberedChat(key);
      if (!id && agent) {
        const list = await api.call(apiRoutes.opsBuilderSessions, {
          query: { agent: agent.id, status: "open" },
        });
        id = list.sessions.find((s) => s.mine)?.id ?? null;
      }
      if (!id) return;
      const out = await api.call(apiRoutes.opsBuilderSession, { params: { id } });
      if (!live) return;
      if (out.session.status === "open") setDetail((now) => now ?? out);
      else rememberChat(key, null);
    };
    load().catch(() => rememberChat(key, null));
    return () => {
      live = false;
    };
  }, [key]);
  useEffect(() => {
    if (detail) rememberChat(key, detail.session.id);
  }, [key, detail]);

  const draft = draftWorkflow(detail, slug);
  const inSync = draft !== null && canonicalJson(draft) === canonicalJson(workflow);

  const take = (next: Detail) => {
    setDetail(next);
    const w = draftWorkflow(next, slug);
    if (w && canonicalJson(w) !== canonicalJson(workflow)) onDraft(w);
  };

  /**
   * The conversation to talk in: this one, brought up to the chart when the chart moved on (it is
   * saved, and the conversation carries on from that version with all its turns); a new one only
   * when there is none yet (feedback, 2026-11-26: the history was lost on every edit).
   */
  async function sessionId(): Promise<string | null> {
    if (detail && inSync) return detail.session.id;
    if (!agent) return newAgentSessionId();
    const from = await ensureSaved();
    if (!from) return null;
    if (detail && detail.session.status === "open") {
      const synced = await action.call(apiRoutes.opsSyncBuilderSession, {
        params: { id: detail.session.id },
        body: { fromVersionId: from.id },
      });
      if (!synced.ok) return null;
      setDetail(synced.data);
      return synced.data.session.id;
    }
    const res = await action.call(apiRoutes.opsStartBuilderSession, {
      body: { kind: "agent", agentId: agent.id, fromVersionId: from.id },
    });
    if (!res.ok) return null;
    setDetail(res.data);
    return res.data.session.id;
  }

  /** A new agent's conversation, brought up to the steps on screen (started when there is none). */
  async function newAgentSessionId(): Promise<string | null> {
    let id = detail && detail.session.status === "open" ? detail.session.id : null;
    if (!id) {
      const started = await action.call(apiRoutes.opsStartBuilderSession, {
        body: {
          kind: "agent",
          ...(newAgent?.name.trim() ? { name: newAgent.name.trim() } : {}),
          ...(newAgent?.clientId ? { clientId: newAgent.clientId } : {}),
        },
      });
      if (!started.ok) return null;
      id = started.data.session.id;
    }
    const synced = await action.call(apiRoutes.opsSyncBuilderSession, {
      params: { id },
      body: { workflow },
    });
    if (!synced.ok) return null;
    setDetail(synced.data);
    return id;
  }

  return {
    detail,
    inSync,
    busy: action.busy,
    error: action.error,
    pending,
    async send(text, options) {
      setPending(text);
      const id = await sessionId();
      if (!id) {
        setPending(null);
        return false;
      }
      const focusStepId = options?.focusStepId;
      const res = await action.call(apiRoutes.opsBuilderTurn, {
        params: { id },
        body: { text, ...(focusStepId ? { focusStepId } : {}) },
      });
      setPending(null);
      if (!res.ok) return false;
      take(res.data);
      return true;
    },
    past,
    hasPast: agent !== null,
    async loadPast() {
      if (!agent) return setPast([]);
      const out = await api.call(apiRoutes.opsBuilderSessions, { query: { agent: agent.id } });
      setPast(out.sessions);
    },
    async open(id) {
      const out = await api.call(apiRoutes.opsBuilderSession, { params: { id } });
      setDetail(out);
    },
    startNew() {
      setDetail(null);
      rememberChat(key, null);
    },
    async undo(turnId, changeId) {
      if (!detail || !inSync) return;
      const res = await action.call(apiRoutes.opsBuilderUndo, {
        params: { id: detail.session.id },
        body: { turnId, changeId },
      });
      if (res.ok) take(res.data);
    },
  };
}

/** The Builder's conversation, in the side drawer. */
export function BuilderChat({
  session,
  focus,
  prefill,
  intro = "It changes this draft on the chart, each change with its own Undo.",
  undoOff = "You've changed the workflow since. Undo it on the chart.",
  onClose,
}: {
  session: BuilderSession;
  /** Under its name: what it changes (the chart, or Check the steps' list). */
  intro?: string;
  /** Why Undo is off once the steps moved on. */
  undoOff?: string;
  /** The step open when the Builder was asked: each turn is about it until it is cleared. */
  focus?: { id: string; name: string } | null;
  /** Words for the box (an issue to fix), changed each time the host asks; sent by the person. */
  prefill?: { text: string; n: number } | null;
  onClose(): void;
}) {
  const turns = session.detail?.turns ?? [];
  const [about, setAbout] = useState(focus ?? null);
  const [showPast, setShowPast] = useState(false);
  const [pastError, setPastError] = useState<unknown>(null);
  const closed = session.detail?.session.status === "closed";
  // Another step opened beside it (Next, Previous): the conversation is about that one now.
  const focusId = focus?.id ?? null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the open step by its id.
  useEffect(() => {
    if (focusId) setAbout(focus ?? null);
  }, [focusId]);
  return (
    <aside aria-label="Builder" className="flex h-full min-h-0 flex-col" data-testid="builder-chat">
      {/* Owner, 2026-12-02: chat windows' heads and feet smaller, as What if's: one row here,
          what it changes said in the empty conversation instead. */}
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-2.5">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          <span className="flex items-center gap-2 text-base font-medium text-ink" title={intro}>
            <BuilderMark />
            Builder
          </span>
          <span className="flex flex-wrap gap-3 text-xs">
            {session.hasPast ? (
              <button
                type="button"
                className="ui-link text-slate underline"
                data-testid="builder-chat-past"
                aria-pressed={showPast}
                onClick={() => {
                  const next = !showPast;
                  setShowPast(next);
                  setPastError(null);
                  if (next) session.loadPast().catch(setPastError);
                }}
              >
                {showPast ? "Back to this conversation" : "Past conversations"}
              </button>
            ) : null}
            {session.detail ? (
              <button
                type="button"
                className="ui-link text-slate underline"
                data-testid="builder-chat-new"
                onClick={() => {
                  session.startNew();
                  setShowPast(false);
                }}
              >
                New conversation
              </button>
            ) : null}
          </span>
        </div>
        <Button
          variant="ghost"
          className="ds-btn--icon shrink-0"
          aria-label="Close"
          data-testid="builder-chat-close"
          onClick={onClose}
        >
          <Icon name="close" size={20} />
        </Button>
      </div>
      {showPast ? (
        <div
          className="relative flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-5 py-4"
          data-testid="builder-chat-past-list"
        >
          {pastError ? <Notice tone="warning">{errorText(pastError)}</Notice> : null}
          {session.past === null && !pastError ? (
            <p className="text-sm text-ink-muted">Loading…</p>
          ) : null}
          {session.past?.length === 0 ? (
            <p className="text-sm text-ink-muted">No conversations about this agent yet.</p>
          ) : null}
          <ul className="flex flex-col divide-y divide-line border border-line">
            {(session.past ?? []).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left hover:bg-surface-muted"
                  data-testid={`builder-chat-past-${p.id}`}
                  aria-current={p.id === session.detail?.session.id ? "true" : undefined}
                  onClick={() => {
                    session
                      .open(p.id)
                      .then(() => setShowPast(false))
                      .catch(setPastError);
                  }}
                >
                  <span className="text-sm text-ink">
                    {p.title || "Started, nothing asked yet"}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {new Date(p.updatedAt).toLocaleString(undefined, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {" · "}
                    {p.turns ?? 0} {(p.turns ?? 0) === 1 ? "message" : "messages"}
                    {p.mine === false ? " · another operator's" : ""}
                    {p.status === "closed" ? " · closed" : ""}
                    {p.id === session.detail?.session.id ? " · this one" : ""}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4">
          {closed ? (
            <Notice tone="warning" testId="builder-chat-closed">
              This conversation is closed. Your next message starts a new one from the chart as it
              is.
            </Notice>
          ) : session.detail && !session.inSync ? (
            <p className="text-xs text-ink-muted" data-testid="builder-chat-behind">
              The chart has changed since this conversation's last answer. Your next message carries
              it on from the chart as it is now.
            </p>
          ) : null}
          <Turns
            turns={turns}
            thread={{ stepId: about?.id ?? null }}
            busy={session.busy}
            pending={session.pending}
            {...(session.inSync ? { onUndo: session.undo } : {})}
            undoOff={undoOff}
            empty={
              <p className="text-sm text-ink-muted" data-testid="builder-chat-empty">
                {intro} Ask for a step, a fork or a rule, or ask why something is there. Approval
                stays on for every step that changes a tool; only you can switch it off.
              </p>
            }
          />
          {session.error ? (
            <Notice tone="warning" testId="builder-chat-error">
              {isCode(session.error, "builder_unavailable")
                ? `The Builder can't reach its model right now. ${errorText(session.error)}`
                : errorText(session.error)}
            </Notice>
          ) : null}
        </div>
      )}
      <div className="flex flex-col gap-2 border-t border-line px-4 py-2.5">
        {about ? (
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <span data-testid="builder-chat-focus">On “{about.name || "this step"}”</span>
            <button type="button" className="ui-link underline" onClick={() => setAbout(null)}>
              The whole workflow
            </button>
          </div>
        ) : null}
        <Composer
          key={prefill?.n ?? 0}
          initialText={prefill?.text ?? ""}
          testId="builder-chat-composer"
          placeholder="Add a step, change a rule, or ask why"
          compact
          busy={session.busy}
          onSend={(text) => session.send(text, about ? { focusStepId: about.id } : undefined)}
          clientId={session.detail?.session.clientId}
        />
      </div>
    </aside>
  );
}
