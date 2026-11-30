// One inbox item as a card, per kind (ARCHITECTURE §11), shared by the back office's and the
// portal's inboxes. An external action shows the tool, the record and "now / after this change";
// approvals approve or reject; a person's question takes an answer. Resolving calls the surface's
// resolve route (passed in), which resumes the waiting run.
import {
  type ChangeDisplayView,
  DirectorySuggestionChange,
  isOwnerQuestion,
  isPlainObject,
  type Locale,
  type LocalizedText,
  type OwnerThread,
  pickLocalized,
  type ResolveBody,
  type UndoChangeResult,
} from "@countersign/core";
import { lazy, type ReactNode, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import type { z } from "zod";
import { directoryFieldName, directoryValue } from "../directory/DirectoryPanel";
import type { PlainKey } from "../i18n/catalog";
import { EN, type I18n, useI18n } from "../i18n/i18n";
import { packReviewCard } from "../packs/reviews";
import { SourceLinks } from "../records/SourceLinks";
import { shortTime } from "../runs/format";
import type { AccentTone } from "../ui/figures";
import { Icon } from "../ui/icons";
import { Badge, Button, ErrorNotice, MoreDetails, ShowAll, Tag, type Tone } from "../ui/primitives";
import {
  AskedFieldsForm,
  answerOf,
  askedFields,
  type FieldValues,
  missingRequired,
} from "./AskedFields";
import { ChangeTables } from "./ChangePanel";
import { changeHeading, connectorName, connectorOf, fieldLabel, formatValue } from "./change";
import { LateAnswer } from "./LateAnswer";
import { LATE_KEYS } from "./late";
import { OwnerThreadHistory } from "./OwnerThread";
import { DecisionReason, RejectReason } from "./RejectReason";
import { itemTitle } from "./titles";
import { UndiscussedLines } from "./Undiscussed";

export type ResolveInput = z.input<typeof ResolveBody>;

// Round 4 D (docs/plan.md §1.211): the evidence on a change, its own chunk (not in the first load).
const EvidencePanel = lazy(() => import("./EvidencePanel"));

/** A change card's evidence panel, loaded on its own; shared by the Desk's card. */
export function ChangeEvidence({
  item,
  surface,
  documentHref,
}: {
  item: { id: string; kind: string; payload: Record<string, unknown> };
  surface: "portal" | "ops";
  /** The page of a document the change rests on; the portal's by default. */
  documentHref?: ((id: string) => string) | null;
}) {
  if (item.kind !== "external_action" || typeof item.payload.tool !== "string") return null;
  const v = item.payload.verification;
  const outcome =
    typeof v === "object" && v !== null && typeof (v as { outcome?: unknown }).outcome === "string"
      ? (v as { outcome: string }).outcome
      : null;
  return (
    <Suspense fallback={null}>
      <EvidencePanel
        itemId={item.id}
        surface={surface}
        verification={outcome}
        documentHref={
          documentHref ?? (surface === "portal" ? (id: string) => `/documents/${id}` : null)
        }
      />
    </Suspense>
  );
}

export interface InboxCardItem {
  id: string;
  kind: string;
  title: string;
  payload: Record<string, unknown>;
  /** An external action's card: the connector's name and the tool's display (from the API). */
  display?: ChangeDisplayView | null | undefined;
  status: string;
  runId: string | null;
  dueAt: string | null;
  createdAt: string;
  resolvedAt: string | null;
  /** v0.12 W1-D: approved and inside its undo window until then. */
  deliverAfter?: string | null | undefined;
  /** v0.25 (§10.26): the run's conversation with its area owner, when the item is part of it. */
  ownerThread?: OwnerThread | undefined;
  /** Owner, 2026-11-30: the item in a sentence or two, written after it was made (the API's). */
  summary?: string | null | undefined;
  /** QA2 WR7: the reason given with its decision (a rejection's "why"), shown under the outcome. */
  resolutionNote?: string | null | undefined;
}

/** v0.12 W1-D: a question's quick answers (`payload.choices`), or null. */
export function quickAnswers(
  payload: Record<string, unknown>,
  locale: Locale,
): { value: string; label: string }[] | null {
  const raw = payload.choices;
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const out: { value: string; label: string }[] = [];
  for (const c of raw) {
    if (typeof c !== "object" || c === null) return null;
    const { value, label } = c as { value?: unknown; label?: unknown };
    if (typeof value !== "string") return null;
    const text =
      typeof label === "string" || (typeof label === "object" && label !== null)
        ? pickLocalized(label as LocalizedText, locale)
        : value;
    out.push({ value, label: text });
  }
  return out;
}

export const KIND_LABEL: Record<string, PlainKey> = {
  external_action: "inbox.kind.external_action",
  approval: "inbox.kind.approval",
  request: "inbox.kind.request",
  review: "inbox.kind.review",
  extraction_review: "inbox.kind.extraction_review",
  change_request: "inbox.kind.change_request",
};

/** Payload keys that are plumbing, not something a person reads. */
const PLUMBING = new Set([
  // Shown as Receipts that open their record pages.
  "sources",
  "tool",
  "verb",
  "connector",
  "connectionId",
  "input",
  "before",
  "stepId",
  "onReject",
  // B3: shown as its own lines (UndiscussedLines).
  "undiscussed",
  // Round 4 D (§1.211): shown in the evidence panel.
  "verification",
  "threshold",
  "actionId",
  "escalated",
  "nodeId",
  "mode",
  "testRun",
  "accessRelease",
  // §1.101: a lead's request: its choices are the quick answers; who asked is the lead.
  "choices",
  // What a person step asks for: shown as the card's boxes.
  "fields",
  "leadRequest",
  // v0.25 (§10.26): the owner's question's review and lookups, shown as its conversation.
  "oversight",
  "ownerLookups",
  // A finding's fingerprint and its state (docs/plan.md §1.28): the steps show as a list.
  "fingerprint",
  "finding",
  // R5: an answer after the run went ahead, and its undo: shown by LateAnswer.
  ...LATE_KEYS,
]);

/** A finding's plain steps for the client admin (`payload.finding.steps`), if it has them. */
export function findingSteps(payload: Record<string, unknown>): string[] | null {
  const f = payload.finding;
  if (typeof f !== "object" || f === null) return null;
  const steps = (f as { steps?: unknown }).steps;
  return Array.isArray(steps) ? steps.filter((x): x is string => typeof x === "string") : null;
}

/** An item about an issue the supervisor keeps (it carries a fingerprint): resolved with "Done". */
function isFinding(item: InboxCardItem): boolean {
  return typeof item.payload.fingerprint === "string" && item.kind === "review";
}

/** "Approved by Ana", "Answered", "Declined by Ben": how an item was resolved. */
export function outcomeText(
  kind: string,
  approved: boolean | null | undefined,
  byName: string | null | undefined,
  { t }: Pick<I18n, "t"> = EN,
): string {
  const verb =
    kind === "request"
      ? approved === false
        ? "declined"
        : "answered"
      : approved === true
        ? "approved"
        : approved === false
          ? "rejected"
          : "resolved";
  if (!byName) return t(`inbox.outcome.${verb}`);
  return t(`inbox.outcome.${verb}By`, { name: byName });
}

/** What the run asked a person, as label/value pairs (free-form payloads of person steps). */
export function payloadFacts(payload: Record<string, unknown>): [string, string][] {
  return Object.entries(payload)
    .filter(([k, v]) => !PLUMBING.has(k) && v !== undefined)
    .map(([k, v]) => [fieldLabel(k), formatValue(v)]);
}

/**
 * The item in a sentence or two (owner, 2026-11-30: summary first, the details folded under it),
 * written by a small model shortly after the item was made; null until then, and for items made
 * before or for a client in HIPAA mode, which show their details as before.
 */
export function itemSummary(item: Pick<InboxCardItem, "summary">): string | null {
  const s = item.summary;
  return typeof s === "string" && s.trim() !== "" ? s.trim() : null;
}

/**
 * An agent's summary as it reads: its sentences, and any lines it wrote as "- …" as a list. What
 * the agent wrote is data, shown as text.
 */
export function SummaryText({ text, testId }: { text: string; testId?: string }) {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const blocks: ({ kind: "p"; text: string } | { kind: "ul"; items: string[] })[] = [];
  for (const line of lines) {
    const bullet = /^[-•*]\s+(.*)$/.exec(line);
    const last = blocks[blocks.length - 1];
    if (bullet?.[1]) {
      if (last?.kind === "ul") last.items.push(bullet[1]);
      else blocks.push({ kind: "ul", items: [bullet[1]] });
    } else blocks.push({ kind: "p", text: line });
  }
  return (
    <div className="flex flex-col gap-1.5 text-ink" data-testid={testId}>
      {blocks.map((b, i) =>
        b.kind === "p" ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: the summary's own order, fixed.
          <p key={i}>{b.text}</p>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: the summary's own order, fixed.
          <ul key={i} className="flex list-disc flex-col gap-1 pl-5">
            {b.items.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

/** "From, Channel, Message, …": what More details holds, by its first labels. */
export function factsHint(labels: string[]): string | null {
  if (labels.length === 0) return null;
  const shown = labels.slice(0, 3).join(", ");
  return labels.length > 3 ? `${shown}, …` : shown;
}

/**
 * An agent's directory suggestion (plan §1.27) in plain words: why, and each field it would set.
 * What the agent wrote is data, shown as text.
 */
export function suggestionFacts(
  payload: Record<string, unknown>,
  i18n: I18n,
): [string, string][] | null {
  const s = payload.directorySuggestion;
  if (!isPlainObject(s)) return null;
  const change = DirectorySuggestionChange.safeParse(s.change);
  if (!change.success) return null;
  const c = change.data;
  const fields =
    c.action === "add_person"
      ? c.person
      : c.action === "add_organization"
        ? c.organization
        : c.changes;
  const facts: [string, string][] = [];
  if (typeof s.reason === "string") facts.push([i18n.t("directory.suggestions.why"), s.reason]);
  for (const [k, v] of Object.entries(fields)) {
    facts.push([directoryFieldName(k, i18n), directoryValue(v, i18n)]);
  }
  if (s.changesAddress === true) {
    facts.push([
      i18n.t("directory.import.changesAddress"),
      i18n.t("directory.suggestions.address"),
    ]);
  }
  return facts;
}

// v0.12 W2-D
/** A change Sloan drafted (plan §1.47): its "now" and "after" lines, in the server's words. */
export function accountChangeFacts(
  payload: Record<string, unknown>,
  { t }: Pick<I18n, "t">,
): [string, string][] | null {
  const c = payload.accountChange;
  if (!isPlainObject(c)) return null;
  const lines = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").join("\n") : "";
  return [
    [t("change.now"), lines(c.now)],
    [t("change.after"), lines(c.after)],
  ];
}

/**
 * Signed record saves (step model §10f): a save to our own records waiting for a signature, as why
 * it waits and each field it sets (before → after; a new record's values alone), in the server's
 * words. What the agent proposed is data, shown as text.
 */
export function recordSaveFacts(
  payload: Record<string, unknown>,
  { t }: Pick<I18n, "t">,
): [string, string][] | null {
  const s = payload.recordSave;
  if (!isPlainObject(s)) return null;
  const facts: [string, string][] = [];
  if (typeof s.why === "string") facts.push([t("change.recordSave.why"), s.why]);
  const changes = Array.isArray(s.changes) ? s.changes : [];
  for (const c of changes) {
    if (!isPlainObject(c) || typeof c.label !== "string") continue;
    facts.push([
      c.label,
      s.action === "update"
        ? `${formatValue(c.before)} → ${formatValue(c.after)}`
        : formatValue(c.after),
    ]);
  }
  return facts;
}

/** v0.12 W2-D: a change Sloan drafted is signed through its own route. */
export function isAccountChangeItem(item: Pick<InboxCardItem, "payload">): boolean {
  return isPlainObject(item.payload.accountChange);
}

/** An item's accent colour, from its status badge's tone (none for neutral and slate). */
/** A status badge's tone as the accent on a card's or a row's left edge. */
export const BADGE_ACCENT: Record<Tone, AccentTone | undefined> = {
  neutral: undefined,
  accent: undefined,
  positive: "positive",
  warning: "signal",
  risk: "risk",
  person: "copper",
};

/** An item's status in a word and its tone: "Needs approval" (signal), "Approved by you" (copper). */
export function statusBadge(
  item: InboxCardItem,
  outcome: string | null,
  { t }: Pick<I18n, "t">,
): { label: string; tone: Tone } {
  if (item.status === "expired") return { label: t("common.expired"), tone: "neutral" };
  // Resolved by a person (approved, answered): copper; rejected or declined stays neutral.
  if (item.status === "resolved") {
    // The outcome is outcomeText's: "Rejected by Ana" starts with "Rejected" in every language
    // (the message files keep the "…By" forms starting with the plain word).
    const declined = [t("inbox.outcome.rejected"), t("inbox.outcome.declined")].some((w) =>
      (outcome ?? "").startsWith(w),
    );
    return { label: outcome ?? t("inbox.outcome.resolved"), tone: declined ? "neutral" : "person" };
  }
  // Open items wait on you: signal, with a word.
  if (item.kind === "external_action") {
    return { label: t("inbox.status.needsApproval"), tone: "warning" };
  }
  if (typeof item.payload.accessRelease === "object" && item.payload.accessRelease !== null) {
    return { label: t("release.needsCode"), tone: "warning" };
  }
  if (item.kind === "request") return { label: t("inbox.status.needsAnswer"), tone: "warning" };
  return { label: t("common.waiting"), tone: "warning" };
}

/**
 * An item's title as its card reads it: a change to a client's tool by what it does ("Create a
 * bill in QuickBooks"), anything else by its own title. For a row that opens the card.
 */
export function inboxItemTitle(
  item: InboxCardItem,
  i18n: Pick<I18n, "locale" | "t">,
  connectorNames?: Record<string, string>,
): string {
  if (item.kind !== "external_action") return itemTitle(item, i18n.t);
  const tool = typeof item.payload.tool === "string" ? item.payload.tool : null;
  if (!tool) return item.title;
  const connector =
    typeof item.payload.connector === "string" ? item.payload.connector : connectorOf(tool);
  const toolName = item.display?.connectorName
    ? item.display.connectorName
    : connector
      ? connectorName(connector, connectorNames)
      : null;
  return changeHeading(
    toolName ? { connectorName: toolName, tool: item.display?.tool ?? null } : null,
    tool,
    item.payload.before,
    item.payload.input,
    i18n.locale,
  ).title;
}

export function InboxCard({
  item,
  context,
  runHref,
  recordHref,
  sourceNames,
  documentHref,
  connectorNames,
  onResolve,
  waitingOn,
  outcome,
  renderRelease,
  showToolId,
  testId,
  onUndo,
  onUndoChange,
  surface = "portal",
}: {
  item: InboxCardItem;
  /** "Record keeping · Client A": who asks, for whom. */
  context?: string | null;
  runHref?: string | null;
  /** The record page for a source id (payload `sources`, invariant 10), in this surface. */
  recordHref?: ((id: string) => string) | null;
  /** S5.6: the cited records' names, by id, as the list served them. */
  sourceNames?: Readonly<Record<string, string>> | undefined;
  /** The document page for a document the change rests on (its Evidence), in this surface. */
  documentHref?: ((id: string) => string) | null;
  connectorNames?: Record<string, string>;
  /** Null when this person can't resolve it (it is someone else's), or it is not open. */
  onResolve: ((body: ResolveInput) => Promise<void>) | null;
  /** Why there are no buttons on an open item ("Waiting on the client admin"). */
  waitingOn?: string | null;
  /** How it was resolved ("Approved by Ana"). */
  outcome?: string | null;
  /**
   * A request for a human release code (docs/plan.md §1.26) is answered only with the code, never
   * by a click: the surface that lets its person enter one renders it here.
   */
  renderRelease?: ((item: InboxCardItem) => ReactNode) | null;
  /** The back office names the tool by its id as well; clients never see tool ids. */
  showToolId?: boolean;
  testId?: string;
  /** v0.12 W1-D: takes back an approval inside its undo window; null where nobody may. */
  onUndo?: (() => Promise<void>) | null;
  /**
   * R5: takes back a write that went ahead before a late no (the item's `payload.undo`), through
   * the surface's undo route; null where nobody may.
   */
  onUndoChange?: (() => Promise<UndoChangeResult>) | null;
  /** Which inbox shows it: a pack's review card calls that surface's routes. */
  surface?: "portal" | "ops";
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [answer, setAnswer] = useState("");
  const [values, setValues] = useState<FieldValues>({});
  const i18n = useI18n();
  const { t } = i18n;
  const open = item.status === "open";
  // v0.25 (§10.26): the area owner's question is answered in words, as a person's question is.
  const asks = item.kind === "request" || isOwnerQuestion(item);
  const choices = item.kind === "request" ? quickAnswers(item.payload, i18n.locale) : null;
  // Owner, 2026-11-28: a person step's fields, each handed on by its name.
  const fields = item.kind === "request" ? askedFields(item.payload) : null;
  const fieldsMissing = fields ? missingRequired(fields, values, choices !== null) : false;
  const undoable =
    !open && !!onUndo && !!item.deliverAfter && new Date(item.deliverAfter).getTime() > Date.now();
  const badge = statusBadge(item, outcome ?? null, i18n);
  const isChange = item.kind === "external_action";
  // A test run's approval of a change: the same change, shown the same way, under its own title
  // ("… approve it for the test (nothing is written)"). Staging, 2026-11-28: it showed only
  // "Not written: true".
  const isTestChange =
    item.kind === "approval" &&
    item.payload.testRun === true &&
    typeof item.payload.tool === "string" &&
    isPlainObject(item.payload.input);
  const showsChange = isChange || isTestChange;
  const isRelease =
    typeof item.payload.accessRelease === "object" && item.payload.accessRelease !== null;
  const tool = typeof item.payload.tool === "string" ? item.payload.tool : null;
  const connector =
    typeof item.payload.connector === "string"
      ? item.payload.connector
      : tool
        ? connectorOf(tool)
        : null;
  // The connector by its name ("QuickBooks"): from the API's display, else the names passed in.
  const toolName = item.display?.connectorName
    ? item.display.connectorName
    : connector
      ? connectorName(connector, connectorNames)
      : null;
  const heading =
    isChange && tool
      ? changeHeading(
          toolName ? { connectorName: toolName, tool: item.display?.tool ?? null } : null,
          tool,
          item.payload.before,
          item.payload.input,
          i18n.locale,
        )
      : null;
  // A pack's review (e.g. the Materials match review) brings its own card and its own finish.
  const ReviewCard = showsChange ? null : packReviewCard(item.payload);
  const facts =
    showsChange || ReviewCard
      ? []
      : (suggestionFacts(item.payload, i18n) ??
        // v0.12 W2-D: a change Sloan drafted, as its now and after lines.
        accountChangeFacts(item.payload, i18n) ??
        // Signed record saves: why it waits and each field it sets.
        recordSaveFacts(item.payload, i18n) ??
        payloadFacts(item.payload));
  const steps = findingSteps(item.payload);
  const summary = itemSummary(item);
  const sources = Array.isArray(item.payload.sources)
    ? item.payload.sources.filter((x): x is string => typeof x === "string")
    : [];

  // What the item rests on and asks about, in full: under its summary when the agent wrote one.
  const itemBody = (
    <>
      {showsChange ? (
        <>
          <ChangeTables
            before={item.payload.before}
            input={item.payload.input}
            display={item.display?.tool}
            names={item.display?.names}
          />
          <SentAs before={item.payload.before} />
          {/* B3: the decisions its step rests on that nobody has discussed yet. */}
          <UndiscussedLines payload={item.payload} />
          {/* Round 4 D: what it rests on, and the second check. */}
          <ChangeEvidence item={item} surface={surface} documentHref={documentHref ?? null} />
        </>
      ) : ReviewCard ? (
        <ReviewCard
          itemId={item.id}
          surface={surface}
          open={open}
          onResolve={onResolve ? (body) => resolve(body) : null}
        />
      ) : facts.length > 0 ? (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1.5 text-sm">
          {facts.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-muted">{k}</dt>
              <dd className="break-words whitespace-pre-line text-ink">
                <ShowAll text={v} chars={400} />
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
    </>
  );

  async function resolve(body: ResolveInput) {
    if (!onResolve) return;
    setBusy(true);
    setError(null);
    try {
      await onResolve(body);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    // The Mezonas SignCard (mz-sign): one decision per card, what changes before and after, the
    // run behind it as a Receipt, then the decision.
    // Its state as a thin accent on the left (design pass), the colour of its status badge.
    <article
      data-testid={testId ?? `inbox-item-${item.id}`}
      className="mz-sign ui-accent ui-accent--left"
      data-tone={BADGE_ACCENT[badge.tone]}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={badge.tone} testId="inbox-item-status">
            {badge.label}
          </Badge>
          <Tag>{KIND_LABEL[item.kind] ? t(KIND_LABEL[item.kind] as PlainKey) : item.kind}</Tag>
        </div>
        <span className="text-sm text-ink-muted">
          {[context, shortTime(item.createdAt, undefined, i18n)].filter(Boolean).join(" · ")}
        </span>
      </div>

      <div className="flex flex-col gap-1">
        <h3 className="mz-sign__title text-lg leading-6 font-medium">
          {heading ? heading.title : itemTitle(item, t)}
        </h3>
        {isChange ? (
          <p className="text-sm text-ink-muted" data-testid="inbox-item-description">
            {heading?.description ?? (tool ? item.title.replace(` (${tool})`, "") : item.title)}
            {tool && showToolId ? <span className="ml-2 reference">{tool}</span> : null}
          </p>
        ) : null}
      </div>

      {/* v0.25 (§10.26): the run's conversation with its owner so far, above this item. */}
      <OwnerThreadHistory
        thread={item.ownerThread}
        itemId={item.id}
        testId="inbox-item-owner-thread"
      />

      {summary ? <SummaryText text={summary} testId="inbox-item-summary" /> : null}

      {summary && (showsChange || facts.length > 0) ? (
        <MoreDetails
          testId="inbox-item-details"
          hint={showsChange ? null : factsHint(facts.map(([k]) => k))}
        >
          {itemBody}
        </MoreDetails>
      ) : (
        itemBody
      )}

      {steps && steps.length > 0 ? (
        <div className="flex flex-col gap-1.5" data-testid="inbox-item-steps">
          <span className="text-sm font-medium text-ink">{t("inbox.findingSteps")}</span>
          <ol className="list-decimal flex flex-col gap-1 pl-5 text-ink">
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}

      {isRelease && open && renderRelease ? renderRelease(item) : null}

      <LateAnswer payload={item.payload} surface={surface} onUndo={onUndoChange ?? null} />

      {item.kind === "request" && open && onResolve && !isRelease && fields && !ReviewCard ? (
        <AskedFieldsForm
          id={item.id}
          fields={fields}
          choices={choices !== null}
          values={values}
          onChange={setValues}
        />
      ) : asks && open && onResolve && !isRelease && !choices && !ReviewCard ? (
        <label className="ds-field" htmlFor={`answer-${item.id}`}>
          <span className="text-sm font-medium text-ink">{t("inbox.yourAnswer")}</span>
          <textarea
            id={`answer-${item.id}`}
            data-testid="inbox-item-answer-input"
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            rows={2}
            className="ds-textarea text-base"
          />
        </label>
      ) : null}

      {runHref || (recordHref && sources.length > 0) ? (
        <div className="mz-sign__receipts">
          {runHref ? (
            <Link to={runHref} className="mz-receipt" data-testid="inbox-item-run-open">
              <Icon name="worksheet" size={14} className="ds-icon" />
              {t("inbox.viewRun")}
            </Link>
          ) : null}
          {recordHref ? (
            <SourceLinks
              ids={sources}
              href={recordHref}
              testId="inbox-item-sources"
              names={sourceNames}
            />
          ) : null}
        </div>
      ) : null}

      {error ? <ErrorNotice error={error} /> : null}

      <footer className="mz-sign__foot">
        <p className="text-sm text-ink-muted">
          {open
            ? onResolve
              ? isChange
                ? t("inbox.nothingChangesUntilSign")
                : item.dueAt
                  ? t("inbox.waitsUntil", { time: shortTime(item.dueAt, undefined, i18n) })
                  : null
              : (waitingOn ?? null)
            : outcome
              ? `${outcome}${item.resolvedAt ? ` · ${shortTime(item.resolvedAt, undefined, i18n)}` : ""}`
              : null}
        </p>
        {open ? null : (
          <DecisionReason
            note={item.resolutionNote}
            testId="inbox-item-reason"
            className="w-full"
          />
        )}
        {undoable ? (
          <div className="flex items-center gap-2">
            <span className="text-sm text-ink-muted">{t("inbox.undoWindow")}</span>
            <Button
              data-testid="inbox-item-undo"
              variant="ghost"
              disabled={busy}
              onClick={() => {
                if (!onUndo) return;
                setBusy(true);
                setError(null);
                onUndo()
                  .catch(setError)
                  .finally(() => setBusy(false));
              }}
            >
              {t("inbox.undo")}
            </Button>
          </div>
        ) : null}
        {open && onResolve && !isRelease && !ReviewCard && choices ? (
          <div className="flex flex-wrap gap-2" data-testid="inbox-item-choices">
            {choices.map((c) => (
              <Button
                key={c.value}
                data-testid={`inbox-item-choice-${c.value}`}
                variant="primary"
                disabled={busy || fieldsMissing}
                onClick={() =>
                  void resolve({
                    decision: "approve",
                    answer: fields ? answerOf(fields, values, c.value) : c.value,
                  })
                }
              >
                {c.label}
              </Button>
            ))}
          </div>
        ) : open && onResolve && !isRelease && !ReviewCard ? (
          <Actions
            kind={asks ? "request" : item.kind}
            finding={isFinding(item)}
            busy={busy}
            toolName={toolName}
            answer={answer}
            form={fields ? { answer: answerOf(fields, values), ready: !fieldsMissing } : null}
            onResolve={(b) => void resolve(b)}
          />
        ) : null}
      </footer>
    </article>
  );
}

function Actions({
  kind,
  finding,
  busy,
  toolName,
  answer,
  form,
  onResolve,
}: {
  kind: string;
  /** A supervisor finding: one "Done" once the person has taken the steps. */
  finding: boolean;
  busy: boolean;
  toolName: string | null;
  answer: string;
  /** A request that asks for fields: what its boxes answer, and whether each one it needs is in. */
  form?: { answer: Record<string, unknown>; ready: boolean } | null;
  onResolve: (body: ResolveInput) => void;
}) {
  const { t } = useI18n();
  // QA2 WR7: Reject asks why (optional) before it goes.
  const [rejecting, setRejecting] = useState(false);
  if (kind === "change_request") {
    return (
      <Link to="/ops/build/issues" className="ui-link text-sm text-link underline">
        {t("inbox.openRequestsQueue")}
      </Link>
    );
  }
  if (finding) {
    return (
      <Button
        data-testid="inbox-item-done"
        variant="primary"
        disabled={busy}
        onClick={() => onResolve({ decision: "approve" })}
      >
        {t("inbox.findingDone")}
      </Button>
    );
  }
  if (kind === "request") {
    return (
      <div className="flex gap-2">
        <Button
          data-testid="inbox-item-decline"
          variant="ghost"
          disabled={busy}
          onClick={() => onResolve({ decision: "reject" })}
        >
          {t("inbox.decline")}
        </Button>
        <Button
          data-testid="inbox-item-answer-send"
          variant="primary"
          disabled={
            busy ||
            (form
              ? !form.ready || Object.keys(form.answer).length === 0
              : answer.trim().length === 0)
          }
          onClick={() =>
            onResolve({ decision: "approve", answer: form ? form.answer : answer.trim() })
          }
        >
          {t("inbox.sendAnswer")}
        </Button>
      </div>
    );
  }
  if (rejecting) {
    return (
      <RejectReason
        busy={busy}
        label={t("inbox.reject")}
        testId="inbox-item-reject-reason"
        onCancel={() => setRejecting(false)}
        onReject={(note) => onResolve({ decision: "reject", ...(note ? { note } : {}) })}
      />
    );
  }
  return (
    <div className="flex gap-2">
      <Button
        data-testid="inbox-item-reject"
        variant="ghost"
        disabled={busy}
        onClick={() => setRejecting(true)}
      >
        {t("inbox.reject")}
      </Button>
      <Button
        data-testid="inbox-item-approve"
        variant="primary"
        className="font-semibold"
        disabled={busy}
        onClick={() => onResolve({ decision: "approve" })}
      >
        {/* Approving an action is always "Approve" (QA round 1 words). */}
        {kind === "external_action" && toolName
          ? t("inbox.signAndUpdate", { tool: toolName })
          : t("inbox.sign")}
      </Button>
    </div>
  );
}

/**
 * A first text (docs/plan.md §1.97): the words as they will go, with the client's name and the
 * opt-out line the send adds in code, so the person signing sees exactly what goes out.
 */
function SentAs({ before }: { before: unknown }) {
  const { t } = useI18n();
  const b = before as { sentAs?: unknown } | null;
  if (!b || typeof b.sentAs !== "string") return null;
  return (
    <div className="flex flex-col gap-1.5" data-testid="inbox-item-sent-as">
      <span className="text-sm font-medium text-ink">{t("inbox.sentAs")}</span>
      <p className="mz-sign__side text-sm break-words whitespace-pre-line text-ink">{b.sentAs}</p>
      <p className="text-sm text-ink-muted">{t("inbox.sentAsNote")}</p>
    </div>
  );
}
