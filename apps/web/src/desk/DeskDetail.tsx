// The Desk's open item (docs/design/prototype.html `#C3-Desk`, the SignCard on the right): what the
// agent asks, what changes before and after, the receipts, then the decision: Not now, Reject,
// Edit, Sign (or the answer, the code, "Done"). A batch (one step's changes) is signed together or
// in part. After a signature the card stays, with Undo while the undo window lasts. Every decision
// goes through the API's own routes; the screen never signs by itself (invariant 8).

import {
  DECIMAL_RE,
  type DeskItemState,
  EDITABLE_KINDS,
  isPlainObject,
  itemFingerprint,
  type LocalizedText,
  pickLocalized,
  type ToolDisplay,
  valueFromText,
} from "@countersign/core";
import { type ReactNode, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { isApiError } from "../api/client";
import { apiRoutes } from "../api/routes";
import { useApiClient } from "../api/useApi";
import type { PlainKey } from "../i18n/catalog";
import { type I18n, useI18n } from "../i18n/i18n";
import { ChangeTables } from "../inbox/ChangePanel";
import { changeHeading, connectorName, connectorOf } from "../inbox/change";
import {
  accountChangeFacts,
  ChangeEvidence,
  findingSteps,
  isAccountChangeItem,
  payloadFacts,
  quickAnswers,
  type ResolveInput,
  recordSaveFacts,
  suggestionFacts,
} from "../inbox/InboxCard";
import { LateAnswer } from "../inbox/LateAnswer";
import { OwnerThreadHistory } from "../inbox/OwnerThread";
import { DecisionReason, RejectReason } from "../inbox/RejectReason";
import { itemTitle } from "../inbox/titles";
import { UndiscussedLines } from "../inbox/Undiscussed";
import { packReviewCard } from "../packs/reviews";
import {
  ConnectionNotice,
  connectionNoticeOf,
  connectionRequestOf,
  InboxConnectionRequest,
} from "../portal/connectors/ChangeRequest";
import { PORTAL_PATHS } from "../portal/paths";
import { ReleaseCodeEntry } from "../portal/screens/AccessRelease";
import { SourceLinks } from "../records/SourceLinks";
import { useSession } from "../session/session";
import { BeforeAfter } from "../ui/activity";
import { AgentBadge } from "../ui/badges";
import { Field, TextArea, TextInput } from "../ui/forms";
import { Icon } from "../ui/icons";
import { Button, cx, ErrorNotice } from "../ui/primitives";
import { StatusChip } from "../ui/status";
import {
  type DeskEntry,
  type DeskItem,
  isBatch,
  isSnoozed,
  needOf,
  signedInput,
  snoozeTimes,
  undoable,
  undoLeft,
  withState,
} from "./model";
import { DeskWorksheet } from "./Worksheet";

/** What this person did on the card, for its words after ("Approved by you"). */
type Decision = "signed" | "rejected" | "answered" | "declined" | "done" | "snoozed";

/** Payload keys the Desk shows in its own way, never as a raw fact. */
const DESK_PLUMBING = new Set([
  "whyApproval",
  "edited",
  "choices",
  "undos",
  "snoozes",
  "directorySuggestion",
  "accountChange",
  "accessRelease",
  // §1.121: a form request's form, shown as its own section.
  "form",
  // B3: the decisions its step rests on that nobody has discussed, shown as their own lines.
  "undiscussed",
  // Round 4 D (§1.211): the second check and the threshold, shown in the evidence panel.
  "verification",
  "threshold",
  // v0.25 (§10.26): the owner's question's review and lookups, shown as its conversation.
  "oversight",
  "ownerLookups",
]);

export function DeskDetail({
  entry,
  canSign,
  onChanged,
  sourceNames,
}: {
  entry: DeskEntry;
  /** S5.6: the cited records' names, by id, as the lists served them. */
  sourceNames?: Readonly<Record<string, string>> | undefined;
  /** False for a viewer: they see the card, never its buttons (the API refuses them too). */
  canSign: boolean;
  /** After any action: the lists and the shell's Desk count reload. */
  onChanged: () => void;
}) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const api = useApiClient();
  const [items, setItems] = useState(entry.items);
  const [decision, setDecision] = useState<Decision | null>(null);
  // QA2 WR7: the reason this person gave with their rejection, until the item says it itself.
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState(false);
  const [answer, setAnswer] = useState("");
  // A batch: which of its changes the person is signing (all, to begin with).
  const [ticked, setTicked] = useState<Set<string>>(() => new Set(entry.items.map((i) => i.id)));
  const now = useNow(items.some((i) => undoable(i, Date.now())));

  const lead = items[0] as DeskItem;
  const batch = isBatch({ key: entry.key, items });
  const open = items.some((i) => i.status === "open");
  // Connectors C5 (docs/connectors-plan.md §7.1): a change Mezonas asks to make to a connection is
  // answered on its own card, through its own routes, by a client admin; a change we made at once
  // is a notice, closed with Done.
  const connectionRequest = connectionRequestOf(lead);
  const connectionNotice = connectionRequest ? null : connectionNoticeOf(lead);
  const need = connectionNotice ? "done" : needOf(lead);
  const session = useSession();
  const isClientAdmin =
    (session.tenants.find((c) => c.id === session.activeTenantId) ?? session.tenants[0])?.role ===
    "client_admin";
  // A pack's review (e.g. the Materials match review) brings its own card and its own finish.
  const ReviewCard = lead.kind === "external_action" ? null : packReviewCard(lead.payload);
  const agent = lead.service?.name ?? null;
  const tool = typeof lead.payload.tool === "string" ? lead.payload.tool : null;
  const toolName = lead.display?.connectorName ?? (tool ? connectorName(connectorOf(tool)) : null);
  const heading = (item: DeskItem) =>
    item.kind === "external_action" && typeof item.payload.tool === "string"
      ? changeHeading(
          item.display ?? null,
          item.payload.tool,
          item.payload.before,
          signedInput(item.payload),
          i18n.locale,
        )
      : null;
  const leadHeading = heading(lead);
  const title = batch
    ? t("desk.batch.title", {
        count: items.length,
        what: leadHeading?.connector ?? itemTitle(lead, t),
      })
    : (leadHeading?.title ?? itemTitle(lead, t));
  const snoozedNow = open && isSnoozed(lead, now);
  const inWindow = items.filter((i) => undoable(i, now));
  // A decision was made here (a batch may keep open items: they wait as their own entries).
  const settled = decision !== null && decision !== "snoozed";

  /**
   * Audit 3.4: the entry's items as the API shows them now. An answer names the item as it is on
   * screen (its fingerprint), so after a change made here (an edit, an undo) or one refused as
   * changed since, the card shows what the API holds before anything more is signed.
   */
  // DECISION (audit 3.4): a reload that fails leaves the card as it was; an answer to it is then
  // refused as changed if it did change, and that reloads again.
  async function reload() {
    try {
      const lists = await Promise.all([
        api.call(apiRoutes.portalInbox, { query: { status: "open" } }),
        api.call(apiRoutes.portalInbox, { query: { status: "open", view: "snoozed" } }),
      ]);
      const now = new Map(lists.flatMap((l) => l.items).map((i) => [i.id, i]));
      setItems((cur) => cur.map((i) => now.get(i.id) ?? i));
    } catch {
      // As it was.
    }
  }

  async function act(run: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await run();
      onChanged();
    } catch (e) {
      setError(e);
      // Changed since the person opened it: the card shows it as it is now, to look again.
      if (isApiError(e) && e.code === "changed") {
        await reload();
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  }

  const resolveOne = (body: ResolveInput, after: Decision) =>
    act(async () => {
      if (isAccountChangeItem(lead)) {
        await api.call(apiRoutes.portalResolveAccountChange, {
          params: { id: lead.id },
          body: {
            decision: body.decision ?? "approve",
            ...(body.note ? { note: body.note } : {}),
          },
        });
        setItems([{ ...lead, status: "resolved", resolvedAt: new Date().toISOString() }]);
      } else {
        const res = await api.call(apiRoutes.portalResolveInbox, {
          params: { id: lead.id },
          body: { ...body, fingerprint: await itemFingerprint(lead) },
        });
        setItems([res.item]);
      }
      setDecision(after);
      setReason(body.decision === "reject" ? (body.note ?? null) : null);
    });

  const resolveBatch = (decide: "approve" | "reject", note?: string) =>
    act(async () => {
      const signing = items.filter((i) => ticked.has(i.id) && i.status === "open");
      const ids = signing.map((i) => i.id);
      const res = await api.call(apiRoutes.portalBatchResolve, {
        body: {
          batchKey: lead.batchKey as string,
          approve: decide === "approve" ? ids : [],
          reject: decide === "reject" ? ids : [],
          // QA2 WR7: the reason given with a rejection.
          ...(decide === "reject" && note ? { note } : {}),
          // Audit 3.4: each item as it is on screen.
          fingerprints: Object.fromEntries(
            await Promise.all(signing.map(async (i) => [i.id, await itemFingerprint(i)] as const)),
          ),
        },
      });
      const states = new Map(res.items.map((s) => [s.id, s]));
      setItems((cur) =>
        cur.map((i) => {
          const s = states.get(i.id);
          return s ? withState(i, s) : i;
        }),
      );
      setDecision(decide === "approve" ? "signed" : "rejected");
      setReason(decide === "reject" ? (note ?? null) : null);
    });

  /**
   * One call per item of the entry (a batch's snooze or undo). What went through is applied; when
   * any failed, the card reloads to what the API holds and the lists refresh, then the first
   * failure shows, so a second press retries only what is left.
   */
  // DECISION (PLATFORM_QA FLOW-5): each call is settled on its own (`Promise.allSettled`), never
  // all or nothing: the API has already applied the ones that went through.
  async function eachItem(calls: Promise<{ item: DeskItemState }>[]) {
    const results = await Promise.allSettled(calls);
    const byId = new Map(
      results.flatMap((r) => (r.status === "fulfilled" ? [[r.value.item.id, r.value.item]] : [])),
    );
    setItems((cur) =>
      cur.map((i) => {
        const s = byId.get(i.id);
        return s ? withState(i, s) : i;
      }),
    );
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) {
      await reload();
      onChanged();
      throw failed.reason;
    }
  }

  const snooze = (until: Date) =>
    act(async () => {
      await eachItem(
        items
          .filter((i) => i.status === "open")
          .map((i) =>
            api.call(apiRoutes.portalSnoozeInbox, {
              params: { id: i.id },
              body: { until: until.toISOString() },
            }),
          ),
      );
      setPicking(false);
      setDecision("snoozed");
    });

  const undo = () =>
    act(async () => {
      await eachItem(
        inWindow.map((i) => api.call(apiRoutes.portalUndoInbox, { params: { id: i.id } })),
      );
      setDecision(null);
      // The undo is recorded on the item: shown as the API now holds it, to sign it again.
      await reload();
    });

  const tickedOpen = items.filter((i) => ticked.has(i.id) && i.status === "open").length;
  const openCount = items.filter((i) => i.status === "open").length;
  const sources = Array.isArray(lead.payload.sources)
    ? lead.payload.sources.filter((x): x is string => typeof x === "string")
    : [];
  const editable = !batch && open && canSign ? editableFields(lead, i18n) : [];

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <article
        data-testid="desk-detail"
        aria-labelledby="desk-detail-title"
        className="overflow-hidden rounded-lg border border-line bg-surface"
      >
        <Band
          item={lead}
          open={open && !settled}
          snoozed={snoozedNow || decision === "snoozed"}
          agent={agent}
        />
        <div className="flex flex-col gap-4 p-6 max-sm:p-4">
          <div className="flex items-start gap-3">
            {agent ? <AgentBadge name={agent} seed={lead.service?.id} /> : null}
            <div className="min-w-0">
              <h2 id="desk-detail-title" className="type-heading text-ink">
                {title}
              </h2>
              <p className="text-sm text-ink-muted">{agent}</p>
            </div>
          </div>

          {/* v0.25 (§10.26): the run's conversation with its owner so far, above this item. */}
          {batch ? null : (
            <OwnerThreadHistory
              thread={lead.ownerThread}
              itemId={lead.id}
              testId="desk-owner-thread"
            />
          )}

          {batch ? (
            <BatchList
              items={items}
              ticked={ticked}
              canTick={open && canSign && !busy}
              onTick={(id, on) =>
                setTicked((cur) => {
                  const next = new Set(cur);
                  if (on) next.add(id);
                  else next.delete(id);
                  return next;
                })
              }
              heading={heading}
            />
          ) : editing ? (
            <EditForm
              item={lead}
              fields={editable}
              busy={busy}
              onCancel={() => setEditing(false)}
              onSave={(input) =>
                act(async () => {
                  const res = await api.call(apiRoutes.portalEditInbox, {
                    params: { id: lead.id },
                    body: { input },
                  });
                  setItems([
                    {
                      ...withState(lead, res.item),
                      payload: {
                        ...lead.payload,
                        edited: { input: res.edited.input, at: res.edited.at },
                      },
                    },
                  ]);
                  setEditing(false);
                  // As the API holds it, so the signature is on the edit as stored.
                  await reload();
                })
              }
            />
          ) : connectionRequest ? (
            <InboxConnectionRequest
              itemId={lead.id}
              payload={connectionRequest}
              itemOpen={lead.status === "open"}
              resolvedBy={lead.resolvedBy?.name ?? null}
              mayAnswer={canSign && isClientAdmin}
              onChanged={onChanged}
            />
          ) : connectionNotice ? (
            <ConnectionNotice payload={connectionNotice} />
          ) : ReviewCard ? (
            <ReviewCard
              itemId={lead.id}
              surface="portal"
              open={open && !settled}
              onResolve={canSign ? (body) => resolveOne(body, "answered") : null}
            />
          ) : (
            <ItemBody item={lead} heading={leadHeading} />
          )}

          {/* B3: a change resting on a decision nobody has discussed yet says so. */}
          {lead.kind === "external_action" ? (
            <UndiscussedLines payload={lead.payload} testId="desk-undiscussed" />
          ) : null}
          {/* Round 4 D (§1.211): what the change rests on, and the second check. */}
          <ChangeEvidence item={lead} surface="portal" documentHref={(id) => `/documents/${id}`} />

          {/* R5: an answer after we went ahead, and the undo a late no is offered (§1.86). */}
          <LateAnswer
            testId="desk-late"
            payload={lead.payload}
            surface="portal"
            onUndo={
              canSign
                ? async () => {
                    const out = await api.call(apiRoutes.portalUndoChange, {
                      params: { id: lead.id },
                    });
                    onChanged();
                    return out;
                  }
                : null
            }
          />

          {/* P-6: we passed this to you, and why (docs/plan.md §1.68). */}
          {open && lead.steppedIn?.action === "reassign" ? (
            <p className="text-sm text-copper-ink" data-testid="desk-passed">
              {t("desk.passedToYou", { reason: lead.steppedIn.reason })}
            </p>
          ) : null}

          {/* P-6: a message waiting for approval: its approver may change it first. */}
          {!batch && open && !settled && canSign && messageOf(lead) !== null ? (
            <MessageEdit
              item={lead}
              busy={busy}
              onSave={(message) =>
                act(async () => {
                  const res = await api.call(apiRoutes.portalEditInbox, {
                    params: { id: lead.id },
                    body: { input: { message } },
                  });
                  const sent = String(res.edited.input.message ?? message);
                  setItems([
                    {
                      ...withState(lead, res.item),
                      payload: withMessage(lead.payload, sent),
                    },
                  ]);
                  await reload();
                })
              }
            />
          ) : null}

          {need === "code" && open ? (
            <ReleaseCodeEntry inboxItemId={lead.id} onDone={onChanged} />
          ) : null}

          {need === "answer" &&
          open &&
          canSign &&
          !ReviewCard &&
          !quickAnswers(lead.payload, i18n.locale) ? (
            <label className="ds-field" htmlFor={`desk-answer-${lead.id}`}>
              <span className="text-sm font-medium text-ink">{t("inbox.yourAnswer")}</span>
              <TextArea
                id={`desk-answer-${lead.id}`}
                data-testid="desk-answer-input"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                rows={3}
              />
            </label>
          ) : null}

          {lead.runId || sources.length > 0 ? (
            <div className="mz-sign__receipts">
              {lead.runId ? (
                <Link to={`/runs/${lead.runId}`} className="mz-receipt">
                  <Icon name="worksheet" size={14} className="ds-icon" />
                  {t("inbox.viewRun")}
                </Link>
              ) : null}
              <SourceLinks
                ids={sources}
                href={(id) => `/records/${id}`}
                testId="desk-sources"
                names={sourceNames}
              />
            </div>
          ) : null}

          {error ? <ErrorNotice error={error} /> : null}

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 empty:hidden">
            {connectionRequest ? null : decision === "snoozed" ? (
              <p className="text-sm text-ink-muted" data-testid="desk-snoozed">
                {lead.snoozedUntil
                  ? t("desk.snoozedUntil", { time: fmt.time(lead.snoozedUntil) })
                  : t("desk.band.later")}
              </p>
            ) : open && !settled && !editing ? (
              <>
                <p className="text-sm text-ink-muted">
                  {!canSign
                    ? t("desk.viewer")
                    : snoozedNow && lead.snoozedUntil
                      ? t("desk.snoozedUntil", { time: fmt.time(lead.snoozedUntil) })
                      : need === "sign"
                        ? t("inbox.nothingChangesUntilSign")
                        : lead.dueAt
                          ? t("inbox.waitsUntil", { time: fmt.time(lead.dueAt) })
                          : null}
                </p>
                {canSign ? (
                  <div className="flex flex-wrap justify-end gap-2" data-testid="desk-actions">
                    {picking ? (
                      <SnoozeChoices
                        busy={busy}
                        onPick={snooze}
                        onCancel={() => setPicking(false)}
                      />
                    ) : (
                      <>
                        {need !== "code" ? (
                          <Button
                            data-testid="desk-not-now"
                            disabled={busy}
                            onClick={() => setPicking(true)}
                          >
                            {t("desk.notNow")}
                          </Button>
                        ) : null}
                        {ReviewCard ? null : (
                          <Decide
                            need={need}
                            lead={lead}
                            batch={batch}
                            busy={busy}
                            toolName={toolName}
                            answer={answer}
                            ticked={tickedOpen}
                            total={openCount}
                            canEdit={editable.length > 0}
                            onEdit={() => setEditing(true)}
                            onResolve={resolveOne}
                            onBatch={resolveBatch}
                          />
                        )}
                      </>
                    )}
                  </div>
                ) : null}
              </>
            ) : !open || settled ? (
              <Outcome
                items={items}
                reason={lead.resolutionNote ?? reason}
                decision={decision}
                now={now}
                busy={busy}
                inWindow={inWindow}
                onUndo={undo}
              />
            ) : null}
          </footer>
        </div>
      </article>
      <DeskWorksheet item={lead} agent={agent} />
    </div>
  );
}

