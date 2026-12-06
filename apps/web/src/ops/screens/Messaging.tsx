// `/ops/clients/:clientId/messaging` (plan §1.22): a client's texts and WhatsApp. The operator makes
// the client's Twilio subaccount, buys and releases its numbers (they cost money, so only here,
// never by an agent), marks the WhatsApp sender once Twilio has registered it, records and checks
// A2P 10DLC registration, and sets quiet hours; calls, email and WhatsApp's conversations follow.
// A list beside the page names each section and where it stands. The client's contacts and their
// consent moved to the Directory (staging, 2026-12-06: too many people for this page).
import type {
  A2pStatus,
  AvailableNumber,
  CallingStatus,
  CallsSetup,
  EmailSetup,
  MessagingSetup,
  QuietHours,
  TwilioNumber,
} from "@countersign/core";
import { formatAmount, numberFor, whatsappStatusOf } from "@countersign/core";
import { type FormEvent, type ReactNode, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { isApiError } from "../../api/client";
import { apiRoutes } from "../../api/routes";
import { useApi, useApiClient } from "../../api/useApi";
// v0.14 capture
import { ConversationsPanel } from "../../conversations/ConversationsPanel";
import { EN } from "../../i18n/i18n";
import { Field, Select, TextInput } from "../../ui/forms";
import {
  Badge,
  Button,
  Card,
  ErrorNotice,
  Loading,
  SectionLabel,
  type Tone,
} from "../../ui/primitives";
import { ClientFrame, clientPagePath } from "../client/ClientFrame";
// P-8: US texting registration by API
import { A2pRegistrationPanel } from "./A2pRegistration";
import { CallsPanel } from "./Calls";
import { CaptureDefault } from "./CaptureDefault";
import { EmailPanel } from "./EmailSetup";

const A2P: Record<A2pStatus, { label: string; tone: Tone }> = {
  not_started: { label: "Not started", tone: "neutral" },
  pending: { label: "In review", tone: "accent" },
  approved: { label: "Approved", tone: "positive" },
  failed: { label: "Refused", tone: "risk" },
};

function message(error: unknown): string {
  return isApiError(error) ? error.message : "That didn't work. Try again.";
}

/** Where a section of the page is, for the list beside it. */
type Place = { id: string; label: string; status?: string | undefined };

function count(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The page's sections in order (staging, 2026-12-06: a long page, hard to find your way in), each
 * with where it stands in a word or two where we know it. Texts and calls first, then email, then
 * WhatsApp's conversations; the people themselves are in the Directory.
 */
function places(
  setup: MessagingSetup | undefined,
  calls: CallsSetup | undefined,
  email: EmailSetup | undefined,
): { group: string; items: Place[] }[] {
  const twilio = setup?.twilio ?? null;
  const connected = twilio?.status === "connected" && !twilio.closedAt;
  const texts: Place[] = [
    {
      id: "twilio",
      label: "Twilio",
      status: !setup
        ? undefined
        : !setup.available
          ? "Not available yet"
          : twilio?.closedAt
            ? "Closed"
            : connected
              ? "Connected"
              : "Not set up",
    },
  ];
  if (connected) {
    texts.push(
      {
        id: "numbers",
        label: "Numbers",
        status: count(twilio.numbers.length, "number", "numbers"),
      },
      { id: "a2p", label: "US texting registration", status: A2P[twilio.a2p.status].label },
    );
    if (twilio.calling) {
      texts.push({
        id: "caller-id",
        label: "Caller name",
        status: twilio.calling.profileReady
          ? CALLING[twilio.calling.cnam.status].label
          : "Waiting on registration",
      });
    }
  }
  texts.push(
    {
      id: "quiet-hours",
      label: "Quiet hours",
      status: setup ? `${setup.quietHours.start} to ${setup.quietHours.end}` : undefined,
    },
    {
      id: "calls",
      label: "Calls",
      status: calls ? (calls.enabled ? "On" : "Off") : undefined,
    },
  );
  return [
    { group: "Texts and calls", items: texts },
    {
      group: "Email",
      items: [
        {
          id: "email",
          label: "Sending",
          status: email ? (email.connection?.from ?? "Not set up") : undefined,
        },
      ],
    },
    { group: "WhatsApp", items: [{ id: "conversations", label: "Conversations" }] },
  ];
}

export function OpsMessagingScreen() {
  const { clientId = "" } = useParams();
  const setup = useApi(apiRoutes.opsMessaging, { params: { id: clientId } });
  // The same answers the Calls and Email panels read (the store asks once), for the list's words.
  const calls = useApi(apiRoutes.opsCalls, { params: { id: clientId } });
  const email = useApi(apiRoutes.opsEmail, { params: { id: clientId } });
  const [override, setOverride] = useState<MessagingSetup | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const data = override ?? setup.data?.setup;
  const directory = clientPagePath(clientId, "directory");

  async function act(call: () => Promise<{ setup: MessagingSetup }>) {
    setBusy(true);
    setError(null);
    try {
      setOverride((await call()).setup);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <ClientFrame
      clientId={clientId}
      intro="How this client's agents reach people: texts, WhatsApp, calls and email."
    >
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[200px_minmax(0,1fr)]">
        <PageIndex
          groups={places(data, calls.data?.setup, email.data?.setup)}
          directory={directory}
        />
        <div className="flex min-w-0 flex-col gap-6">
          {/* The people and what each agreed to are in the Directory (staging, 2026-12-06: a
              list of every contact here grew past what one page can hold). */}
          <p className="text-sm text-ink-muted" data-testid="ops-messaging-people">
            The people agents reach, and what each agreed to, are in the{" "}
            <Link to={directory} className="text-slate underline">
              Directory
            </Link>
            .
          </p>
          {error ? (
            <div role="alert" className="ds-banner">
              {error}
            </div>
          ) : null}
          {setup.loading && !data ? <Loading /> : null}
          {setup.error ? <ErrorNotice error={setup.error} onRetry={setup.reload} /> : null}
          {data ? <TwilioSetup clientId={clientId} setup={data} busy={busy} act={act} /> : null}
          {data ? (
            <Section id="quiet-hours">
              <QuietHoursPanel clientId={clientId} setup={data} busy={busy} act={act} />
            </Section>
          ) : null}
          <Section id="calls">
            <CallsPanel clientId={clientId} />
          </Section>
          <Section id="email">
            <EmailPanel clientId={clientId} />
          </Section>
          {/* v0.14 capture: WhatsApp conversations and the client's default (docs/plan.md §1.55). */}
          <Section id="conversations">
            <CaptureDefault clientId={clientId} />
            <ConversationsPanel surface={{ kind: "ops", clientId }} />
          </Section>
        </div>
      </div>
    </ClientFrame>
  );
}

/** A section the list beside the page can scroll to. */
function Section({ id, children }: { id: string; children: ReactNode }) {
  return (
    <section id={`messaging-${id}`} className="scroll-mt-6">
      {children}
    </section>
  );
}

/** The list of the page's sections, beside it on a wide screen, with where each stands. */
function PageIndex({
  groups,
  directory,
}: {
  groups: { group: string; items: Place[] }[];
  directory: string;
}) {
  return (
    <nav
      aria-label="On this page"
      className="hidden self-start lg:sticky lg:top-6 lg:block"
      data-testid="ops-messaging-index"
    >
      <ul className="flex flex-col gap-5">
        {groups.map((g) => (
          <li key={g.group}>
            <span className="eyebrow text-ink-muted">{g.group}</span>
            <ul className="mt-1.5 flex flex-col">
              {g.items.map((p) => (
                <li key={p.id}>
                  <a
                    href={`#messaging-${p.id}`}
                    onClick={(e) => {
                      const el = document.getElementById(`messaging-${p.id}`);
                      if (!el?.scrollIntoView) return;
                      e.preventDefault();
                      el.scrollIntoView({ behavior: "smooth", block: "start" });
                    }}
                    className="-mx-2 block rounded px-2 py-1.5 hover:bg-surface-subtle"
                    data-testid={`ops-messaging-index-${p.id}`}
                  >
                    <span className="block text-sm text-ink">{p.label}</span>
                    {p.status ? (
                      <span className="block text-xs text-ink-muted">{p.status}</span>
                    ) : null}
                  </a>
                </li>
              ))}
            </ul>
          </li>
        ))}
        <li>
          <span className="eyebrow text-ink-muted">People</span>
          <Link
            to={directory}
            className="-mx-2 mt-1.5 block rounded px-2 py-1.5 text-sm text-ink hover:bg-surface-subtle"
            data-testid="ops-messaging-index-directory"
          >
            Directory
            <span className="block text-xs text-ink-muted">Contacts and their consent</span>
          </Link>
        </li>
      </ul>
    </nav>
  );
}

function TwilioSetup({
  clientId,
  setup,
  busy,
  act,
}: {
  clientId: string;
  setup: MessagingSetup;
  busy: boolean;
  act: Act;
}) {
  const api = useApiClient();
  const params = { id: clientId };
  const twilio = setup.twilio;
  return (
    <>
      <Section id="twilio">
        <Card testId="ops-messaging-setup">
          <SectionLabel>Twilio</SectionLabel>
          {!setup.available ? (
            <p className="text-ink-muted" data-testid="ops-twilio-unavailable">
              Texts and WhatsApp aren't set up for Mezonas yet. An engineer adds our Twilio key;
              then you can set up this client's numbers here.
            </p>
          ) : twilio?.closedAt || twilio?.closeError ? (
            // §1.160: a retired client's Twilio is given up hourly: numbers released, closed for good.
            <p className="text-ink-muted" data-testid="ops-twilio-closed">
              {twilio.closedAt
                ? `The client is retired. We released its numbers and closed its subaccount on ${EN.fmt.date(twilio.closedAt)}. It can't be reopened.`
                : `The client is retired. We're releasing its numbers and closing its subaccount; Twilio refused the last try (${twilio.closeError}), so we try again every hour.`}
            </p>
          ) : twilio === null || twilio.status !== "connected" ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-ink-muted">
                {twilio
                  ? "The client's subaccount is disconnected. Reconnect it to send again."
                  : "No subaccount yet. We make one under Mezonas' account, just for this client."}
              </p>
              <Button
                variant="primary"
                disabled={busy}
                onClick={() => void act(() => api.call(apiRoutes.opsTwilioProvision, { params }))}
                data-testid="ops-twilio-provision"
              >
                {twilio ? "Reconnect the subaccount" : "Set up the subaccount"}
              </Button>
            </div>
          ) : (
            <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-[180px_minmax(0,1fr)]">
              <dt className="text-ink-muted">Subaccount</dt>
              <dd className="reference" data-testid="ops-twilio-subaccount">
                {twilio.subaccountSid}
              </dd>
              <dt className="text-ink-muted">Inbound messages go to</dt>
              <dd className="reference break-all">{setup.webhooks.messages}</dd>
            </dl>
          )}
        </Card>
      </Section>
      {twilio?.status === "connected" ? (
        <>
          <Section id="numbers">
            <Numbers clientId={clientId} setup={setup} busy={busy} act={act} />
          </Section>
          <Section id="a2p">
            <A2pPanel clientId={clientId} setup={setup} busy={busy} act={act} />
          </Section>
          <Section id="caller-id">
            <CallerIdPanel clientId={clientId} setup={setup} busy={busy} act={act} />
          </Section>
        </>
      ) : null}
    </>
  );
}

type Act = (call: () => Promise<{ setup: MessagingSetup }>) => Promise<void>;

/** Twilio's sender statuses in plain words (§1.262). */
const SENDER_WORDS: Record<string, string> = {
  CREATING: "Twilio is creating the sender",
  PENDING_VERIFICATION: "waiting for the phone number to be verified",
  VERIFYING: "Meta is verifying the sender",
  TWILIO_REVIEW: "Twilio is reviewing the sender",
  DRAFT: "the sign-up isn't finished in Twilio",
  STUBBED: "the sign-up isn't finished in Twilio",
  OFFLINE: "Twilio shows the sender offline",
  GONE: "Twilio no longer lists the sender",
};

/** A number's WhatsApp, in plain words: on, being set up, or off with Twilio's reasons. */
function WhatsAppStatus({ n }: { n: TwilioNumber }) {
  const state = whatsappStatusOf(n);
  const s = n.whatsappSender;
  const reasons = (s?.reasons ?? []).map((r) => r.message).filter((m) => m !== "");
  const nameRejected = /reject|declin|denied/i.test(s?.displayNameStatus ?? "");
  const detail = [
    state === "setting_up" || state === "off" ? (SENDER_WORDS[s?.status ?? ""] ?? null) : null,
    ...(state === "off" || state === "setting_up" ? reasons : []),
    nameRejected ? "Meta turned down the display name" : null,
    state === "on" && s?.quality ? `quality ${s.quality.toLowerCase()}` : null,
    state === "on" && s?.limit ? `limit ${s.limit.toLowerCase()}` : null,
  ].filter((x): x is string => x !== null);
  return (
    <>
      {state === "on" ? (
        <Badge tone="positive" testId={`ops-number-${n.phoneNumber}-whatsapp`}>
          WhatsApp on
        </Badge>
      ) : state === "setting_up" ? (
        <Badge tone="warning" testId={`ops-number-${n.phoneNumber}-whatsapp`}>
          WhatsApp being set up
        </Badge>
      ) : state === "off" ? (
        <Badge tone="risk" testId={`ops-number-${n.phoneNumber}-whatsapp`}>
          WhatsApp off
        </Badge>
      ) : null}
      {detail.length > 0 ? (
        <span
          className="text-sm text-ink-muted"
          data-testid={`ops-number-${n.phoneNumber}-whatsapp-detail`}
        >
          {detail.join("; ")}
        </span>
      ) : null}
    </>
  );
}

function Numbers({
  clientId,
  setup,
  busy,
  act,
}: {
  clientId: string;
  setup: MessagingSetup;
  busy: boolean;
  act: Act;
}) {
  const api = useApiClient();
  const [areaCode, setAreaCode] = useState("");
  const [found, setFound] = useState<AvailableNumber[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const numbers = setup.twilio?.numbers ?? [];
  const linePrice = setup.phoneLinePrice
    ? `US$${formatAmount(setup.phoneLinePrice)}`
    : "set in Billing";
  // §1.160: the account sends texts and calls from the first number nobody owns. Any other number
  // nobody owns (not a WhatsApp sender) only receives: spare, and still paid for at Twilio.
  const sendsFrom = new Set(
    [numberFor(numbers, "sms")?.sid, numberFor(numbers, "voice")?.sid].filter(Boolean),
  );
  type Num = (typeof numbers)[number];
  const spare = (n: Num) => !n.agentId && !n.whatsapp && !sendsFrom.has(n.sid);
  const ownerGone = (n: Num) => !!n.agentId && !setup.agents.some((a) => a.id === n.agentId);

  async function search(e: FormEvent) {
    e.preventDefault();
    setSearchError(null);
    try {
      const r = await api.call(apiRoutes.opsTwilioAvailableNumbers, {
        params: { id: clientId },
        query: { country: "US", ...(areaCode ? { areaCode } : {}) },
      });
      setFound(r.items);
    } catch (err) {
      setSearchError(message(err));
    }
  }

  return (
    <Card testId="ops-twilio-numbers">
      <SectionLabel>Numbers</SectionLabel>
      <p className="mb-3 text-sm text-ink-muted" data-testid="ops-number-lines-help">
        A number can be one agent's own line: it texts and calls only for that agent, and the client
        is billed the line price ({linePrice}) a month for it. Keep one number for the account. When
        an agent is retired, its line goes back to the account. A spare number is the account's but
        nothing sends from it: texts to it still reach the account, and we pay Twilio for it until
        it's released.
      </p>
      {numbers.length === 0 ? (
        <p className="mb-4 text-ink-muted">No numbers yet. Find one below.</p>
      ) : (
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              void act(() =>
                api.call(apiRoutes.opsTwilioWhatsAppCheck, { params: { id: clientId } }),
              )
            }
            data-testid="ops-whatsapp-check"
          >
            Check WhatsApp
          </Button>
          <span className="text-sm text-ink-muted">
            Reads the client's WhatsApp senders from Twilio. We also check every hour.
          </span>
        </div>
      )}
      {numbers.length === 0 ? null : (
        <ul className="mb-4 flex flex-col gap-2">
          {numbers.map((n) => (
            <li
              key={n.sid}
              className="flex flex-wrap items-center justify-between gap-3"
              data-testid={`ops-number-${n.phoneNumber}`}
            >
              <span className="figures text-ink">{n.phoneNumber}</span>
              <span className="flex flex-wrap items-center gap-2">
                <WhatsAppStatus n={n} />
                {spare(n) ? (
                  <Badge tone="warning" testId={`ops-number-${n.phoneNumber}-spare`}>
                    Spare
                  </Badge>
                ) : null}
                {ownerGone(n) ? (
                  <Badge tone="warning" testId={`ops-number-${n.phoneNumber}-unused`}>
                    Not in use
                  </Badge>
                ) : null}
                {/* §1.160: the account's, or one agent's own line (billed per line). */}
                <Select
                  className="w-56"
                  aria-label={`Whose number ${n.phoneNumber} is`}
                  value={n.agentId ?? ""}
                  disabled={busy}
                  onChange={(e) =>
                    void act(() =>
                      api.call(apiRoutes.opsTwilioNumberAgent, {
                        params: { id: clientId, sid: n.sid },
                        body: { agentId: e.target.value || null },
                      }),
                    )
                  }
                  data-testid={`ops-number-${n.phoneNumber}-agent`}
                >
                  <option value="">The account's number</option>
                  {ownerGone(n) ? (
                    <option value={n.agentId ?? ""} disabled>
                      An agent no longer in use
                    </option>
                  ) : null}
                  {setup.agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}'s own line
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void act(() =>
                      api.call(apiRoutes.opsTwilioNumberWhatsApp, {
                        params: { id: clientId, sid: n.sid },
                        body: { enabled: !n.whatsapp },
                      }),
                    )
                  }
                >
                  {n.whatsapp ? "Not a WhatsApp sender" : "Registered for WhatsApp"}
                </Button>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void act(() =>
                      api.call(apiRoutes.opsTwilioReleaseNumber, {
                        params: { id: clientId, sid: n.sid },
                      }),
                    )
                  }
                  data-testid={`ops-number-${n.phoneNumber}-release`}
                >
                  Release
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => void search(e)}>
        <Field label="Area code" className="w-32">
          <TextInput
            value={areaCode}
            inputMode="numeric"
            maxLength={3}
            onChange={(e) => setAreaCode(e.target.value.replace(/\D/g, ""))}
            data-testid="ops-number-area"
          />
        </Field>
        <Button type="submit" data-testid="ops-number-search">
          Find US numbers
        </Button>
      </form>
      {searchError ? (
        <p role="alert" className="ds-error mt-2 text-sm">
          {searchError}
        </p>
      ) : null}
      {found ? (
        found.length === 0 ? (
          <p className="mt-3 text-ink-muted">None for sale there. Try another area code.</p>
        ) : (
          <ul className="mt-3 flex flex-col gap-2" data-testid="ops-number-results">
            {found.map((n) => (
              <li key={n.phoneNumber} className="flex items-center justify-between gap-3">
                <span className="text-sm">
                  <span className="figures text-ink">{n.phoneNumber}</span>
                  <span className="text-ink-muted">
                    {" "}
                    · {[n.locality, n.region].filter(Boolean).join(", ")}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="primary"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      const r = await api.call(apiRoutes.opsTwilioBuyNumber, {
                        params: { id: clientId },
                        body: { phoneNumber: n.phoneNumber },
                      });
                      setFound(null);
                      return r;
                    })
                  }
                  data-testid={`ops-number-buy-${n.phoneNumber}`}
                >
                  Buy
                </Button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </Card>
  );
}

function A2pPanel({
  clientId,
  setup,
  busy,
  act,
}: {
  clientId: string;
  setup: MessagingSetup;
  busy: boolean;
  act: Act;
}) {
  const api = useApiClient();
  const a2p = setup.twilio?.a2p;
  const [brand, setBrand] = useState(a2p?.brandSid ?? "");
  const [service, setService] = useState(a2p?.messagingServiceSid ?? "");
  if (!a2p) return null;
  const status = A2P[a2p.status];
  // P-8: registered by API from the client's details; the SIDs by hand only for a client
  // registered in Twilio's console (docs/plan.md §1.70).
  const registration = setup.twilio?.registration ?? null;
  const byApi = registration !== null && registration.stage !== "draft";
  const followed = byApi && registration?.stage !== "needs_changes";
  return (
    <Card testId="ops-a2p">
      <SectionLabel
        action={
          <Badge tone={status.tone} testId="ops-a2p-status">
            {status.label}
          </Badge>
        }
      >
        US texting registration (A2P 10DLC)
      </SectionLabel>
      {registration ? (
        <div className="mb-4">
          <A2pRegistrationPanel
            clientId={clientId}
            registration={registration}
            busy={busy}
            act={act}
          />
        </div>
      ) : null}
      <p className="mb-4 text-sm text-ink-muted">
        {byApi
          ? "We registered this client by Twilio's API. Check status asks Twilio now; the cron asks every hour."
          : "Registered in Twilio's console instead? Record the brand and Messaging Service here."}{" "}
        Texts to US numbers wait until both are approved.
        {a2p.checkedAt
          ? ` Last checked ${EN.fmt.dateTime(a2p.checkedAt)}: brand ${a2p.brandStatus ?? "none"}, campaign ${a2p.campaignStatus ?? "none"}.`
          : ""}
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (byApi) return;
          void act(() =>
            api.call(apiRoutes.opsTwilioA2p, {
              params: { id: clientId },
              body: { brandSid: brand.trim() || null, messagingServiceSid: service.trim() || null },
            }),
          );
        }}
      >
        <Field label="Brand (BN…)" className="w-80">
          <TextInput
            disabled={byApi}
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            data-testid="ops-a2p-brand"
          />
        </Field>
        <Field label="Messaging Service (MG…)" className="w-80">
          <TextInput
            disabled={byApi}
            value={service}
            onChange={(e) => setService(e.target.value)}
            data-testid="ops-a2p-service"
          />
        </Field>
        <Button type="submit" disabled={busy || byApi}>
          Save
        </Button>
        <Button
          disabled={busy || (!followed && !a2p.brandSid && !a2p.messagingServiceSid)}
          onClick={() =>
            void act(() => api.call(apiRoutes.opsTwilioA2pRefresh, { params: { id: clientId } }))
          }
          data-testid="ops-a2p-refresh"
        >
          Check status
        </Button>
      </form>
    </Card>
  );
}

const CALLING: Record<CallingStatus, { label: string; tone: Tone }> = {
  not_started: { label: "Not started", tone: "neutral" },
  pending: { label: "In review", tone: "warning" },
  approved: { label: "Approved", tone: "positive" },
  rejected: { label: "Refused", tone: "risk" },
};

/**
 * §1.160: calls that carry the client's name. SHAKEN/STIR signs our calls so carriers don't mark
 * them as spam; CNAM shows the client's name to the person called. Both sit on the business
 * profile the texting registration made, so they wait for its approval.
 */
function CallerIdPanel({
  clientId,
  setup,
  busy,
  act,
}: {
  clientId: string;
  setup: MessagingSetup;
  busy: boolean;
  act: Act;
}) {
  const api = useApiClient();
  const calling = setup.twilio?.calling ?? null;
  const [name, setName] = useState(calling?.displayName ?? calling?.suggestedName ?? "");
  if (!calling) return null;
  const shaken = CALLING[calling.shakenStir.status];
  const cnam = CALLING[calling.cnam.status];
  const started =
    calling.shakenStir.status !== "not_started" || calling.cnam.status !== "not_started";
  const voiceNumbers = (setup.twilio?.numbers ?? []).filter(
    (n) => n.capabilities.voice && n.phoneNumber.startsWith("+1"),
  );
  const issues = [...calling.shakenStir.issues, ...calling.cnam.issues];
  return (
    <Card testId="ops-caller-id">
      <SectionLabel>Calls that carry the client's name</SectionLabel>
      <p className="mb-4 text-sm text-ink-muted">
        Signed calls (SHAKEN/STIR) keep carriers from marking our calls as spam. The caller name
        (CNAM) is what the person we call sees, up to 15 characters. Both are free. Twilio reviews
        them in about three days, and the name can take a few more to reach every US carrier.
      </p>
      {!calling.profileReady ? (
        <p className="text-sm" data-testid="ops-caller-id-waiting">
          <Badge tone="warning">Waiting</Badge> These go on the client's business profile, which
          Twilio approves as part of the US texting registration above. Register once it's approved.
        </p>
      ) : (
        <>
          <dl className="mb-4 grid grid-cols-1 gap-2 text-sm sm:grid-cols-[180px_minmax(0,1fr)]">
            <dt className="text-ink-muted">Signed calls</dt>
            <dd>
              <Badge tone={shaken.tone} testId="ops-shaken-status">
                {shaken.label}
              </Badge>
            </dd>
            <dt className="text-ink-muted">Caller name</dt>
            <dd>
              <Badge tone={cnam.tone} testId="ops-cnam-status">
                {cnam.label}
              </Badge>
              {calling.displayName ? ` ${calling.displayName}` : null}
            </dd>
            {started ? (
              <>
                <dt className="text-ink-muted">Numbers covered</dt>
                <dd data-testid="ops-caller-id-covered">
                  {calling.numbersCovered.length} of {voiceNumbers.length}
                  {calling.numbersCovered.length < voiceNumbers.length
                    ? ". The rest are added within the hour."
                    : ""}
                </dd>
              </>
            ) : null}
          </dl>
          {issues.length > 0 || calling.error ? (
            <ul role="alert" className="ds-error mb-4 text-sm" data-testid="ops-caller-id-issues">
              {calling.error ? <li>{calling.error}</li> : null}
              {issues.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          ) : null}
          <form
            className="flex flex-wrap items-end gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              void act(() =>
                api.call(apiRoutes.opsTwilioCalling, {
                  params: { id: clientId },
                  body: { displayName: name.trim() },
                }),
              );
            }}
          >
            <Field label="Caller name" className="w-64">
              <TextInput
                value={name}
                maxLength={15}
                onChange={(e) => setName(e.target.value)}
                data-testid="ops-cnam-name"
              />
            </Field>
            <Button
              type="submit"
              variant="primary"
              disabled={busy || name.trim() === ""}
              data-testid="ops-caller-id-register"
            >
              {started ? "Send again" : "Register"}
            </Button>
            {started ? (
              <Button
                disabled={busy}
                onClick={() =>
                  void act(() =>
                    api.call(apiRoutes.opsTwilioCallingRefresh, { params: { id: clientId } }),
                  )
                }
                data-testid="ops-caller-id-refresh"
              >
                Check status
              </Button>
            ) : null}
          </form>
        </>
      )}
    </Card>
  );
}

function QuietHoursPanel({
  clientId,
  setup,
  busy,
  act,
}: {
  clientId: string;
  setup: MessagingSetup;
  busy: boolean;
  act: Act;
}) {
  const api = useApiClient();
  const [q, setQ] = useState<QuietHours>(setup.quietHours);
  return (
    <Card testId="ops-quiet-hours">
      <SectionLabel>Quiet hours</SectionLabel>
      <p className="mb-4 text-sm text-ink-muted">
        No texts, WhatsApp messages or calls go out between these times, in the client's timezone (
        {setup.timezone}). A send approved in quiet hours fails and can be sent again after.
      </p>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void act(() =>
            api.call(apiRoutes.opsMessagingSettings, {
              params: { id: clientId },
              body: { quietHours: q },
            }),
          );
        }}
      >
        <Field label="From" className="w-32">
          <TextInput
            type="time"
            value={q.start}
            onChange={(e) => setQ({ ...q, start: e.target.value })}
          />
        </Field>
        <Field label="Until" className="w-32">
          <TextInput
            type="time"
            value={q.end}
            onChange={(e) => setQ({ ...q, end: e.target.value })}
          />
        </Field>
        <Button type="submit" disabled={busy || q.start === q.end}>
          Save
        </Button>
      </form>
    </Card>
  );
}
