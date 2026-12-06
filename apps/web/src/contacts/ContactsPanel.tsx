// A client's contacts and their consent (plan §1.22): a person's consent and reach preferences in
// their detail on the portal's Contacts (`ContactConsent`; the client admin edits them) and under
// Manage on a person in the back office's Directory (it was a list of its own on Messaging until
// staging, 2026-12-06: too many people for one page). The same rules on both: numbers in international form,
// consent per channel with how it was given, an opt-out that stops every channel. A STOP text is
// lifted only by the contact texting START, so its opt-out has no "lift" button here. Reach out
// (plan §1.25) adds email, preferred channels in order, the contact's own timezone and quiet hours,
// roles and notes; the operator and the client admin both edit them, and every edit is logged.
// Words in the reader's language (docs/plan.md §1.18; English in the back office). What contacts
// wrote, call transcripts and email text are untrusted data: shown as text, never translated.
import {
  CONSENT_SOURCE_MAX,
  CONTACT_NOTES_MAX,
  type ConsentChannel,
  type Contact,
  type ContactConsentChangeInput,
  type ContactPatchInput,
  LOCALE_NAMES,
  LOCALES,
  type Locale,
  REACH_CHANNELS,
  type ReachChannel,
} from "@countersign/core";
import { type FormEvent, useState } from "react";
import { isApiError } from "../api/client";
import { apiRoutes } from "../api/routes";
import { useApi, useApiClient } from "../api/useApi";
import type { PlainKey } from "../i18n/catalog";
import { errorText as apiErrorText } from "../i18n/errors";
import { type I18n, useI18n } from "../i18n/i18n";
import { Field, Select, TextInput } from "../ui/forms";
import { PhoneInput, phoneForApi, phoneForField } from "../ui/PhoneInput";
import { Badge, Button, ErrorNotice, Loading, SectionLabel } from "../ui/primitives";
// P-7
import { TranslatedText } from "../ui/translated";

export type ContactsSurface = { kind: "ops"; clientId: string } | { kind: "portal" };

const CHANNEL_KEY: Record<ReachChannel, PlainKey> = {
  sms: "contacts.channel.sms",
  whatsapp: "contacts.channel.whatsapp",
  voice: "contacts.channel.voice",
  email: "contacts.channel.email",
};

/** Delivery and call statuses we have words for; any other shows as the carrier wrote it. */
const STATUS_KEY: Record<string, PlainKey> = {
  queued: "contacts.status.queued",
  sent: "contacts.status.sent",
  delivered: "contacts.status.delivered",
  undelivered: "contacts.status.undelivered",
  failed: "contacts.status.failed",
  read: "contacts.status.read",
  received: "contacts.status.received",
  unverified: "contacts.status.unverified",
  // §1.194: from another address at the contact's company (a colleague), kept for a person.
  other_sender: "contacts.status.other_sender",
  replied: "contacts.status.replied",
  not_sent: "contacts.status.not_sent",
  no_reply: "contacts.status.no_reply",
  completed: "contacts.status.completed",
  busy: "contacts.status.busy",
  "no-answer": "contacts.status.no-answer",
};

/** What can be agreed to: texts, WhatsApp, calls from an automated assistant, and email. */
type ConsentChoice = ConsentChannel;

function problemText(error: unknown, fallback: PlainKey, i18n: I18n): string {
  return isApiError(error) ? apiErrorText(error, i18n) : i18n.t(fallback);
}

/** A language by its name in the reader's language: "Spanish", "Spanisch", "Portuguese (Brazil)". */
function languageName(code: string, i18n: I18n): string {
  try {
    const names = new Intl.DisplayNames([i18n.intl], {
      type: "language",
      languageDisplay: "standard",
    });
    return names.of(code) ?? code;
  } catch {
    return LOCALE_NAMES[code as Locale] ?? code;
  }
}

