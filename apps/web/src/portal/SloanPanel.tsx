// v0.19 O6–O7 (ARCHITECTURE §10.15 "Home", "Talking to an owner", docs/plan.md §1.117): the chat
// beside any portal screen. The Sloan button at the top right opens the person's latest
// conversation with Sloan; "Ask Pia" opens their conversation with Pia, one of their agents. The
// head always says who you are talking to (name, role, and that it is a Mezonas agent), so nobody
// takes an agent for a person or one agent for another. Earlier conversations can be picked up,
// and the full history is at /sloan.
// AS6 (docs/agent-setup-plan.md §6): "Ask Sloan" on an item of an agent's setup list opens a new
// conversation told which agent and item it is about, with a context line ("About: <item> ·
// <agent>"); each message sent from it carries the item, so Sloan reads that item.

import { AREA_OWNER_WORDS, type PortalThread } from "@countersign/core";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { apiRoutes } from "../api/routes";
import { useApi, useApiClient } from "../api/useApi";
import { useI18n } from "../i18n/i18n";
import { AgentBadge } from "../ui/badges";
import { Button } from "../ui/primitives";
import { SideSheet } from "../ui/sheet";
import { PORTAL_PATHS } from "./paths";
import { Conversation } from "./screens/Sloan";

/** AS6: the setup item a conversation is about, with its names for the context line. */
export interface SloanAbout {
  agentId: string;
  itemId: string;
  item: string;
  agent: string;
}

/** Who the panel opens on, and with what in the box. */
export interface PanelOpen {
  /** One of the client's agents (an area owner); absent: Sloan. */
  ownerId?: string | undefined;
  prefill?: string | undefined;
  /** AS6: opened from a setup item: a new conversation with Sloan about it. */
  about?: SloanAbout | undefined;
}

interface PanelState {
  open: boolean;
  /** A conversation picked from the history; null: the newest with whoever it opened on. */
  threadId: string | null;
  ownerId: string | null;
  prefill: string;
  about: SloanAbout | null;
  /** Bumped on each open, so the box takes a new prefill. */
  key: number;
}

interface PanelApi {
  open(what?: string | PanelOpen): void;
  close(): void;
}

const PanelContext = createContext<PanelApi | null>(null);

/** Opens and closes the chat panel; a no-op outside the portal (tests that render one screen). */
export function useSloanPanel(): PanelApi {
  return useContext(PanelContext) ?? { open: () => {}, close: () => {} };
}

export function SloanPanelProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PanelState>({
    open: false,
    threadId: null,
    ownerId: null,
    prefill: "",
    about: null,
    key: 0,
  });
  const open = useCallback((what: string | PanelOpen = {}) => {
    const o: PanelOpen = typeof what === "string" ? { prefill: what } : what;
    setState((s) => ({
      open: true,
      threadId: null,
      // A setup item's question goes to Sloan, never to an area owner.
      ownerId: o.about ? null : (o.ownerId ?? null),
      prefill: o.prefill ?? "",
      about: o.about ?? null,
      key: s.key + 1,
    }));
  }, []);
  const close = useCallback(() => setState((s) => ({ ...s, open: false })), []);
  const api = useMemo(() => ({ open, close }), [open, close]);
  return (
    <PanelContext.Provider value={api}>
      {children}
      {state.open ? (
        <SloanPanel
          key={state.key}
          threadId={state.threadId}
          ownerId={state.ownerId}
          prefill={state.prefill}
          about={state.about}
          onPick={(threadId, keepAbout = false) =>
            setState((s) => ({
              ...s,
              threadId,
              key: s.key + 1,
              prefill: "",
              // The conversation a setup item started stays about it; another picked is not.
              about: keepAbout ? s.about : null,
            }))
          }
          onClose={close}
        />
      ) : null}
    </PanelContext.Provider>
  );
}

/** When a conversation was last active, newest first. */
const lastActive = (t: PortalThread) => Date.parse(t.lastMessageAt ?? t.createdAt);

