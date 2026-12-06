// `/sloan` and `/sloan/:id` (C6, docs/ui-plan.md): conversations with Sloan, the client's account
// agent (ARCHITECTURE §9.8, §11.2; docs/plan.md §1.38, §1.47). Each conversation is an account
// thread; a message starting with `/name` asks one of the client's agents. Changes Sloan drafts wait
// on the client admin's signature here and on the Desk; signing applies them through the portal's
// own code (`/api/account-changes/:id/resolve`). Sloan sees only what the portal shows and never
// loosens a rule (invariant 11): this page shows what the thread routes return and nothing else.
// Sloan is the one place to ask (QA round 1): "Ask for a change" (`?mode=change`) holds the
// requests to us that had their own page (`/requests` redirects there).
import {
  type GuideEntry,
  PORTAL_GUIDE,
  type PortalMessage,
  type PortalThread,
} from "@countersign/core";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { apiRoutes } from "../../api/routes";
import { attachToMessage } from "../../api/upload";
import { useApi, useApiClient } from "../../api/useApi";
import { voiceFor } from "../../api/voice";
import type { PlainKey } from "../../i18n/catalog";
import { useI18n } from "../../i18n/i18n";
import { InboxCard, isAccountChangeItem } from "../../inbox/InboxCard";
import { SourceLinks } from "../../records/SourceLinks";
import { useSession } from "../../session/session";
import { ActivityRow } from "../../ui/activity";
import { type AttachedFile, MessageFiles } from "../../ui/attach";
import { AgentBadge, PersonBadge } from "../../ui/badges";
import { AgentSaid, ChatLog, Composer, Thinking, YouSaid } from "../../ui/chat";
import { Select } from "../../ui/forms";
import { Icon } from "../../ui/icons";
import { Page, PageGrid, Section } from "../../ui/page";
import {
  Button,
  buttonClass,
  Card,
  cx,
  ErrorNotice,
  Loading,
  PageHeader,
  Tabs,
} from "../../ui/primitives";
import { Skeleton, SkeletonCard } from "../../ui/skeleton";
import { StatusChip } from "../../ui/status";
import { useRefreshInboxCount } from "../inboxCount";
import { PORTAL_PATHS } from "../paths";
import { type Backoff, useBackoffPoll } from "../poll";
import { SetupOfferButtons } from "../SetupOffer";
import { useSloanPanel } from "../SloanPanel";
import { agentChip } from "../status";
import { ChangeRequests } from "./Requests";

/** How often an open conversation looks for Sloan's answer while it waits for one. */
// Sloan's answer is asked for every 3 s at first, then less often up to 30 s, and never in a
// hidden tab (docs/audit-plan.md 2.7); a new message starts it again from 3 s.
const ANSWER_POLL: Backoff = { firstMs: 3_000, maxMs: 30_000 };

// S2.1 (overnight fixes, 2026-11-23): the panel stops waiting for an answer that doesn't come.
// DECISION: 3 minutes from when this page saw the message waiting (a Sloan answer takes well under
// one), or at once for a message already 30 minutes old by this browser's clock; a failed run's
// fixed message ends the wait sooner. "Check again" asks once more.
/** How long an open conversation waits for Sloan's answer before it says none came. */
export const ANSWER_WAIT_MS = 3 * 60_000;
/** A message this old (by the browser's clock) is not waited on at all. */
const STALE_MS = 30 * 60_000;

/** Whether the wait for an answer to `messageId` (sent at `sentAt`) has run out; null: no wait. */
function useAnswerWait(
  messageId: string | null,
  sentAt: string | null,
): {
  waiting: boolean;
  gaveUp: boolean;
  again: () => void;
} {
  const [seen, setSeen] = useState<{ id: string; at: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!messageId) return;
    setSeen((s) => (s?.id === messageId ? s : { id: messageId, at: Date.now() }));
  }, [messageId]);
  const since = seen?.id === messageId ? seen.at : Date.now();
  const stale = sentAt !== null && now - Date.parse(sentAt) >= STALE_MS;
  const gaveUp = !!messageId && (stale || now - since >= ANSWER_WAIT_MS);
  useEffect(() => {
    if (!messageId || gaveUp) return;
    const left = Math.max(0, since + ANSWER_WAIT_MS - Date.now());
    const timer = setTimeout(() => setNow(Date.now()), left + 50);
    return () => clearTimeout(timer);
  }, [messageId, since, gaveUp]);
  return {
    waiting: !!messageId && !gaveUp,
    gaveUp,
    again: () => {
      const at = Date.now();
      if (messageId) setSeen({ id: messageId, at });
      setNow(at);
    },
  };
}