/** The writes for one surface, so the rest of the panel doesn't care which it is on. */
function useContactsApi(surface: ContactsSurface) {
  const api = useApiClient();
  const ops = surface.kind === "ops" ? surface.clientId : null;
  return {
    consent: (id: string, body: ContactConsentChangeInput) =>
      ops
        ? api.call(apiRoutes.opsContactConsent, { params: { id: ops, contactId: id }, body })
        : api.call(apiRoutes.portalContactConsent, { params: { id }, body }),
    update: (id: string, body: ContactPatchInput) =>
      ops
        ? api.call(apiRoutes.opsUpdateContact, { params: { id: ops, contactId: id }, body })
        : api.call(apiRoutes.portalUpdateContact, { params: { id }, body }),
    ops,
  };
}

export function ConsentPills({ contact }: { contact: Contact }) {
  const { t } = useI18n();
  if (contact.optedOut) {
    return (
      <Badge testId={`contact-${contact.id}-opted-out`}>
        {contact.optedOut.source === "keyword:STOP"
          ? t("contacts.optedOutByText")
          : t("contacts.optedOut")}
      </Badge>
    );
  }
  const pill = (channel: ReachChannel, agreed: boolean | undefined) =>
    agreed
      ? t("contacts.agreed", { channel: t(CHANNEL_KEY[channel]) })
      : t("contacts.notAgreed", { channel: t(CHANNEL_KEY[channel]) });
  return (
    <>
      {(["sms", "whatsapp"] as const)
        .filter((ch) => (ch === "sms" ? contact.phone : contact.whatsapp))
        .map((ch) => (
          <Badge
            key={ch}
            tone={contact.canMessage[ch] ? "positive" : "neutral"}
            testId={`contact-${contact.id}-${ch}`}
          >
            {pill(ch, contact.canMessage[ch])}
          </Badge>
        ))}
      {contact.phone ? (
        <Badge
          tone={contact.canCall ? "positive" : "neutral"}
          testId={`contact-${contact.id}-voice`}
        >
          {pill("voice", contact.canCall)}
        </Badge>
      ) : null}
      {contact.email ? (
        <Badge
          tone={contact.canEmail ? "positive" : "neutral"}
          testId={`contact-${contact.id}-email`}
        >
          {pill("email", contact.canEmail)}
        </Badge>
      ) : null}
    </>
  );
}

/**
 * What a person agreed to, short, for a row in the back office's Directory: each channel they
 * have an address for, named and tinted when agreed; or that they opted out.
 */
export function ReachTags({ contact }: { contact: Contact }) {
  const { t } = useI18n();
  if (contact.optedOut) return <Badge>{t("contacts.optedOut")}</Badge>;
  const tags: [ReachChannel, boolean][] = [];
  if (contact.phone) tags.push(["sms", !!contact.canMessage.sms]);
  if (contact.whatsapp) tags.push(["whatsapp", !!contact.canMessage.whatsapp]);
  if (contact.phone) tags.push(["voice", !!contact.canCall]);
  if (contact.email) tags.push(["email", !!contact.canEmail]);
  return (
    <>
      {tags.map(([ch, agreed]) => (
        <Badge
          key={ch}
          tone={agreed ? "positive" : "neutral"}
          testId={`contact-${contact.id}-tag-${ch}`}
        >
          {agreed ? `✓ ${t(CHANNEL_KEY[ch])}` : t(CHANNEL_KEY[ch])}
        </Badge>
      ))}
    </>
  );
}