/** The band on top: "Waiting on you · Pia drafted this at 8:05 · due 17:00", or what was done. */
function Band({
  item,
  open,
  snoozed,
  agent,
}: {
  item: DeskItem;
  open: boolean;
  snoozed: boolean;
  agent: string | null;
}) {
  const { t, fmt } = useI18n();
  if (open && !snoozed) {
    const parts = [
      needOf(item) === "answer" ? t("desk.band.answer") : t("common.waitingOnYou"),
      agent
        ? t("desk.band.drafted", { agent, time: fmt.time(item.createdAt) })
        : t("desk.band.came", { time: fmt.time(item.createdAt) }),
      item.dueAt ? t("desk.band.due", { time: fmt.time(item.dueAt) }) : null,
    ];
    return (
      <div
        data-testid="desk-band"
        className="flex items-center gap-2 border-b border-line bg-signal-tint px-6 py-2.5 text-sm text-signal-ink max-sm:px-4"
      >
        <Icon name="sign" size={16} />
        <span>{parts.filter(Boolean).join(" · ")}</span>
      </div>
    );
  }
  // Set aside is nobody's decision yet: neutral. Done is a person's sign-off: copper (brand book).
  const later = open && snoozed;
  return (
    <div
      data-testid="desk-band"
      className={cx(
        "flex items-center gap-2 border-b border-line px-6 py-2.5 text-sm max-sm:px-4",
        later ? "bg-surface-subtle text-ink-muted" : "bg-copper-tint text-copper-ink",
      )}
    >
      <Icon name={later ? "calendar" : "check"} size={16} />
      <span>
        {later
          ? t("desk.band.later")
          : item.resolvedAt
            ? t("desk.band.resolvedAt", { time: fmt.time(item.resolvedAt) })
            : t("inbox.outcome.resolved")}
      </span>
    </div>
  );
}