/** What Sloan does and doesn't do, in the portal's words (ARCHITECTURE §9.8). */
const CAN: [PlainKey, boolean][] = [
  ["sloan.can.see", true],
  ["sloan.can.pause", true],
  ["sloan.can.draft", true],
  ["sloan.can.pass", true],
  ["sloan.can.never", false],
];

/** Questions to start from; each fills the box, nothing is sent until you send it. */
const STARTERS: PlainKey[] = [
  "sloan.starter.today",
  "sloan.starter.waiting",
  "sloan.starter.newAgent",
];

function newest(threads: readonly PortalThread[]): PortalThread | null {
  const at = (x: PortalThread) => Date.parse(x.lastMessageAt ?? x.createdAt);
  return [...threads].sort((a, b) => at(b) - at(a))[0] ?? null;
}

export function PortalSloanScreen() {
  const { t, fmt } = useI18n();
  const { id } = useParams();
  const [params] = useSearchParams();
  const changeMode = params.get("mode") === "change";
  const navigate = useNavigate();
  const api = useApiClient();
  const threads = useApi(apiRoutes.portalThreads, { query: { subject: "account" } });
  const list = threads.data?.threads ?? [];
  const current = id ?? newest(list)?.id ?? null;
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  async function start(): Promise<string | null> {
    setStarting(true);
    setError(null);
    try {
      const { thread } = await api.call(apiRoutes.portalStartThread, {
        body: { subject: "account" },
      });
      threads.reload();
      return thread.id;
    } catch (e) {
      setError(e);
      return null;
    } finally {
      setStarting(false);
    }
  }

  return (
    <Page testId="portal-sloan">
      <PageHeader
        leading={<AgentBadge name="Sloan" size="lg" />}
        title={t("sloan.title")}
        subtitle={t("sloan.subtitle")}
        actions={
          changeMode ? null : (
            <>
              {list.length > 1 ? (
                <Select
                  aria-label={t("sloan.past")}
                  data-testid="portal-sloan-past"
                  className="w-auto"
                  value={current ?? ""}
                  onChange={(e) => navigate(`${PORTAL_PATHS.sloan}/${e.target.value}`)}
                >
                  {[...list]
                    .sort(
                      (a, b) =>
                        Date.parse(b.lastMessageAt ?? b.createdAt) -
                        Date.parse(a.lastMessageAt ?? a.createdAt),
                    )
                    .map((th) => (
                      <option key={th.id} value={th.id}>
                        {t("sloan.pastItem", { date: fmt.date(th.createdAt) })}
                      </option>
                    ))}
                </Select>
              ) : null}
              <Button
                disabled={starting}
                data-testid="portal-sloan-new"
                onClick={() =>
                  void start().then((tid) => {
                    if (tid) navigate(`${PORTAL_PATHS.sloan}/${tid}`);
                  })
                }
              >
                {t("sloan.new")}
              </Button>
            </>
          )
        }
      />
      <div className="overflow-x-auto" data-testid="portal-sloan-modes">
        <Tabs
          items={[
            {
              to: current ? `${PORTAL_PATHS.sloan}/${current}` : PORTAL_PATHS.sloan,
              label: t("table.askSloan"),
              active: !changeMode,
            },
            { to: PORTAL_PATHS.sloanChange, label: t("sloan.mode.change"), active: changeMode },
          ]}
        />
      </div>
      {changeMode ? (
        <ChangeRequests />
      ) : (
        <>
          {error ? <ErrorNotice error={error} /> : null}
          {threads.error ? <ErrorNotice error={threads.error} onRetry={threads.reload} /> : null}
          <PageGrid rail={<SloanRail />}>
            {threads.loading && !threads.data ? (
              <Skeleton>
                <SkeletonCard lines={4} />
              </Skeleton>
            ) : (
              <Conversation
                key={current ?? "new"}
                threadId={current}
                start={start}
                onStarted={(tid) => navigate(`${PORTAL_PATHS.sloan}/${tid}`, { replace: true })}
              />
            )}
          </PageGrid>
        </>
      )}
    </Page>
  );
}

