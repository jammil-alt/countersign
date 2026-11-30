// "Get <agent> ready" (docs/agent-setup-plan.md §5, AS5; mock-up screens 4 and 7): the lead's
// note, then what the agent needs from the client one item under the other like a short document,
// each a question with its answer in place, Done, Send to someone else (AS7) and Later, a tick box
// on the right for items that can be sent, and where it stands ("Waiting on Mark", "Done by
// Dana"). Groups: before the trial, before going live, optional. Next opens the next open item;
// nothing gates the order. The last screen says what happens next: the trial starts when the
// lead starts it, never by itself. Read from `GET /api/getting-started/agents/:id`; answered
// through Getting started's own routes (connect, the account check, seats, the checklist, the
// try, the scope) and "Who sends it work?". The client's words only (invariant 11).
// AS6 (§6): "Ask Sloan" in each item's right column, under the tick box, on every item, opens the
// chat about that item; an answer chosen there reads again here, and "Someone else" in the chat
// opens the item (`?item=`).
//
// AS7 (docs/agent-setup-plan.md §7; mock-up screens 4 to 6): Send to someone else on an item, or
// tick several and Send these, opens the send sheet; the list then says "Waiting on Mark · sent
// today", "Send again" after two days, and "Done by Mark". The colleague's link opens their items
// only (`/mine`): Done and Later on each, then "Thanks. Dana can see it's done."
import {
  type ClientAgentSetup,
  type ClientSetupGroup,
  type ClientSetupItem,
  gettingStartedRoutes,
  type PeopleChapterView,
  type SeatBody,
  type SeatView,
  setupRoutes,
} from "@countersign/core";
import { type ReactNode, useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { attachToMessage } from "../../../api/upload";
import { useApi, useApiClient } from "../../../api/useApi";
import { useI18n } from "../../../i18n/i18n";
import { useAssignedAgents } from "../../../session/session";
import { Field, Select, TextInput } from "../../../ui/forms";
import { Loaded, Page } from "../../../ui/page";
import {
  Badge,
  Button,
  buttonClass,
  Card,
  ErrorNotice,
  PageHeader,
  Tag,
} from "../../../ui/primitives";
import { PORTAL_PATHS } from "../../paths";
import { SETUP_ANSWERED_EVENT } from "../../SetupOffer";
import { useSloanPanel } from "../../SloanPanel";
import { SeatEditor } from "./PeopleChapter";
import { SendSheet } from "./SendSheet";

const GROUPS: readonly ClientSetupGroup[] = ["trial", "live", "optional"];

const isOpen = (i: ClientSetupItem) => i.state.is !== "done" && i.state.is !== "not_needed";

/** The open items in reading order, for Next. */
function openIds(setup: ClientAgentSetup): string[] {
  return setup.items.filter((i) => isOpen(i) && i.canAnswer).map((i) => i.id);
}

export function AgentSetupScreen({
  last = false,
  mine = false,
}: {
  last?: boolean;
  /** AS7: only the items sent to the person reading (their email's link). */
  mine?: boolean;
}) {
  const { agentId = "" } = useParams();
  const state = useApi(setupRoutes.portalAgentSetup, { params: { id: agentId } });
  return (
    <Page
      width="narrow"
      testId={last ? "agent-setup-next" : mine ? "agent-setup-mine" : "agent-setup"}
    >
      <Loaded state={state}>
        {(d) =>
          last ? (
            <WhatNext setup={d.setup} />
          ) : mine ? (
            <MineList initial={d.setup} reload={state.reload} />
          ) : (
            <SetupList initial={d.setup} reload={state.reload} />
          )
        }
      </Loaded>
    </Page>
  );
}

/** "today", else the day. */
function useWhen() {
  const { t, fmt } = useI18n();
  return (iso: string) =>
    new Date(iso).toDateString() === new Date().toDateString()
      ? t("agentSetup.today")
      : fmt.day(iso);
}

function SetupList({ initial, reload }: { initial: ClientAgentSetup; reload: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const sloan = useSloanPanel();
  // docs/plan.md §1.122: a client user limited to some agents has no Sloan.
  const limited = useAssignedAgents() !== null;
  const [params] = useSearchParams();
  const asked = params.get("item");
  const [setup, setSetup] = useState(initial);
  const [current, setCurrent] = useState<string | null>(
    () =>
      (asked && initial.items.some((i) => i.id === asked) ? asked : null) ??
      openIds(initial)[0] ??
      null,
  );
  const [ticked, setTicked] = useState<string[]>([]);
  const [sending, setSending] = useState<string[] | null>(null);
  const [sentWords, setSentWords] = useState<string | null>(null);
  useEffect(() => setSetup(initial), [initial]);
  // "Someone else" in the chat opens the item here.
  useEffect(() => {
    if (!asked) return;
    setCurrent(asked);
    document.getElementById(`agent-setup-item-${asked}`)?.scrollIntoView?.({ block: "center" });
  }, [asked]);
  // An answer chosen in a chat with Sloan reads again here.
  useEffect(() => {
    const on = (e: Event) => {
      const detail = (e as CustomEvent<{ agentId?: string }>).detail;
      if (!detail?.agentId || detail.agentId === initial.agentId) reload();
    };
    window.addEventListener(SETUP_ANSWERED_EVENT, on);
    return () => window.removeEventListener(SETUP_ANSWERED_EVENT, on);
  }, [initial.agentId, reload]);
  const needsPeople = setup.items.some(
    (i) => isOpen(i) && i.canAnswer && (i.kind === "seat" || i.kind === "senders"),
  );
  const people = useApi(gettingStartedRoutes.portalSetupPeople, needsPeople ? {} : null);

  /** The next open item after `from`, wrapping round; null when none is left. */
  const after = (from: string | null, list = setup): string | null => {
    const open = openIds(list).filter((id) => id !== from);
    if (open.length === 0) return null;
    const order = list.items.map((i) => i.id);
    const at = from ? order.indexOf(from) : -1;
    return open.find((id) => order.indexOf(id) > at) ?? open[0] ?? null;
  };
  const next = () => {
    const n = after(current);
    if (n) {
      setCurrent(n);
      document.getElementById(`agent-setup-item-${n}`)?.scrollIntoView?.({ block: "center" });
    } else navigate(PORTAL_PATHS.agentSetupNext(setup.agentId));
  };
  const changed = (fresh?: ClientAgentSetup) => {
    if (fresh) {
      setSetup(fresh);
      setCurrent(after(current, fresh));
    } else reload();
  };

  const s = setup.summary;
  const canSendAny = setup.items.some((i) => i.canSend);
  const mineCount = setup.items.filter((i) => i.sent?.toMe && isOpen(i)).length;
  const toSend = sending ? setup.items.filter((i) => sending.includes(i.id)) : [];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("agentSetup.title", { agent: setup.name })}
        subtitle={
          s.open > 0
            ? t("agentSetup.sub", { count: s.open, minutes: Math.max(1, s.minutes) })
            : t("agentSetup.subDone")
        }
      />

      {setup.about || setup.lead ? (
        <Card  testId="agent-setup-lead">
          <div className="border-l-2 border-copper pl-4">
            {setup.about ? <p className="text-ink">{setup.about}</p> : null}
            <p className="text-ink">{t("agentSetup.leadAsk")}</p>
            {setup.lead ? (
              <p className="mt-2 text-sm text-copper-ink">
                {t("agentSetup.lead", { name: setup.lead.name })}
              </p>
            ) : null}
          </div>
        </Card>
      ) : null}

      {sentWords ? (
        <p className="text-sm text-ink" role="status" data-testid="agent-setup-sent-note">
          {sentWords}
        </p>
      ) : null}

      {!setup.viewer.admin && mineCount > 0 ? (
        <p className="text-sm text-ink" data-testid="agent-setup-yours">
          {t("agentSetup.mine.yours", { count: mineCount })}{" "}
          <Link className="ui-link text-link" to={PORTAL_PATHS.agentSetupMine(setup.agentId)}>
            {t("agentSetup.mine.open")}
          </Link>
        </p>
      ) : null}

      {setup.viewer.admin || canSendAny ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm text-ink-muted" data-testid="agent-setup-ticked">
            {ticked.length > 0
              ? t("agentSetup.ticked", { count: ticked.length })
              : t("agentSetup.tickHint")}
          </span>
          <Button
            size="sm"
            disabled={ticked.length === 0}
            onClick={() => setSending(ticked)}
            data-testid="agent-setup-send-these"
          >
            {ticked.length > 0
              ? t("agentSetup.sendCount", { count: ticked.length })
              : t("agentSetup.sendThese")}
          </Button>
        </div>
      ) : (
        <p className="text-sm text-ink-muted" data-testid="agent-setup-read-only">
          {t("agentSetup.readOnly")}
        </p>
      )}

      <Card flush testId="agent-setup-items">
        {GROUPS.map((g) => {
          const items = setup.items.filter((i) => i.group === g);
          if (items.length === 0) return null;
          const left = items.filter(isOpen).length;
          return (
            <section key={g} data-testid={`agent-setup-group-${g}`}>
              <div className="flex items-baseline justify-between gap-4 border-t border-line bg-surface-subtle px-5 py-3 first:border-t-0">
                <h2 className="text-ink">{t(`agentSetup.group.${g}`)}</h2>
                <span className="text-sm text-ink-muted">
                  {g === "optional"
                    ? t("agentSetup.holdsNothing")
                    : t("agentSetup.left", { left, total: items.length })}
                </span>
              </div>
              {items.map((item) => (
                <Item
                  key={item.id}
                  n={setup.items.indexOf(item) + 1}
                  agentId={setup.agentId}
                  item={item}
                  current={item.id === current}
                  people={people.data?.people ?? null}
                  ticked={ticked.includes(item.id)}
                  onTick={(on) =>
                    setTicked(on ? [...ticked, item.id] : ticked.filter((x) => x !== item.id))
                  }
                  onOpen={() => setCurrent(item.id)}
                  onLater={() => setCurrent(after(item.id))}
                  onChanged={changed}
                  onAskSloan={
                    limited
                      ? null
                      : () =>
                          sloan.open({
                            about: {
                              agentId: setup.agentId,
                              itemId: item.id,
                              item: item.what,
                              agent: setup.name,
                            },
                            prefill: t("agentSetup.sloanPrefill"),
                          })
                  }
                  onSend={() => setSending([item.id])}
                />
              ))}
            </section>
          );
        })}
      </Card>

      <div className="flex flex-wrap items-center justify-end gap-3">
        {s.trialOpen === 0 ? (
          <span className="text-sm text-ink-muted" data-testid="agent-setup-all-done">
            {t("agentSetup.allDone")}
          </span>
        ) : null}
        <Button variant="primary" onClick={next} data-testid="agent-setup-next-button">
          {t("agentSetup.next")}
        </Button>
      </div>

      {sending && toSend.length > 0 ? (
        <SendSheet
          setup={setup}
          items={toSend}
          onClose={() => setSending(null)}
          onSent={(fresh, sent) => {
            setSending(null);
            setTicked([]);
            setSetup(fresh);
            setCurrent(after(current, fresh));
            setSentWords(
              t(sent.invited ? "agentSetup.sentInvited" : "agentSetup.sent", {
                count: sent.count,
                name: sent.to,
              }) + (sent.emailed ? "" : ` ${t("agentSetup.sentNoEmail", { name: sent.to })}`),
            );
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * AS7 (mock-up screen 6): the items sent to the person reading, alone: "Help set up <agent>", the
 * first open one current, each with Done and Later; then "Thanks. Dana can see it's done."
 */
function MineList({ initial, reload }: { initial: ClientAgentSetup; reload: () => void }) {
  const { t } = useI18n();
  const sloan = useSloanPanel();
  // docs/plan.md §1.122: a client user limited to some agents has no Sloan.
  const limited = useAssignedAgents() !== null;
  const [setup, setSetup] = useState(initial);
  useEffect(() => setSetup(initial), [initial]);
  const items = setup.items.filter((i) => i.sent?.toMe);
  const open = items.filter((i) => isOpen(i) && i.canAnswer);
  const [current, setCurrent] = useState<string | null>(() => open[0]?.id ?? null);
  const needsPeople = open.some((i) => i.kind === "seat" || i.kind === "senders");
  const people = useApi(gettingStartedRoutes.portalSetupPeople, needsPeople ? {} : null);
  const by = items.find((i) => i.sent?.by)?.sent?.by ?? null;
  const byFirst = by?.split(/\s+/)[0] ?? null;
  const me = setup.viewer.name?.split(/\s+/)[0] ?? null;
  const after = (from: string | null, list = setup) => {
    const ids = list.items.filter((i) => i.sent?.toMe && isOpen(i) && i.canAnswer).map((i) => i.id);
    const rest = ids.filter((id) => id !== from);
    const at = from ? ids.indexOf(from) : -1;
    return rest.find((id) => ids.indexOf(id) > at) ?? rest[0] ?? null;
  };
  const changed = (fresh?: ClientAgentSetup) => {
    if (fresh) {
      setSetup(fresh);
      setCurrent(after(current, fresh));
    } else reload();
  };

  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={t("agentSetup.mine.title", { agent: setup.name })} />
        <Card  testId="agent-setup-mine-none">
          <p className="text-ink">{t("agentSetup.mine.none")}</p>
          <Link className="ui-link text-sm text-link" to={PORTAL_PATHS.agentSetup(setup.agentId)}>
            {t("agentSetup.mine.all")}
          </Link>
        </Card>
      </div>
    );
  }
  const minutes = open.reduce((n, i) => n + i.minutes, 0);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("agentSetup.mine.title", { agent: setup.name })}
        subtitle={
          open.length > 0
            ? t(byFirst ? "agentSetup.mine.sub" : "agentSetup.mine.subNoOne", {
                count: open.length,
                name: byFirst ?? "",
                minutes: Math.max(1, minutes),
              })
            : undefined
        }
      />
      <Card flush testId="agent-setup-mine-items">
        {items.map((item, n) => (
          <Item
            key={item.id}
            n={n + 1}
            agentId={setup.agentId}
            item={{ ...item, canSend: false }}
            current={item.id === current}
            people={people.data?.people ?? null}
            ticked={false}
            onTick={() => {}}
            onOpen={() => setCurrent(item.id)}
            onLater={() => setCurrent(after(item.id))}
            onChanged={changed}
            onAskSloan={
              limited
                ? null
                : () =>
                    sloan.open({
                      about: {
                        agentId: setup.agentId,
                        itemId: item.id,
                        item: item.what,
                        agent: setup.name,
                      },
                      prefill: t("agentSetup.sloanPrefill"),
                    })
            }
            onSend={() => {}}
          />
        ))}
      </Card>
      {open.length === 0 ? (
        <Card  testId="agent-setup-mine-thanks">
          <h2 className="text-ink">
            {me ? t("agentSetup.mine.thanksName", { name: me }) : t("agentSetup.mine.thanks")}
          </h2>
          <p className="mt-1 text-ink-muted">
            {byFirst
              ? t("agentSetup.mine.seen", { name: byFirst })
              : t("agentSetup.mine.seenNoOne")}
          </p>
        </Card>
      ) : null}
    </div>
  );
}

function StateLine({ item }: { item: ClientSetupItem }) {
  const { t, fmt } = useI18n();
  const when = useWhen();
  const s = item.state;
  let words: string | null = null;
  const viaSloan = s.is === "done" && s.how === "sloan";
  if (s.is === "done") {
    if (s.by === "platform") words = t("agentSetup.state.platform");
    else if (s.by === "us") words = t("agentSetup.state.us");
    else if (s.who)
      words = s.at
        ? t("agentSetup.state.doneBy", { name: s.who, date: fmt.date(s.at) })
        : t("agentSetup.state.doneByName", { name: s.who });
    else words = t("agentSetup.state.done");
  } else if (s.is === "not_needed") words = t("agentSetup.state.notNeeded");
  else if (s.is === "waiting" && item.sent && !item.sent.toMe)
    words = t("agentSetup.state.sent", { name: item.sent.to, date: when(item.sent.at) });
  else if (s.is === "waiting" && s.waitingOn)
    words = s.since
      ? t("agentSetup.state.waitingSince", { name: s.waitingOn, date: fmt.date(s.since) })
      : t("agentSetup.state.waiting", { name: s.waitingOn });
  if (!words) return null;
  return (
    <p
      className={s.is === "waiting" ? "text-sm text-copper-ink" : "text-sm text-ink-muted"}
      data-testid={`agent-setup-state-${item.id}`}
    >
      {viaSloan ? `${words} · ${t("agentSetup.state.viaSloan")}` : words}
    </p>
  );
}

function Item({
  n,
  agentId,
  item,
  current,
  people,
  ticked,
  onTick,
  onOpen,
  onLater,
  onChanged,
  onAskSloan,
  onSend,
}: {
  n: number;
  agentId: string;
  item: ClientSetupItem;
  current: boolean;
  people: PeopleChapterView | null;
  ticked: boolean;
  onTick(on: boolean): void;
  onOpen(): void;
  onLater(): void;
  onChanged(fresh?: ClientAgentSetup): void;
  /** Null: this person has no Sloan. */
  onAskSloan: (() => void) | null;
  onSend(): void;
}) {
  const { t } = useI18n();
  const open = isOpen(item);
  const done = item.state.is === "done";
  return (
    <article
      id={`agent-setup-item-${item.id}`}
      data-testid={`agent-setup-item-${item.id}`}
      aria-current={current ? "step" : undefined}
      className={`grid grid-cols-[28px_minmax(0,1fr)_auto] gap-4 border-t border-line p-5 ${
        current ? "border-l-2 border-l-slate" : ""
      }`}
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 grid size-6 place-items-center rounded-full border text-xs ${
          done
            ? "border-positive bg-positive text-on-slate"
            : "border-line-strong bg-surface text-ink-muted"
        }`}
      >
        {done ? "✓" : n}
      </span>
      <div className="flex min-w-0 flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-ink">{item.what}</h3>
          {open && item.adminOnly ? <Tag>{t("agentSetup.adminOnly")}</Tag> : null}
          {open && !item.adminOnly ? (
            <Tag>{t("agentSetup.minutes", { count: item.minutes })}</Tag>
          ) : null}
          {item.state.is === "waiting" && item.state.waitingOn ? (
            <Badge tone="warning">
              {t("agentSetup.state.waiting", { name: item.state.waitingOn })}
            </Badge>
          ) : null}
        </div>
        {item.why ? <p className="text-sm text-ink-muted">{item.why}</p> : null}
        <Answer
          agentId={agentId}
          item={item}
          current={current}
          people={people}
          onOpen={onOpen}
          onLater={onLater}
          onChanged={onChanged}
          onSend={onSend}
        />
        <StateLine item={item} />
        {item.sent?.again && item.canSend ? (
          <Button
            size="sm"
            variant="link"
            className="self-start"
            onClick={onSend}
            data-testid={`agent-setup-send-again-${item.id}`}
          >
            {t("agentSetup.sendAgain")}
          </Button>
        ) : null}
      </div>
      <div className="flex flex-col items-end gap-2">
        {item.canSend ? (
          <input
            type="checkbox"
            className="size-4 accent-slate"
            aria-label={t("agentSetup.tick", { item: item.what })}
            checked={ticked}
            onChange={(e) => onTick(e.target.checked)}
            data-testid={`agent-setup-tick-${item.id}`}
          />
        ) : (
          <span className="size-4" aria-hidden="true" />
        )}
        {/* AS6: Ask Sloan, told which item and which agent; the same place on every item. */}
        <div data-testid={`agent-setup-sloan-${item.id}`} data-sloan-item={item.id}>
          {onAskSloan ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={onAskSloan}
              aria-label={t("agentSetup.askSloanAbout", { item: item.what })}
              data-testid={`agent-setup-ask-sloan-${item.id}`}
            >
              {t("agentSetup.askSloan")}
            </Button>
          ) : null}
        </div>
      </div>
    </article>
  );
}

/** The buttons under an item: its own first, then Send to someone else and Later. */
function Actions({
  item,
  children,
  onLater,
  onSend,
}: {
  item: ClientSetupItem;
  children?: ReactNode;
  onLater(): void;
  onSend(): void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {children}
      {item.canSend ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={onSend}
          data-testid={`agent-setup-send-${item.id}`}
        >
          {t("agentSetup.send")}
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="ghost"
        onClick={onLater}
        data-testid={`agent-setup-later-${item.id}`}
      >
        {t("agentSetup.later")}
      </Button>
    </div>
  );
}

function Answer({
  agentId,
  item,
  current,
  people,
  onOpen,
  onLater,
  onChanged,
  onSend,
}: {
  agentId: string;
  item: ClientSetupItem;
  current: boolean;
  people: PeopleChapterView | null;
  onOpen(): void;
  onLater(): void;
  onChanged(fresh?: ClientAgentSetup): void;
  onSend(): void;
}) {
  const { t, fmt } = useI18n();
  const api = useApiClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [note, setNote] = useState<string | null>(null);
  const a = item.answer;
  const open = isOpen(item);

  async function run(call: () => Promise<ClientAgentSetup | undefined>) {
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      onChanged(await call());
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const err = error ? <ErrorNotice error={error} /> : null;
  const shown = (body: ReactNode) => (
    <>
      {body}
      {note ? (
        <p className="text-sm text-ink-muted" data-testid={`agent-setup-note-${item.id}`}>
          {note}
        </p>
      ) : null}
      {err}
    </>
  );

  // What is done reads as done; anything open the person may not answer reads only.
  if (!item.canAnswer || !open) {
    if (a.kind === "inbound" && a.received) {
      return (
        <p className="text-sm text-ink">
          {t("agentSetup.inbound.arrived", {
            name: a.received.fromName ?? t("agentSetup.someone"),
            date: fmt.date(a.received.at),
          })}
        </p>
      );
    }
    if (a.kind === "try" && a.last) {
      return (
        <p className="text-sm text-ink">{t("agentSetup.try.last", { title: a.last.title })}</p>
      );
    }
    if (a.kind === "senders" && a.matches > 0) {
      return (
        <p className="text-sm text-ink">
          {t("agentSetup.senders.now", { count: a.matches, names: a.people.join(", ") })}
        </p>
      );
    }
    if (a.kind === "scope" && done(item)) {
      return (
        <Link className="ui-link text-sm text-link" to={PORTAL_PATHS.startLive(agentId)}>
          {t("agentSetup.scope.read")}
        </Link>
      );
    }
    return null;
  }

  switch (a.kind) {
    case "connect":
      return shown(
        <Actions item={item} onLater={onLater} onSend={onSend}>
          <Link
            className={buttonClass("primary", undefined, "sm")}
            to={PORTAL_PATHS.connector(a.connector, agentId)}
            data-testid={`agent-setup-connect-${item.id}`}
          >
            {t("agentSetup.connect")}
          </Link>
        </Actions>,
      );
    case "account":
      return shown(
        <Actions item={item} onLater={onLater} onSend={onSend}>
          <Button
            size="sm"
            variant="primary"
            working={busy}
            data-testid={`agent-setup-account-yes-${item.id}`}
            onClick={() =>
              void run(async () => {
                await api.call(gettingStartedRoutes.portalSetupToolConfirm, {
                  params: { connector: a.connector },
                  body: { what: "account" },
                });
                return undefined;
              })
            }
          >
            {t("agentSetup.account.yes")}
          </Button>
          <Link
            className={buttonClass("secondary", undefined, "sm")}
            to={PORTAL_PATHS.connector(a.connector, agentId)}
          >
            {t("agentSetup.account.change")}
          </Link>
        </Actions>,
      );
    case "seat": {
      const seat = people?.seats.find((s) => s.role === a.role) ?? null;
      if (!current || !seat || !people) {
        return (
          <Actions item={item} onLater={onLater} onSend={onSend}>
            <Button
              size="sm"
              variant="primary"
              onClick={onOpen}
              data-testid={`agent-setup-open-${item.id}`}
            >
              {t("agentSetup.pickPeople")}
            </Button>
          </Actions>
        );
      }
      return shown(
        <SeatAnswer
          seat={seat}
          view={people}
          busy={busy}
          onCancel={onLater}
          onSave={(body) =>
            run(async () => {
              await api.call(gettingStartedRoutes.portalSetupSeat, {
                params: { role: a.role },
                body,
              });
              return undefined;
            })
          }
        />,
      );
    }
    case "senders":
      if (!a.pickable) return null;
      if (!current || !people) {
        return (
          <>
            {a.matches > 0 ? (
              <p className="text-sm text-ink">
                {t("agentSetup.senders.now", { count: a.matches, names: a.people.join(", ") })}
              </p>
            ) : null}
            <Actions item={item} onLater={onLater} onSend={onSend}>
              <Button
                size="sm"
                variant="primary"
                onClick={onOpen}
                data-testid={`agent-setup-open-${item.id}`}
              >
                {t("agentSetup.pickPeople")}
              </Button>
            </Actions>
          </>
        );
      }
      return shown(
        <SendersAnswer
          item={item}
          view={people}
          busy={busy}
          onLater={onLater}
          onSend={onSend}
          onSave={(body) =>
            run(async () => {
              const out = await api.call(setupRoutes.portalAgentSetupSenders, {
                params: { id: agentId, itemId: item.id },
                body,
              });
              return out.setup;
            })
          }
        />,
      );
    case "inbound":
      if (!a.address) return null;
      return shown(
        <Actions item={item} onLater={onLater} onSend={onSend}>
          <Button
            size="sm"
            working={busy}
            data-testid={`agent-setup-sent-${item.id}`}
            onClick={() =>
              void run(async () => {
                const out = await api.call(setupRoutes.portalAgentSetup, {
                  params: { id: agentId },
                });
                const again = out.setup.items.find((i) => i.id === item.id);
                if (again && isOpen(again)) setNote(t("agentSetup.inbound.notYet"));
                return out.setup;
              })
            }
          >
            {t("agentSetup.inbound.sent")}
          </Button>
        </Actions>,
      );
    case "question":
      return shown(
        <QuestionAnswer
          agentId={agentId}
          item={item}
          onLater={onLater}
          onSend={onSend}
          onDone={() => onChanged()}
          onError={setError}
        />,
      );
    case "try":
      return (
        <Actions item={item} onLater={onLater} onSend={onSend}>
          <Link
            className={buttonClass("secondary", undefined, "sm")}
            to={PORTAL_PATHS.startSee(agentId)}
            data-testid={`agent-setup-try-${item.id}`}
          >
            {t("agentSetup.try.open")}
          </Link>
        </Actions>
      );
    case "scope":
      return (
        <Actions item={item} onLater={onLater} onSend={onSend}>
          <Link
            className={buttonClass("secondary", undefined, "sm")}
            to={PORTAL_PATHS.startLive(agentId)}
            data-testid={`agent-setup-scope-${item.id}`}
          >
            {t("agentSetup.scope.open")}
          </Link>
        </Actions>
      );
  }
}

const done = (i: ClientSetupItem) => i.state.is === "done";

/** A seat, picked in place with People's own editor. */
function SeatAnswer({
  seat,
  view,
  busy,
  onCancel,
  onSave,
}: {
  seat: SeatView;
  view: PeopleChapterView;
  busy: boolean;
  onCancel(): void;
  onSave(body: SeatBody): Promise<void>;
}) {
  const members = new Map(view.members.map((m) => [m.userId, m]));
  const contacts = new Map(view.contacts.map((c) => [c.id, c]));
  const nameOf = (id: string) =>
    members.get(id)?.name ?? members.get(id)?.email ?? contacts.get(id)?.name ?? id;
  return (
    <SeatEditor
      seat={seat}
      view={view}
      busy={busy}
      nameOf={nameOf}
      onCancel={onCancel}
      onSave={onSave}
    />
  );
}

/** "Who sends it work?": people from the team and the directory, picked and saved. */
function SendersAnswer({
  item,
  view,
  busy,
  onLater,
  onSend,
  onSave,
}: {
  item: ClientSetupItem;
  view: PeopleChapterView;
  busy: boolean;
  onLater(): void;
  onSend(): void;
  onSave(body: { contactIds?: string[]; userIds?: string[] }): Promise<void>;
}) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<{ id: string; user: boolean; name: string }[]>([]);
  const chosen = new Set(picked.map((p) => p.id));
  const team = view.members.filter((m) => !chosen.has(m.userId));
  const directory = view.contacts.filter((c) => !chosen.has(c.id));
  const a = item.answer;
  return (
    <div className="flex flex-col gap-3" data-testid={`agent-setup-senders-${item.id}`}>
      {a.kind === "senders" && a.matches > 0 ? (
        <p className="text-sm text-ink">
          {t("agentSetup.senders.now", { count: a.matches, names: a.people.join(", ") })}
        </p>
      ) : null}
      {picked.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {picked.map((p) => (
            <span
              key={p.id}
              className="inline-flex items-center gap-1 rounded-full border border-line px-2.5 py-0.5 text-sm text-copper-ink"
            >
              {p.name}
              <button
                type="button"
                className="text-ink-muted hover:text-ink"
                aria-label={t("setup.people.remove", { name: p.name })}
                onClick={() => setPicked(picked.filter((x) => x.id !== p.id))}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      ) : null}
      <Field label={t("agentSetup.senders.add")}>
        <Select
          value=""
          data-testid={`agent-setup-senders-add-${item.id}`}
          onChange={(e) => {
            const id = e.target.value;
            const m = team.find((x) => x.userId === id);
            const c = directory.find((x) => x.id === id);
            if (m) setPicked([...picked, { id, user: true, name: m.name ?? m.email }]);
            else if (c) setPicked([...picked, { id, user: false, name: c.name }]);
          }}
        >
          <option value="">{t("setup.people.choose")}</option>
          {team.length > 0 ? (
            <optgroup label={t("agentSetup.senders.team")}>
              {team.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name ?? m.email}
                </option>
              ))}
            </optgroup>
          ) : null}
          {directory.length > 0 ? (
            <optgroup label={t("agentSetup.senders.directory")}>
              {directory.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </optgroup>
          ) : null}
        </Select>
      </Field>
      <Actions item={item} onLater={onLater} onSend={onSend}>
        <Button
          size="sm"
          variant="primary"
          working={busy}
          disabled={picked.length === 0}
          data-testid={`agent-setup-done-${item.id}`}
          onClick={() =>
            void onSave({
              contactIds: picked.filter((p) => !p.user).map((p) => p.id),
              userIds: picked.filter((p) => p.user).map((p) => p.id),
            })
          }
        >
          {t("agentSetup.done")}
        </Button>
      </Actions>
    </div>
  );
}

/** A question of the template's: an answer, a confirm or a file, as the checklist takes them. */
function QuestionAnswer({
  agentId,
  item,
  onLater,
  onSend,
  onDone,
  onError,
}: {
  agentId: string;
  item: ClientSetupItem;
  onLater(): void;
  onSend(): void;
  onDone(): void;
  onError(e: unknown): void;
}) {
  const { t } = useI18n();
  const api = useApiClient();
  const row = item.answer.kind === "question" ? item.answer.row : null;
  const [value, setValue] = useState(row?.value ?? row?.suggested ?? "");
  const [busy, setBusy] = useState(false);
  if (!row) return null;

  async function send(body: { value?: string; files?: string[] }) {
    if (!row) return;
    setBusy(true);
    onError(null);
    try {
      await api.call(setupRoutes.portalSetupItem, {
        params: { id: agentId, itemId: row.id },
        body,
      });
      onDone();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(false);
    }
  }

  async function addFiles(files: File[]) {
    if (files.length === 0) return;
    try {
      const out = await attachToMessage(files);
      if (out.files.length > 0) await send({ files: out.files.map((f) => f.id) });
      if (out.refused.length > 0) onError(new Error(out.refused.join(" ")));
    } catch (e) {
      onError(e);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {row.kind === "file" ? null : row.options ? (
        <Select
          className="max-w-sm"
          aria-label={row.label}
          data-testid={`agent-setup-input-${item.id}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        >
          <option value="" />
          {row.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </Select>
      ) : (
        <TextInput
          className="max-w-sm"
          aria-label={row.label}
          data-testid={`agent-setup-input-${item.id}`}
          value={value}
          maxLength={2000}
          placeholder={row.kind === "answer" ? t("start.setup.answer") : t("start.setup.note")}
          onChange={(e) => setValue(e.target.value)}
        />
      )}
      {row.suggested && !row.done ? (
        <p className="text-sm text-ink-muted">
          {t("start.setup.suggested", { value: row.suggested })}
        </p>
      ) : null}
      <Actions item={item} onLater={onLater} onSend={onSend}>
        {row.kind === "file" ? (
          <label className={buttonClass("primary", undefined, "sm")}>
            {t("start.setup.addFile")}
            <input
              type="file"
              className="sr-only"
              multiple
              disabled={busy}
              data-testid={`agent-setup-file-${item.id}`}
              onChange={(e) => void addFiles([...(e.target.files ?? [])])}
            />
          </label>
        ) : (
          <Button
            size="sm"
            variant="primary"
            working={busy}
            disabled={row.kind === "answer" && !value.trim()}
            data-testid={`agent-setup-done-${item.id}`}
            onClick={() => void send(value.trim() ? { value: value.trim() } : {})}
          >
            {t("agentSetup.done")}
          </Button>
        )}
      </Actions>
    </div>
  );
}