function SloanPanel({
  threadId,
  ownerId,
  prefill,
  about,
  onPick,
  onClose,
}: {
  threadId: string | null;
  ownerId: string | null;
  prefill: string;
  about: SloanAbout | null;
  onPick: (threadId: string | null, keepAbout?: boolean) => void;
  onClose: () => void;
}) {
  const { t, fmt, locale } = useI18n();
  const api = useApiClient();
  const words = AREA_OWNER_WORDS[locale] ?? AREA_OWNER_WORDS.en;
  const threads = useApi(apiRoutes.portalThreads, { query: { subject: "account" } });
  const all = [...(threads.data?.threads ?? [])].sort((a, b) => lastActive(b) - lastActive(a));
  // DECISION (AS6): opened from a setup item, the panel starts a new conversation about it, so
  // what Sloan reads as "the item asked about" is never another conversation's.
  const [fresh, setFresh] = useState(about !== null && threadId === null);
  // The conversation shown: the one picked, else the newest with whoever the panel opened on.
  const picked = threadId ? all.find((th) => th.id === threadId) : undefined;
  const withWhom = picked ? (picked.owner?.id ?? null) : ownerId;
  const newest = all.find((th) => (th.owner?.id ?? null) === withWhom);
  const current = fresh ? null : (picked?.id ?? newest?.id ?? null);
  const shown = current ? all.find((th) => th.id === current) : undefined;
  // Who the person is talking to: the conversation's agent, else whoever the panel opened on
  // (from the client's agents, before a first conversation with it exists).
  const listed = useApi(apiRoutes.owners, withWhom ? {} : null);
  const fromList = listed.data?.owners.find((o) => o.id === withWhom);
  const owner =
    shown?.owner ??
    (withWhom ? all.find((th) => th.owner?.id === withWhom)?.owner : null) ??
    (fromList ? { name: fromList.name, role: words.role(words.functionOf[fromList.area]) } : null);
  const name = owner?.name ?? t("sloan.title");
  const role = owner?.role ?? words.assistant;

  async function start(): Promise<string | null> {
    const { thread } = await api.call(apiRoutes.portalStartThread, {
      body: { subject: "account", ...(withWhom ? { ownerId: withWhom } : {}) },
    });
    threads.reload();
    return thread.id;
  }

  return (
    // Owner, 2026-12-02: "the header and the footer are too big". One row like What if's: who,
    // the conversation, a new one and the full history; who they are in one small line under it.
    <SideSheet
      wide
      compact
      title={
        <span className="flex items-center gap-2">
          <AgentBadge name={name} size="sm" />
          {name}
        </span>
      }
      onClose={onClose}
      testId="portal-sloan-panel"
      actions={
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-1">
          {all.length > 0 ? (
            <select
              aria-label={t("sloan.past")}
              data-testid="portal-sloan-panel-history"
              className="ui-quiet-select"
              value={current ?? ""}
              onChange={(e) => {
                setFresh(false);
                onPick(e.target.value || null);
              }}
            >
              {fresh || !current ? <option value="">{t("sloanPanel.new")}</option> : null}
              {all.map((th) => (
                <option key={th.id} value={th.id}>
                  {`${th.owner?.name ?? t("sloan.title")} · ${fmt.date(th.lastMessageAt ?? th.createdAt)}`}
                </option>
              ))}
            </select>
          ) : null}
          <Button
            variant="ghost"
            size="sm"
            data-testid="portal-sloan-panel-new"
            onClick={() => setFresh(true)}
          >
            {t("sloanPanel.new")}
          </Button>
          <Link
            to={current ? `${PORTAL_PATHS.sloan}/${current}` : PORTAL_PATHS.sloan}
            className="ui-link px-1 text-sm"
            onClick={onClose}
            data-testid="portal-sloan-panel-page"
          >
            {t("sloanPanel.full")}
          </Link>
        </div>
      }
      tabs={
        <div className="flex flex-col gap-1 py-2">
          <p className="text-xs text-ink-muted" data-testid="portal-sloan-panel-who">
            {role} · {words.agentNote}
          </p>
          {about ? (
            <p className="text-sm text-ink-muted" data-testid="portal-sloan-panel-about">
              {t("sloanPanel.about", { item: about.item, agent: about.agent })}
            </p>
          ) : null}
        </div>
      }
    >
      <Conversation
        bare
        threadId={current}
        start={start}
        prefill={prefill}
        about={about ? { agentId: about.agentId, itemId: about.itemId } : undefined}
        onStarted={(id) => {
          setFresh(false);
          onPick(id, true);
        }}
      />
    </SideSheet>
  );
}