export function Conversation({
  threadId,
  start,
  onStarted,
  bare,
  prefill,
  about,
}: {
  threadId: string | null;
  start: () => Promise<string | null>;
  onStarted: (id: string) => void;
  /** In the side panel: no card around it, the box pinned to the panel's foot. */
  bare?: boolean;
  /** Text put in the box when the chat panel opens ("@Pia "; ARCHITECTURE v0.19 §10.15). */
  prefill?: string | undefined;
  /** AS6: the setup item each message sent here is about (Ask Sloan on it). */
  about?: { agentId: string; itemId: string } | undefined;
}) {
  const { t } = useI18n();
  const api = useApiClient();
  const [params] = useSearchParams();
  const [text, setText] = useState(() => prefill || (params.get("ask") ?? ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // Staging, 2026-12-01: "you don't see the prompt go up". Your words show at once, with the
  // answer on its way under them, until the stored message comes back in the list.
  const [pending, setPending] = useState<{ text: string; ids: readonly string[] } | null>(null);
  const messages = useApi(
    apiRoutes.portalThreadMessages,
    threadId ? { params: { id: threadId }, query: {} } : null,
  );
  const list = messages.data?.messages ?? [];
  const last = list[list.length - 1];
  const asked = last?.sender.you ? last : null;
  const wait = useAnswerWait(asked?.id ?? null, asked?.createdAt ?? null);
  // Shown until a message of yours that wasn't there when you sent it comes back.
  const sending =
    pending && !list.some((m) => m.sender.you && !pending.ids.includes(m.id)) ? pending : null;
  const waitingForAnswer = wait.waiting || sending !== null;
  useEffect(() => {
    if (pending && !sending) setPending(null);
  }, [pending, sending]);
  useBackoffPoll(messages.reload, waitingForAnswer, ANSWER_POLL, messages.loading, last?.id);

  // Opening a conversation reads it up to now.
  const marked = useRef<string | null>(null);
  useEffect(() => {
    if (!threadId || !messages.data || marked.current === threadId) return;
    marked.current = threadId;
    api.call(apiRoutes.portalReadThread, { params: { id: threadId } }).catch(() => {});
  }, [api, threadId, messages.data]);

  async function send(body: string, files: AttachedFile[]): Promise<boolean> {
    setBusy(true);
    setError(null);
    setPending({ text: body, ids: list.map((m) => m.id) });
    try {
      const id = threadId ?? (await start());
      if (!id) {
        setPending(null);
        return false;
      }
      await api.call(apiRoutes.portalPostMessage, {
        params: { id },
        body: { text: body, documents: files.map((f) => f.id), ...(about ? { about } : {}) },
      });
      if (threadId) messages.reload();
      else onStarted(id);
      return true;
    } catch (err) {
      setError(err);
      setPending(null);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const Frame = bare ? BareFrame : FlushCard;
  return (
    <Frame testId="portal-sloan-conversation">
      <div className={cx("flex flex-col gap-6", !bare && "ui-card__body", bare && "flex-1")}>
        {messages.error ? <ErrorNotice error={messages.error} onRetry={messages.reload} /> : null}
        {threadId && messages.loading && !messages.data ? <Loading /> : null}
        {list.length === 0 && !messages.loading && !sending ? (
          <p className="text-ink-muted" data-testid="portal-sloan-empty">
            {t("sloan.empty")}
          </p>
        ) : null}
        {list.length > 0 || waitingForAnswer ? (
          <ChatLog
            roomy
            follow={`${list.length}:${waitingForAnswer}:${sending ? 1 : 0}`}
            testId="portal-sloan-messages"
          >
            {list.map((m) => (
              <Message key={m.id} message={m} onAnswered={messages.reload} />
            ))}
            {sending ? (
              <YouSaid text={sending.text} above={t("sloan.you")} testId="portal-sloan-sending" />
            ) : null}
            {waitingForAnswer ? (
              <Thinking
                badge={<AgentBadge name={t("sloan.title")} size="sm" />}
                label={t("sloan.answering")}
                state="drafting"
                testId="portal-sloan-thinking"
              />
            ) : null}
          </ChatLog>
        ) : null}
        {wait.gaveUp ? (
          <div className="flex flex-wrap items-center gap-3" data-testid="portal-sloan-no-answer">
            <p className="text-sm text-ink-muted">{t("sloan.noAnswer")}</p>
            <Button
              size="sm"
              data-testid="portal-sloan-check-again"
              onClick={() => {
                wait.again();
                messages.reload();
              }}
            >
              {t("sloan.checkAgain")}
            </Button>
          </div>
        ) : null}
      </div>
      <div
        className={cx(
          "ui-composer",
          // Staging, 2026-12-01: the panel's padding under the box let the chat show through as
          // it scrolled; the box's ground now reaches the panel's foot.
          bare ? "sticky -bottom-4 flex flex-col gap-2 bg-surface pt-2 pb-4" : "ui-card__foot",
        )}
      >
        <Composer
          // In the side panel, a one-line box like What if's (owner, 2026-12-02).
          compact={bare}
          label={t("sloan.compose")}
          placeholder={t("sloan.compose")}
          busy={busy}
          value={text}
          onValueChange={setText}
          onSend={send}
          words={{
            // In the side panel the /agent hint rides on the send button's tooltip.
            hint: bare
              ? `${t("common.enterToSend")} ${t("sloan.commandHint")}`
              : t("common.enterToSend"),
            send: t("common.send"),
            sending: t("common.sending"),
          }}
          testId="portal-sloan-composer"
          inputTestId="portal-sloan-input"
          sendTestId="portal-sloan-send"
          attach={{
            upload: async (picked) => {
              try {
                return await attachToMessage(picked, (name) => t("attach.refused", { name }));
              } catch {
                throw new Error(t("attach.failed"));
              }
            },
            words: {
              attach: t("attach.add"),
              uploading: t("attach.uploading"),
              remove: t("attach.remove"),
              failed: t("attach.failed"),
            },
          }}
          voice={voiceFor("portal", null, {
            dictate: t("voice.dictate"),
            stop: t("voice.stop"),
            listening: t("voice.listening"),
            writing: t("voice.writing"),
            blocked: t("voice.blocked"),
            failed: t("voice.failed"),
          })}
          above={
            // In the side panel the starters show only before the first message (owner,
            // 2026-12-02: the footer was too big).
            bare && list.length > 0 ? undefined : (
              <div className="flex flex-wrap gap-1.5">
                {STARTERS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    className="ds-tag hover:border-line-strong"
                    onClick={() => setText(t(k))}
                  >
                    {t(k)}
                  </button>
                ))}
              </div>
            )
          }
        />
        {bare ? null : <p className="text-sm text-ink-muted">{t("sloan.commandHint")}</p>}
        {error ? <ErrorNotice error={error} /> : null}
      </div>
    </Frame>
  );
}

/** The conversation's frame in the side panel: a plain column, the panel is its card. */
function BareFrame({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="flex min-h-full flex-col gap-4" data-testid={testId}>
      {children}
    </div>
  );
}

/**
 * The guide entries an answer cites (`help:<id>`, as `account.help` names them), with a page to go
 * to. One that needs an agent (`/agents/:serviceId`) has none: the steps say how to get there.
 */
export function guideRefs(ids: readonly string[]): { entries: GuideEntry[]; rest: string[] } {
  const entries: GuideEntry[] = [];
  const rest: string[] = [];
  for (const id of ids) {
    const m = /^(?:help|guide)[:#](.+)$/.exec(id);
    const entry = m ? PORTAL_GUIDE.find((e) => e.id === m[1]) : undefined;
    if (!m) rest.push(id);
    else if (entry && !entry.path.includes(":") && !entries.includes(entry)) entries.push(entry);
  }
  return { entries, rest };
}

/**
 * Staging, 2026-12-01: Sloan named the page in its answer and its guide chip went nowhere. Each
 * page it cites is a button that opens it (and closes the side panel, when it is one).
 */
function GuideButtons({
  entries,
  messageId,
}: {
  entries: readonly GuideEntry[];
  messageId: string;
}) {
  const panel = useSloanPanel();
  if (entries.length === 0) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1.5" data-testid={`portal-sloan-go-${messageId}`}>
      {entries.map((e) => (
        <Link
          key={e.id}
          to={e.path}
          onClick={() => panel.close()}
          className={buttonClass("secondary", "gap-1.5", "sm")}
          data-testid={`portal-sloan-go-${messageId}-${e.id}`}
        >
          {e.title}
          <Icon name="arrow" size={14} />
        </Link>
      ))}
    </span>
  );
}

function Message({ message: m, onAnswered }: { message: PortalMessage; onAnswered: () => void }) {
  const { t, fmt } = useI18n();
  const you = m.sender.you;
  const name = m.sender.name ?? (m.sender.type === "agent" ? t("sloan.title") : t("sloan.mezonas"));
  // An agent's answer says who it is ("Pia · purchasing agent", ARCHITECTURE v0.19 §10.15).
  const above = [you ? t("sloan.you") : name, you ? null : m.sender.role, fmt.time(m.createdAt)]
    .filter((v): v is string => !!v)
    .join(" · ");
  const cited = guideRefs(m.sources);
  const sources = (
    <>
      <GuideButtons entries={cited.entries} messageId={m.id} />
      <SourceLinks ids={cited.rest} href={(id) => `/records/${id}`} />
    </>
  );
  if (you) {
    return (
      <div className="flex flex-col items-end gap-1" data-testid={`portal-sloan-message-${m.id}`}>
        {m.about ? (
          <p className="text-xs text-ink-muted" data-testid={`portal-sloan-about-${m.id}`}>
            {t("sloanPanel.about", { item: m.about.item, agent: m.about.agent })}
          </p>
        ) : null}
        <YouSaid text={m.text} above={above} mono={m.kind === "command"} />
        <MessageFiles
          files={m.documents}
          href={(id) => `/records/${id}`}
          testId={`portal-sloan-files-${m.id}`}
        />
        {sources}
      </div>
    );
  }
  const badge = m.sender.lead ? (
    <PersonBadge name={name} size="sm" />
  ) : m.sender.type === "agent" ? (
    <AgentBadge name={name} size="sm" />
  ) : (
    <PersonBadge name={name} size="sm" plain />
  );
  // An agent's words read as a chat reply; a person's stay as they wrote them.
  return (
    <AgentSaid
      badge={badge}
      above={above}
      text={m.text}
      asWritten={m.sender.type !== "agent"}
      mono={m.kind === "command"}
      testId={`portal-sloan-message-${m.id}`}
    >
      <MessageFiles files={m.documents} href={(id) => `/records/${id}`} />
      {m.offer ? (
        <SetupOfferButtons offer={m.offer} messageId={m.id} onAnswered={onAnswered} />
      ) : null}
      {sources}
    </AgentSaid>
  );
}

/** Changes Sloan drafted waiting on a signature, your team now, what Sloan can do, your lead. */
function SloanRail() {
  const { t } = useI18n();
  const api = useApiClient();
  const session = useSession();
  const refreshCount = useRefreshInboxCount();
  const role = session.tenants.find((x) => x.id === session.activeTenantId)?.role;
  const isAdmin = role === "client_admin";
  const inbox = useApi(apiRoutes.portalInbox, { query: { status: "open" } });
  const overview = useApi(apiRoutes.portalOverview);
  // §1.150: Sloan's own address and the account's number, where they're set up.
  const reach = useApi(apiRoutes.portalSloanReach);
  const changes = (inbox.data?.items ?? []).filter(isAccountChangeItem);

  return (
    <>
      {changes.length > 0 ? (
        <Section title={t("sloan.changes")} testId="portal-sloan-changes">
          {changes.map((item) => (
            <InboxCard
              key={item.id}
              item={item}
              runHref={item.runId ? `${PORTAL_PATHS.runs}/${item.runId}` : null}
              recordHref={(id) => `/records/${id}`}
              waitingOn={isAdmin ? null : t("sloan.adminSigns")}
              onResolve={
                isAdmin
                  ? async (body) => {
                      await api.call(apiRoutes.portalResolveAccountChange, {
                        params: { id: item.id },
                        body: {
                          decision: body.decision ?? "approve",
                          ...(body.note ? { note: body.note } : {}),
                        },
                      });
                      inbox.reload();
                      refreshCount();
                    }
                  : null
              }
            />
          ))}
        </Section>
      ) : null}

      <Section
        title={t("sloan.canTitle")}
        action={
          // What Sloan passes to us lands under "Ask for a change", with our answers.
          <Link
            to={PORTAL_PATHS.sloanChange}
            className="ui-link text-sm text-link hover:underline"
            data-testid="portal-sloan-requests"
          >
            {t("sloan.requests")}
          </Link>
        }
      >
        <Card flush testId="portal-sloan-can">
          {CAN.map(([k, yes]) => (
            <ActivityRow
              key={k}
              badge={<Icon name={yes ? "check" : "close"} className="text-ink-muted" />}
            >
              <span className={yes ? "text-sm" : "text-sm text-ink-muted"}>{t(k)}</span>
            </ActivityRow>
          ))}
        </Card>
      </Section>

      {reach.data && (reach.data.email || reach.data.phone) ? (
        <Section title={t("sloan.reach.title")}>
          <Card flush testId="portal-sloan-reach">
            {reach.data.email ? (
              <ActivityRow badge={<Icon name="email" className="text-ink-muted" />}>
                <span className="text-sm">
                  {t("sloan.reach.email")}{" "}
                  <a
                    href={`mailto:${reach.data.email}`}
                    className="ui-link text-link hover:underline break-all"
                    data-testid="portal-sloan-reach-email"
                  >
                    {reach.data.email}
                  </a>
                </span>
              </ActivityRow>
            ) : null}
            {reach.data.owners.map((o) => (
              <ActivityRow key={o.email} badge={<Icon name="email" className="text-ink-muted" />}>
                <span className="text-sm">
                  {o.name}{" "}
                  <a
                    href={`mailto:${o.email}`}
                    className="ui-link text-link hover:underline break-all"
                    data-testid="portal-sloan-reach-owner"
                  >
                    {o.email}
                  </a>
                </span>
              </ActivityRow>
            ))}
            {reach.data.phone ? (
              <ActivityRow badge={<Icon name="message" className="text-ink-muted" />}>
                <span className="text-sm">
                  {t("sloan.reach.text")}{" "}
                  <a
                    href={`sms:${reach.data.phone}`}
                    className="ui-link text-link hover:underline"
                    data-testid="portal-sloan-reach-phone"
                  >
                    {reach.data.phone}
                  </a>
                </span>
              </ActivityRow>
            ) : null}
            <p className="text-sm text-ink-muted">{t("sloan.reach.note")}</p>
          </Card>
        </Section>
      ) : null}

      {overview.data && overview.data.services.length > 0 ? (
        <Section title={t("sloan.team")}>
          <Card flush testId="portal-sloan-team">
            {overview.data.services.map((s) => (
              <ActivityRow
                key={s.id}
                badge={<AgentBadge name={s.name} seed={s.id} size="sm" />}
                to={PORTAL_PATHS.agent(s.id)}
                end={<StatusChip state={agentChip(s, t).state}>{agentChip(s, t).label}</StatusChip>}
              >
                {s.name}
              </ActivityRow>
            ))}
          </Card>
        </Section>
      ) : null}

      {session.lead ? (
        <div className="ui-leadnote" data-testid="portal-sloan-lead">
          <PersonBadge name={session.lead.name} line={t("nav.lead")} size="sm" />
          <p className="text-sm">{t("sloan.leadNote", { name: session.lead.name })}</p>
        </div>
      ) : null}
    </>
  );
}

/** The card this frame is when not bare: its content pads itself (`flush`). */
function FlushCard(props: Omit<Parameters<typeof Card>[0], "flush">) {
  return <Card flush {...props} />;
}