/** The last screen (mock-up screen 7): what happens next, and only that. */
function WhatNext({ setup }: { setup: ClientAgentSetup }) {
  const { t } = useI18n();
  const ready = setup.summary.trialOpen === 0;
  const signers = setup.items.flatMap((i) =>
    i.answer.kind === "seat" && i.answer.seat === "signs"
      ? i.answer.who.filter((w) => !w.startsWith("backup "))
      : [],
  );
  const started = setup.stage !== null && setup.stage !== "bench";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={
          ready ? t("agentSetup.last.title", { agent: setup.name }) : t("agentSetup.last.titleOpen")
        }
        subtitle={
          ready
            ? t("agentSetup.last.sub", { client: setup.clientName })
            : t("agentSetup.last.subOpen", { count: setup.summary.trialOpen })
        }
      />
      <Card  testId="agent-setup-what-next">
        <div className="flex flex-col gap-4">
          <h2 className="text-ink">{t("agentSetup.last.heading")}</h2>
          <p className="text-ink">
            {started
              ? t("agentSetup.last.started")
              : setup.lead
                ? t("agentSetup.last.start", { lead: setup.lead.name })
                : t("agentSetup.last.startNoLead")}
          </p>
          <p className="text-ink">
            {signers.length > 0
              ? t("agentSetup.last.signsBy", { names: signers.join(", ") })
              : t("agentSetup.last.signs")}
          </p>
          <p className="text-ink">{t("agentSetup.last.end")}</p>
        </div>
      </Card>
      <div>
        <Link
          className={buttonClass("ghost", undefined, "sm")}
          to={PORTAL_PATHS.agentSetup(setup.agentId)}
        >
          {t("agentSetup.last.back")}
        </Link>
      </div>
    </div>
  );
}