/** The contact's details: addresses, how and when they like to be reached, roles and notes. */
function ContactDetails({
  contact,
  api,
  onChanged,
}: {
  contact: Contact;
  api: Pick<ReturnType<typeof useContactsApi>, "update">;
  onChanged: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const [email, setEmail] = useState(contact.email ?? "");
  const [phone, setPhone] = useState(phoneForField(contact.phone));
  const [whatsapp, setWhatsapp] = useState(phoneForField(contact.whatsapp));
  const [language, setLanguage] = useState(contact.language ?? "");
  const [preferred, setPreferred] = useState<ReachChannel[]>(contact.preferredChannels ?? []);
  const [timezone, setTimezone] = useState(contact.timezone ?? "");
  const [quietStart, setQuietStart] = useState(contact.quietHours?.start ?? "");
  const [quietEnd, setQuietEnd] = useState(contact.quietHours?.end ?? "");
  const [roles, setRoles] = useState((contact.roles ?? []).join(", "));
  const [notes, setNotes] = useState(contact.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function setRank(index: number, value: string) {
    const next = preferred.filter((_, i) => i < index);
    if (value) next.push(value as ReachChannel);
    setPreferred([...new Set(next)]);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSaved(false);
    const quiet =
      quietStart && quietEnd
        ? { start: quietStart, end: quietEnd }
        : quietStart || quietEnd
          ? undefined
          : null;
    if (quiet === undefined) {
      setError(t("contacts.problem.quietHours"));
      setBusy(false);
      return;
    }
    try {
      await api.update(contact.id, {
        email: email.trim() || null,
        phone: phoneForApi(phone) || null,
        whatsapp: phoneForApi(whatsapp) || null,
        // Sent only when changed: a language saved before the six were enforced stays as it is.
        ...(language === (contact.language ?? "")
          ? {}
          : { language: (language || null) as Locale | null }),
        preferredChannels: preferred,
        timezone: timezone.trim() || null,
        quietHours: quiet,
        roles: roles
          .split(",")
          .map((r) => r.trim().toLowerCase())
          .filter(Boolean),
        notes: notes.trim() || null,
      });
      setSaved(true);
      onChanged();
    } catch (err) {
      setError(problemText(err, "contacts.problem.notSaved", i18n));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => void save(e)}
      data-testid={`contact-${contact.id}-details`}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label={t("contacts.email")}>
          <TextInput
            value={email}
            type="email"
            onChange={(e) => setEmail(e.target.value)}
            data-testid={`contact-${contact.id}-email-input`}
          />
        </Field>
        <Field label={t("contacts.phone")}>
          <PhoneInput value={phone} onChange={setPhone} />
        </Field>
        <Field label={t("contacts.whatsapp")}>
          <PhoneInput value={whatsapp} onChange={setWhatsapp} />
        </Field>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Field key={i} label={i === 0 ? t("contacts.firstBy") : t("contacts.then")}>
            <Select
              value={preferred[i] ?? ""}
              disabled={i > preferred.length}
              onChange={(e) => setRank(i, e.target.value)}
              data-testid={`contact-${contact.id}-preferred-${i}`}
            >
              <option value="">
                {i === 0 ? t("contacts.noPreference") : t("contacts.nothingElse")}
              </option>
              {REACH_CHANNELS.filter((ch) => !preferred.slice(0, i).includes(ch)).map((ch) => (
                <option key={ch} value={ch}>
                  {t(CHANNEL_KEY[ch])}
                </option>
              ))}
            </Select>
          </Field>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
        <Field label={t("contacts.language")}>
          <Select value={language} onChange={(e) => setLanguage(e.target.value)}>
            <option value="">{t("contacts.yourLanguage")}</option>
            {LOCALES.map((code) => (
              <option key={code} value={code}>
                {languageName(code, i18n)}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t("contacts.timezone")} hint={t("contacts.emptyIsYours")}>
          <TextInput
            value={timezone}
            placeholder="America/Chicago"
            onChange={(e) => setTimezone(e.target.value)}
            data-testid={`contact-${contact.id}-timezone`}
          />
        </Field>
        <Field label={t("contacts.quietFrom")} hint={t("contacts.emptyIsYours")}>
          <TextInput
            value={quietStart}
            placeholder="21:00"
            onChange={(e) => setQuietStart(e.target.value)}
          />
        </Field>
        <Field label={t("contacts.quietUntil")}>
          <TextInput
            value={quietEnd}
            placeholder="08:00"
            onChange={(e) => setQuietEnd(e.target.value)}
          />
        </Field>
      </div>
      <Field label={t("contacts.roles")} hint={t("contacts.rolesHint")}>
        <TextInput
          value={roles}
          onChange={(e) => setRoles(e.target.value)}
          data-testid={`contact-${contact.id}-roles`}
        />
      </Field>
      <Field label={t("contacts.notes")}>
        <TextInput
          value={notes}
          maxLength={CONTACT_NOTES_MAX}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
      {error ? (
        <p role="alert" className="ds-error text-sm">
          {error}
        </p>
      ) : null}
      <div className="flex items-center gap-3">
        <Button
          type="submit"
          size="sm"
          variant="primary"
          disabled={busy}
          data-testid={`contact-${contact.id}-save`}
        >
          {t("contacts.saveDetails")}
        </Button>
        {saved ? <span className="text-sm text-ink-muted">{t("contacts.saved")}</span> : null}
      </div>
    </form>
  );
}

/**
 * Record consent for a channel (and how it was given), withdraw it, opt the person out of every
 * channel, or lift an opt-out we recorded (a STOP text is lifted only by START).
 */
function ConsentForm({
  contact,
  api,
  onChanged,
}: {
  contact: Contact;
  api: Pick<ReturnType<typeof useContactsApi>, "consent">;
  onChanged: () => void;
}) {
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [channel, setChannel] = useState<ConsentChoice>(contact.phone ? "sms" : "whatsapp");
  const [source, setSource] = useState("");
  const [where, setWhere] = useState("");

  async function change(body: ContactConsentChangeInput) {
    setBusy(true);
    setError(null);
    try {
      await api.consent(contact.id, body);
      setSource("");
      setWhere("");
      onChanged();
    } catch (e) {
      setError(problemText(e, "contacts.problem.notSaved", i18n));
    } finally {
      setBusy(false);
    }
  }

  const keywordOptOut = contact.optedOut?.source === "keyword:STOP";
  return (
    <>
      {contact.optedOut ? (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span className="text-ink-muted">
            {keywordOptOut
              ? t("contacts.stoppedByText", { date: fmt.date(contact.optedOut.at) })
              : t("contacts.optedOutOn", { date: fmt.date(contact.optedOut.at) })}
          </span>
          {keywordOptOut ? null : (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void change({ action: "lift_opt_out" })}
              data-testid={`contact-${contact.id}-lift`}
            >
              {t("contacts.liftOptOut")}
            </Button>
          )}
        </div>
      ) : (
        <>
          {contact.phone || contact.email ? (
            // §1.97, §1.98: they gave the client this number for business: calls and email (texts need a sign-up).
            <form
              className="flex flex-col gap-3"
              data-testid={`contact-${contact.id}-business`}
              onSubmit={(e) => {
                e.preventDefault();
                if (where.trim()) void change({ action: "relationship", source: where.trim() });
              }}
            >
              <div className="flex flex-col gap-1">
                <span className="text-sm font-medium text-ink">{t("contacts.business")}</span>
                <span className="text-sm text-ink-muted">{t("contacts.businessHint")}</span>
              </div>
              <Field label={t("contacts.businessWhere")} hint={t("contacts.businessWhereHint")}>
                <TextInput
                  value={where}
                  required
                  maxLength={CONSENT_SOURCE_MAX}
                  onChange={(e) => setWhere(e.target.value)}
                  data-testid={`contact-${contact.id}-business-where`}
                />
              </Field>
              <div>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={busy || !where.trim()}
                  data-testid={`contact-${contact.id}-business-record`}
                >
                  {t("contacts.businessRecord")}
                </Button>
              </div>
            </form>
          ) : null}
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (source.trim()) void change({ action: "grant", channel, source: source.trim() });
            }}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
              <Field label={t("contacts.consentChannel")}>
                <Select
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as ConsentChoice)}
                  data-testid={`contact-${contact.id}-channel`}
                >
                  <option value="sms">{t("contacts.channel.sms")}</option>
                  <option value="whatsapp">{t("contacts.channel.whatsapp")}</option>
                  <option value="voice">{t("contacts.consentOption.voice")}</option>
                  <option value="email">{t("contacts.channel.email")}</option>
                </Select>
              </Field>
              <Field label={t("contacts.howAgreed")} hint={t("contacts.howAgreedHint")}>
                <TextInput
                  value={source}
                  maxLength={CONSENT_SOURCE_MAX}
                  onChange={(e) => setSource(e.target.value)}
                  data-testid={`contact-${contact.id}-source`}
                />
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                variant="primary"
                size="sm"
                disabled={busy || !source.trim()}
                data-testid={`contact-${contact.id}-grant`}
              >
                {t("contacts.recordConsent")}
              </Button>
              {contact.consent[channel] ? (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void change({ action: "withdraw", channel })}
                >
                  {t("contacts.withdrawConsent")}
                </Button>
              ) : null}
              <Button
                size="sm"
                disabled={busy}
                onClick={() => void change({ action: "opt_out" })}
                data-testid={`contact-${contact.id}-opt-out`}
              >
                {t("contacts.optOutAll")}
              </Button>
            </div>
          </form>
        </>
      )}
      {error ? (
        <p role="alert" className="ds-error text-sm">
          {error}
        </p>
      ) : null}
    </>
  );
}