/** One item's content: the change's before and after, the question, the facts, the steps. */
function ItemBody({
  item,
  heading,
}: {
  item: DeskItem;
  heading: ReturnType<typeof changeHeading> | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  if (item.kind === "external_action") {
    const edited = isPlainObject(item.payload.edited);
    return (
      <div className="flex flex-col gap-3">
        {heading?.description ? (
          <p className="text-ink" data-testid="desk-description">
            {heading.description}
          </p>
        ) : null}
        {edited ? (
          <p className="text-sm text-copper-ink" data-testid="desk-edited">
            {t("desk.edited")}
          </p>
        ) : null}
        <ChangeTables
          before={item.payload.before}
          input={signedInput(item.payload)}
          display={item.display?.tool}
          names={item.display?.names}
        />
      </div>
    );
  }
  const change = accountChangeFacts(item.payload, i18n);
  if (change) {
    const [now, after] = change;
    return (
      <BeforeAfter
        testId="desk-account-change"
        before={<span className="whitespace-pre-line">{now?.[1]}</span>}
        after={<span className="whitespace-pre-line">{after?.[1]}</span>}
        afterLabel={t("desk.afterYouSign")}
      />
    );
  }
  const form = formOf(item.payload);
  const facts =
    suggestionFacts(item.payload, i18n) ??
    // Signed record saves: why it waits and each field it sets.
    recordSaveFacts(item.payload, i18n) ??
    payloadFacts(
      Object.fromEntries(Object.entries(item.payload).filter(([k]) => !DESK_PLUMBING.has(k))),
    );
  const steps = findingSteps(item.payload);
  return (
    <div className="flex flex-col gap-3">
      {form ? (
        <div className="flex flex-col gap-1.5" data-testid="desk-form">
          <span className="text-sm font-medium text-ink">
            {t("desk.form.heading", { title: form.title })}
          </span>
          {form.intro ? <p className="text-sm text-ink-muted">{form.intro}</p> : null}
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-ink">
            {form.questions.map((q) => (
              <li key={q.id}>
                {q.label}{" "}
                <span className="text-sm text-ink-muted">
                  {q.fixed ? t("desk.form.fixed") : t("desk.form.added")}
                  {q.required ? ` · ${t("desk.form.required")}` : ""}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {facts.length > 0 ? (
        <dl
          className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5 text-sm max-sm:grid-cols-1"
          data-testid="desk-facts"
        >
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-muted">{k}</dt>
              <dd className="break-words whitespace-pre-line text-ink">{v}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {steps && steps.length > 0 ? (
        <div className="flex flex-col gap-1.5" data-testid="desk-steps">
          <span className="text-sm font-medium text-ink">{t("inbox.findingSteps")}</span>
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-ink">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

/** A batch: each change on its own line, ticked to sign, with its before and after on demand. */
function BatchList({
  items,
  ticked,
  canTick,
  onTick,
  heading,
}: {
  items: DeskItem[];
  ticked: Set<string>;
  canTick: boolean;
  onTick: (id: string, on: boolean) => void;
  heading: (item: DeskItem) => ReturnType<typeof changeHeading> | null;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-2">
      <p className="text-ink">{t("desk.batch.lead", { count: items.length })}</p>
      <ul className="overflow-hidden rounded-md border border-line" data-testid="desk-batch">
        {items.map((item) => {
          const h = heading(item);
          return (
            <li key={item.id} className="border-b border-line last:border-b-0">
              <div className="flex items-start gap-3 px-4 py-3">
                {item.status === "open" ? (
                  // biome-ignore lint/a11y/useSemanticElements: the design system's Checkbox is a button with role=checkbox.
                  <button
                    type="button"
                    role="checkbox"
                    className="ds-choice mt-0.5 disabled:opacity-60"
                    data-testid={`desk-batch-tick-${item.id}`}
                    aria-label={t("desk.batch.include", { what: h?.title ?? itemTitle(item, t) })}
                    aria-checked={ticked.has(item.id)}
                    disabled={!canTick}
                    onClick={() => onTick(item.id, !ticked.has(item.id))}
                  >
                    <span className="ds-check">{ticked.has(item.id) ? "✓" : ""}</span>
                  </button>
                ) : (
                  <ResolvedMark item={item} />
                )}
                <details className="min-w-0 flex-1">
                  <summary className="cursor-pointer text-sm font-medium text-ink">
                    {h?.title ?? itemTitle(item, t)}
                  </summary>
                  <div className="mt-3 flex flex-col gap-3">
                    <ChangeTables
                      before={item.payload.before}
                      input={signedInput(item.payload)}
                      display={item.display?.tool}
                      names={item.display?.names}
                    />
                    {/* Round 4 D (§1.211): each change of a batch has its own evidence. */}
                    <ChangeEvidence
                      item={item}
                      surface="portal"
                      documentHref={(id) => `/documents/${id}`}
                    />
                  </div>
                </details>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ResolvedMark({ item }: { item: DeskItem }) {
  const { t } = useI18n();
  return (
    <StatusChip state={item.status === "resolved" ? "person" : "idle"} className="shrink-0">
      {item.status === "resolved" ? t("inbox.outcome.resolved") : t("common.expired")}
    </StatusChip>
  );
}

/** The decision buttons for what the item needs. Sign is always the person's click. */
function Decide({
  need,
  lead,
  batch,
  busy,
  toolName,
  answer,
  ticked,
  total,
  canEdit,
  onEdit,
  onResolve,
  onBatch,
}: {
  need: ReturnType<typeof needOf>;
  lead: DeskItem;
  batch: boolean;
  busy: boolean;
  toolName: string | null;
  answer: string;
  ticked: number;
  total: number;
  canEdit: boolean;
  onEdit: () => void;
  onResolve: (body: ResolveInput, after: Decision) => void;
  onBatch: (decide: "approve" | "reject", note?: string) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  // QA2 WR7: Reject asks why (optional) before it goes.
  const [rejecting, setRejecting] = useState(false);
  if (need === "code") return null;
  if (need === "request") {
    return (
      <Link to={PORTAL_PATHS.requests} className="ds-btn ds-btn--primary">
        {t("desk.openRequests")}
      </Link>
    );
  }
  if (need === "done") {
    return (
      <Button
        variant="primary"
        data-testid="desk-done"
        disabled={busy}
        onClick={() => onResolve({ decision: "approve" }, "done")}
      >
        {t("inbox.findingDone")}
      </Button>
    );
  }
  if (need === "answer") {
    const choices = quickAnswers(lead.payload, i18n.locale);
    return (
      <>
        <Button
          variant="ghost"
          data-testid="desk-decline"
          disabled={busy}
          onClick={() => onResolve({ decision: "reject" }, "declined")}
        >
          {t("inbox.decline")}
        </Button>
        {choices ? (
          choices.map((c) => (
            <Button
              key={c.value}
              variant="primary"
              data-testid={`desk-choice-${c.value}`}
              disabled={busy}
              onClick={() => onResolve({ decision: "approve", answer: c.value }, "answered")}
            >
              {c.label}
            </Button>
          ))
        ) : (
          <Button
            variant="primary"
            data-testid="desk-answer-send"
            disabled={busy || answer.trim().length === 0}
            onClick={() => onResolve({ decision: "approve", answer: answer.trim() }, "answered")}
          >
            {t("inbox.sendAnswer")}
          </Button>
        )}
      </>
    );
  }
  if (rejecting) {
    return (
      <RejectReason
        busy={busy}
        label={
          !batch
            ? t("inbox.reject")
            : ticked === total
              ? t("desk.batch.rejectAll")
              : t("desk.batch.rejectSome", { count: ticked })
        }
        testId="desk-reject-reason"
        onCancel={() => setRejecting(false)}
        onReject={(note) =>
          batch
            ? onBatch("reject", note)
            : onResolve({ decision: "reject", ...(note ? { note } : {}) }, "rejected")
        }
      />
    );
  }
  if (batch) {
    return (
      <>
        <Button
          variant="ghost"
          data-testid="desk-reject"
          disabled={busy || ticked === 0}
          onClick={() => setRejecting(true)}
        >
          {ticked === total
            ? t("desk.batch.rejectAll")
            : t("desk.batch.rejectSome", { count: ticked })}
        </Button>
        <Button
          variant="primary"
          data-testid="desk-sign"
          disabled={busy || ticked === 0}
          onClick={() => onBatch("approve")}
        >
          {ticked === total
            ? t("desk.batch.signAll", { count: total })
            : t("desk.batch.signSome", { count: ticked, total })}
        </Button>
      </>
    );
  }
  return (
    <>
      <Button
        variant="ghost"
        data-testid="desk-reject"
        disabled={busy}
        onClick={() => setRejecting(true)}
      >
        {t("inbox.reject")}
      </Button>
      {canEdit ? (
        <Button data-testid="desk-edit" disabled={busy} onClick={onEdit}>
          {t("desk.edit")}
        </Button>
      ) : null}
      <Button
        variant="primary"
        data-testid="desk-sign"
        disabled={busy}
        onClick={() => onResolve({ decision: "approve" }, "signed")}
      >
        {lead.kind === "external_action" && toolName
          ? t("inbox.signAndUpdate", { tool: toolName })
          : t("inbox.sign")}
      </Button>
    </>
  );
}

/** "Not now": later today, tomorrow at 8:00, Monday at 8:00. The API may bring it back sooner. */
function SnoozeChoices({
  busy,
  onPick,
  onCancel,
}: {
  busy: boolean;
  onPick: (until: Date) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const times = snoozeTimes(new Date());
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="desk-snooze">
      <span className="text-sm text-ink-muted">{t("desk.snooze.until")}</span>
      <Button
        size="sm"
        disabled={busy}
        onClick={() => onPick(times.later)}
        data-testid="desk-snooze-later"
      >
        {t("desk.snooze.later")}
      </Button>
      <Button
        size="sm"
        disabled={busy}
        onClick={() => onPick(times.tomorrow)}
        data-testid="desk-snooze-tomorrow"
      >
        {t("desk.snooze.tomorrow")}
      </Button>
      <Button
        size="sm"
        disabled={busy}
        onClick={() => onPick(times.monday)}
        data-testid="desk-snooze-monday"
      >
        {t("desk.snooze.monday")}
      </Button>
      <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
        {t("common.cancel")}
      </Button>
    </div>
  );
}

/** After a decision: who did what, and Undo while the window lasts. */
function Outcome({
  items,
  decision,
  now,
  busy,
  inWindow,
  onUndo,
  reason,
}: {
  items: DeskItem[];
  decision: Decision | null;
  now: number;
  busy: boolean;
  inWindow: DeskItem[];
  onUndo: () => void;
  /** QA2 WR7: the reason given with the decision, shown under it. */
  reason: string | null;
}) {
  const { t, fmt } = useI18n();
  const lead = items[0] as DeskItem;
  const done = items.filter((i) => i.status === "resolved").length;
  const words: Record<Exclude<Decision, "snoozed">, PlainKey> = {
    signed: "desk.outcome.signed",
    rejected: "desk.outcome.rejected",
    answered: "desk.outcome.answered",
    declined: "desk.outcome.declined",
    done: "desk.outcome.done",
  };
  const text: ReactNode =
    decision && decision !== "snoozed"
      ? items.length > 1
        ? t("desk.outcome.batch", { count: done, total: items.length })
        : t(words[decision])
      : lead.steppedIn && lead.steppedIn.action !== "reassign"
        ? // P-6: we stepped in, on your behalf, and why (§1.68).
          t("desk.steppedIn", { reason: lead.steppedIn.reason })
        : lead.resolvedBy?.name
          ? t("inbox.outcome.resolvedBy", { name: lead.resolvedBy.name })
          : lead.status === "expired"
            ? t("common.expired")
            : t("inbox.outcome.resolved");
  const left = inWindow.length > 0 ? Math.max(...inWindow.map((i) => undoLeft(i, now))) : 0;
  const declined = decision === "rejected" || decision === "declined";
  // Review of audit 3.5: signed, then refused as it was about to be made (the agent's access was
  // narrowed since): nothing was written, and the card says why.
  const notDone = isPlainObject(lead.payload.notDone) ? lead.payload.notDone.reason : undefined;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip
          state={lead.status === "expired" || declined ? "idle" : "person"}
          testId="desk-outcome"
        >
          {text}
        </StatusChip>
        {lead.resolvedAt ? (
          <span className="text-sm text-ink-muted">{fmt.time(lead.resolvedAt)}</span>
        ) : null}
      </div>
      <DecisionReason note={reason} testId="desk-reason" className="w-full" />
      {typeof notDone === "string" && notDone ? (
        <p className="text-sm text-risk" data-testid="desk-not-done">
          {t("desk.notDone", { reason: notDone })}
        </p>
      ) : null}
      {left > 0 ? (
        <div className="flex items-center gap-2">
          <span className="text-sm text-ink-muted" data-testid="desk-undo-left">
            {t("desk.undoLeft", { count: left })}
          </span>
          <Button variant="ghost" data-testid="desk-undo" disabled={busy} onClick={onUndo}>
            {t("inbox.undo")}
          </Button>
        </div>
      ) : null}
    </>
  );
}

interface EditableField {
  key: string;
  label: string;
  kind: (typeof EDITABLE_KINDS)[number];
}

/**
 * The fields a person may change before signing: the tool's display marks them `editable`, set
 * from a top-level input field (the API checks the edit again and refuses anything else).
 */
// DECISION: only top-level input fields are offered (every editable field the connectors declare
// today is one); a nested path stays the agent's, so the form never writes a computed key path.
function editableFields(item: DeskItem, { locale }: I18n): EditableField[] {
  if (item.kind !== "external_action") return [];
  const display: ToolDisplay | null | undefined = item.display?.tool;
  const out: EditableField[] = [];
  for (const f of display?.fields ?? []) {
    if (f.editable !== true || !f.after?.startsWith("input.")) continue;
    const kind = (EDITABLE_KINDS as readonly string[]).includes(f.kind)
      ? (f.kind as EditableField["kind"])
      : null;
    const path = f.after.split(".").slice(1);
    if (!kind || path.length !== 1) continue;
    out.push({
      key: path[0] as string,
      label: pickLocalized(f.label as LocalizedText, locale),
      kind,
    });
  }
  return out;
}

/**
 * A typed number or amount as the input wants it, or null when it doesn't read as one (a blank
 * included: never sent as 0). A number reads as core's `valueFromText` reads one ("1,200" is
 * 1200) and keeps the input's type (a number stays a number, text stays text); an amount may
 * start with "$" and have thousands separators, and is sent as decimal text (invariant 6).
 */
// DECISION (PLATFORM_QA INPUT-5): the form refuses a blank or unreadable number or amount on the
// page, under its box, instead of sending it; the API still checks the edit again.
function editedValue(kind: "number" | "money", text: string, was: unknown): unknown {
  if (kind === "money") {
    const amount = text.trim().replace(/^\$/, "").replace(/[,\s]/g, "");
    return DECIMAL_RE.test(amount) ? amount : null;
  }
  const n = valueFromText({ kind: "number" }, text);
  if (typeof n !== "number") return null;
  return typeof was === "string" ? text.trim().replace(/[,\s]/g, "") : n;
}

function EditForm({
  item,
  fields,
  busy,
  onCancel,
  onSave,
}: {
  item: DeskItem;
  fields: EditableField[];
  busy: boolean;
  onCancel: () => void;
  onSave: (input: Record<string, unknown>) => void;
}) {
  const { t } = useI18n();
  const base = signedInput(item.payload);
  const original = isPlainObject(base) ? base : {};
  const [values, setValues] = useState<Map<string, string>>(
    () =>
      new Map(
        fields.map((f) => {
          const v = Object.hasOwn(original, f.key) ? original[f.key] : undefined;
          return [f.key, v === undefined || v === null ? "" : String(v)];
        }),
      ),
  );
  const [problems, setProblems] = useState<Map<string, PlainKey>>(() => new Map());
  const kinds = new Map(fields.map((f) => [f.key, f.kind]));
  const change = (key: string, text: string) => {
    setValues((cur) => new Map(cur).set(key, text));
    setProblems((cur) => {
      if (!cur.has(key)) return cur;
      const next = new Map(cur);
      next.delete(key);
      return next;
    });
  };
  /** The input with the person's changes, or the fields that don't read as their kind. */
  function edited(): { input: Record<string, unknown> } | { problems: Map<string, PlainKey> } {
    const changed: [string, unknown][] = [];
    const wrong = new Map<string, PlainKey>();
    for (const [key, text] of values) {
      const kind = kinds.get(key);
      const was = original[key];
      if (kind !== "number" && kind !== "money") {
        changed.push([key, text]);
        continue;
      }
      // A box that was empty and is left empty keeps the input as it was.
      if (!text.trim() && (was === undefined || was === null)) continue;
      const value = editedValue(kind, text, was);
      if (value === null) wrong.set(key, kind === "money" ? "desk.edit.money" : "desk.edit.number");
      else changed.push([key, value]);
    }
    if (wrong.size > 0) return { problems: wrong };
    const keys = new Set(changed.map(([k]) => k));
    return {
      input: Object.fromEntries([
        ...Object.entries(original).filter(([k]) => !keys.has(k)),
        ...changed,
      ]),
    };
  }
  return (
    <form
      data-testid="desk-edit-form"
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const out = edited();
        if ("problems" in out) {
          setProblems(out.problems);
          return;
        }
        onSave(out.input);
      }}
    >
      <p className="text-sm text-ink-muted">{t("desk.editHint")}</p>
      {fields.map((f) => {
        const problem = problems.get(f.key);
        return (
          <Field
            key={f.key}
            label={f.label}
            error={problem ? t(problem) : undefined}
            testId={`desk-edit-${f.key}`}
          >
            {f.kind === "text" && (values.get(f.key) ?? "").length > 80 ? (
              <TextArea
                rows={5}
                data-testid={`desk-edit-${f.key}`}
                value={values.get(f.key) ?? ""}
                onChange={(e) => change(f.key, e.target.value)}
              />
            ) : (
              <TextInput
                data-testid={`desk-edit-${f.key}`}
                inputMode={f.kind === "money" || f.kind === "number" ? "decimal" : undefined}
                invalid={problem !== undefined}
                value={values.get(f.key) ?? ""}
                onChange={(e) => change(f.key, e.target.value)}
              />
            )}
          </Field>
        );
      })}
      <div className="flex justify-end gap-2">
        <Button variant="ghost" disabled={busy} onClick={onCancel}>
          {t("common.cancel")}
        </Button>
        <button
          type="submit"
          className="ds-btn ds-btn--primary"
          disabled={busy}
          data-testid="desk-edit-save"
        >
          {t("desk.editSave")}
        </button>
      </div>
    </form>
  );
}

/** The time, ticking each second while `live` (an undo window is open), else fixed. */
function useNow(live: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [live]);
  return live ? now : Date.now();
}

// ── P-6: changing a message before approving it (docs/plan.md §1.68) ──────────────────────────────

/** The text a message waiting for approval will send, or null for any other item. */
function messageOf(item: DeskItem): string | null {
  if (item.kind !== "approval" || typeof item.payload.reachOutId !== "string") return null;
  for (const key of ["converse", "reachOut"] as const) {
    const v = item.payload[key];
    if (isPlainObject(v) && typeof v.message === "string") return v.message;
  }
  return null;
}

/** §1.121: the form a request will send, as its plan's card carries it; null for any other item. */
function formOf(payload: DeskItem["payload"]): {
  title: string;
  intro: string | null;
  questions: { id: string; label: string; required: boolean; fixed: boolean }[];
} | null {
  const form = payload.form;
  if (!isPlainObject(form) || typeof form.title !== "string" || !Array.isArray(form.questions)) {
    return null;
  }
  const questions = form.questions.flatMap((q) =>
    isPlainObject(q) && typeof q.id === "string" && typeof q.label === "string"
      ? [{ id: q.id, label: q.label, required: q.required === true, fixed: q.fixed === true }]
      : [],
  );
  return {
    title: form.title,
    intro: typeof form.intro === "string" ? form.intro : null,
    questions,
  };
}

function withMessage(payload: DeskItem["payload"], message: string): DeskItem["payload"] {
  const out: Record<string, unknown> = { ...payload, edited: { message } };
  for (const key of ["converse", "reachOut"] as const) {
    const v = payload[key];
    if (isPlainObject(v)) out[key] = { ...v, message };
  }
  return out;
}

function MessageEdit({
  item,
  busy,
  onSave,
}: {
  item: DeskItem;
  busy: boolean;
  onSave: (message: string) => void;
}) {
  const { t } = useI18n();
  const current = messageOf(item) ?? "";
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(current);
  const edited = isPlainObject(item.payload.edited);
  return (
    <div className="flex flex-col gap-2" data-testid="desk-message">
      {edited ? (
        <p className="text-sm text-copper-ink" data-testid="desk-message-edited">
          {t("desk.messageEdited")}
        </p>
      ) : null}
      {editing ? (
        <>
          <TextArea
            data-testid="desk-message-input"
            aria-label={t("desk.editMessage")}
            value={text}
            maxLength={1600}
            rows={4}
            onChange={(e) => setText(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              data-testid="desk-message-save"
              variant="primary"
              disabled={busy || text.trim().length === 0}
              onClick={() => {
                onSave(text.trim());
                setEditing(false);
              }}
            >
              {t("desk.editMessageSave")}
            </Button>
            <Button variant="ghost" disabled={busy} onClick={() => setEditing(false)}>
              {t("common.cancel")}
            </Button>
          </div>
        </>
      ) : (
        <div>
          <Button
            data-testid="desk-message-edit"
            disabled={busy}
            onClick={() => {
              setText(current);
              setEditing(true);
            }}
          >
            {t("desk.editMessage")}
          </Button>
        </div>
      )}
    </div>
  );
}