/** The channels on the relationship basis, with where the number came from (§1.97). */
function BusinessLine({ contact }: { contact: Contact }) {
  const i18n = useI18n();
  const { t } = i18n;
  if (contact.optedOut) return null;
  const on = REACH_CHANNELS.filter((ch) => contact.consent[ch]?.basis === "relationship");
  const source = on.map((ch) => contact.consent[ch]?.source).find(Boolean);
  if (on.length === 0 || !source) return null;
  return (
    <p className="text-sm text-ink" data-testid={`contact-${contact.id}-business-line`}>
      {t("contacts.businessLine", {
        channels: new Intl.ListFormat(i18n.intl, { type: "conjunction" }).format(
          on.map((ch) => t(CHANNEL_KEY[ch])),
        ),
        source,
      })}
    </p>
  );
}

/** How a person likes to be reached, in words: first by, then, quiet hours, their time zone. */
function ReachSummary({ contact }: { contact: Contact }) {
  const i18n = useI18n();
  const { t } = i18n;
  const order = contact.preferredChannels ?? [];
  const lines = [
    order.length > 0
      ? t("contacts.prefers", {
          channels: new Intl.ListFormat(i18n.intl, { type: "conjunction" }).format(
            order.map((ch) => t(CHANNEL_KEY[ch])),
          ),
        })
      : null,
    contact.quietHours
      ? t("contacts.quietLine", { start: contact.quietHours.start, end: contact.quietHours.end })
      : null,
    contact.timezone ? t("contacts.timezoneLine", { zone: contact.timezone }) : null,
    contact.language ? languageName(contact.language, i18n) : null,
  ].filter(Boolean);
  if (lines.length === 0) return null;
  return (
    <ul
      className="flex flex-col gap-0.5 text-sm text-ink"
      data-testid={`contact-${contact.id}-reach`}
    >
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/**
 * A person's consent per channel and how they like to be reached: in their detail on the portal's
 * Contacts (the client admin records or withdraws consent and edits the preferences; others read
 * them), and under Manage on a person in the back office's Directory, with their recent messages.
 */
export function ContactConsent({
  contact,
  canEdit,
  onChanged,
  surface = { kind: "portal" },
  pills = true,
}: {
  contact: Contact;
  canEdit: boolean;
  onChanged: () => void;
  surface?: ContactsSurface;
  /** False where the row above already shows them (the back office's Directory). */
  pills?: boolean;
}) {
  const { t } = useI18n();
  const api = useContactsApi(surface);
  const [open, setOpen] = useState<"consent" | "reach" | null>(null);
  return (
    <div className="flex flex-col gap-3" data-testid={`contact-${contact.id}-consent`}>
      {pills ? (
        <div className="flex flex-wrap gap-1.5">
          <ConsentPills contact={contact} />
        </div>
      ) : null}
      <BusinessLine contact={contact} />
      <ReachSummary contact={contact} />
      {canEdit ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              aria-expanded={open === "consent"}
              onClick={() => setOpen(open === "consent" ? null : "consent")}
              data-testid={`contact-${contact.id}-open`}
            >
              {t("contacts.consentEdit")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={open === "reach"}
              onClick={() => setOpen(open === "reach" ? null : "reach")}
              data-testid={`contact-${contact.id}-reach-edit`}
            >
              {t("contacts.reachEdit")}
            </Button>
          </div>
          {open === "consent" ? (
            <div className="flex flex-col gap-3 border-t border-line pt-3">
              <ConsentForm contact={contact} api={api} onChanged={onChanged} />
            </div>
          ) : null}
          {open === "reach" ? (
            <div className="border-t border-line pt-3">
              <ContactDetails contact={contact} api={api} onChanged={onChanged} />
            </div>
          ) : null}
        </>
      ) : null}
      {/* The portal shows a person's messages in its own block; the back office here. */}
      {api.ops ? (
        <div className="border-t border-line pt-3">
          <SectionLabel>{t("peoplePage.recent")}</SectionLabel>
          <ContactMessages api={api} contactId={contact.id} />
        </div>
      ) : null}
    </div>
  );
}

function ContactMessages({
  api,
  contactId,
}: {
  api: ReturnType<typeof useContactsApi>;
  contactId: string;
}) {
  const { t, fmt } = useI18n();
  const opsMessages = useApi(
    apiRoutes.opsContactMessages,
    api.ops ? { params: { id: api.ops, contactId } } : null,
  );
  const portalMessages = useApi(
    apiRoutes.portalContactMessages,
    api.ops ? null : { params: { id: contactId } },
  );
  const { data, error, loading } = api.ops ? opsMessages : portalMessages;
  if (loading && !data) return <Loading label={t("contacts.loadingMessages")} />;
  if (error) return <ErrorNotice error={error} />;
  if (!data || data.items.length === 0) {
    return <p className="text-sm text-ink-muted">{t("contacts.noMessages")}</p>;
  }
  return (
    <ol data-testid={`contact-${contactId}-messages`} className="flex flex-col gap-2">
      {data.items.slice(0, 20).map((m) => {
        const status = m.status ? STATUS_KEY[m.status] : undefined;
        return (
          <li key={m.id} className="text-sm">
            <span className="eyebrow text-ink-muted">
              {m.channel === "voice"
                ? m.direction === "in"
                  ? t("contacts.message.theyCalled")
                  : t("contacts.message.weCalled")
                : m.direction === "in"
                  ? t("contacts.message.theyWrote")
                  : t("contacts.message.weSent")}{" "}
              · {m.channel === "voice" ? t("contacts.message.call") : t(CHANNEL_KEY[m.channel])}
              {m.reachOut ? ` · ${t("contacts.message.reachOut")}` : ""} · {fmt.time(m.at)}
              {m.status ? ` · ${status ? t(status) : m.status}` : ""}
            </span>
            {/* The sender's words (a text, an email, a call transcript), shown as text, never as
                markup. P-7: with the client's working language on, the translation shows first
                and the original is one click away (docs/plan.md §1.69). */}
            <TranslatedText text={m.text} translation={m.translation} />
          </li>
        );
      })}
    </ol>
  );
}
