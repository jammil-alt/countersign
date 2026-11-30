// `/sign-in/second-step` (docs/plan.md §1.100): after WorkOS checks the password, the sign-in
// waits here until the person proves a second factor. The API's callback sends a pending sign-in
// here with `?return_to=`; the app sends one here too when `/api/session` answers 401
// `second_factor_required`.
//
// First sign-in: pick a method (operators: an authenticator app only), set it up (the app's key,
// or a number to text or WhatsApp a code to), enter the code, then save the 10 recovery codes,
// shown once. Later sign-ins: the code from the method (a text or WhatsApp code is sent on
// request), or a recovery code instead. "Remember this browser for 30 days" skips the step on
// this browser after. A client user whose phone app is set up to sign is asked on the phone first
// (§1.154): the page shows a number, the phone picks it. The routes are the API's own (packages/core `secondFactorRoutes`); this page
// only asks and shows, every check is on the server.
//
// The authenticator app is added by scanning a QR code of its `otpauth:` link, drawn here from the
// link (never sent anywhere); the key is still shown to type, and a link opens the app directly on
// a phone. DECISION (owner, 2026-11-19): the QR code, with `uqr` (small, no dependencies), drawn as
// our own SVG rectangles, dark on a white ground in both themes so every camera reads it.
import {
  PHONE_APPROVAL_POLL_MS,
  type PhoneApprovalStarted,
  RECOVERY_CODE_COUNT,
  type SecondFactorKind,
  type SecondFactorMethodView,
  type SecondFactorStatus,
} from "@countersign/core";
import { type FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { encode } from "uqr";
import { apiRoutes } from "../api/routes";
import { useApiClient } from "../api/useApi";
import type { PlainKey } from "../i18n/catalog";
import { errorText } from "../i18n/errors";
import { useI18n } from "../i18n/i18n";
import { Field, Select, TextInput } from "../ui/forms";
import { Button, ErrorNotice, Loading } from "../ui/primitives";
import { SignInFrame } from "./SignIn";
import { homeFor, safeReturnTo, useSessionState } from "./session";

export const METHOD_LABEL: Record<SecondFactorKind, PlainKey> = {
  totp: "secondStep.method.totp",
  sms: "secondStep.method.sms",
  whatsapp: "secondStep.method.whatsapp",
};
export const METHOD_HINT: Record<SecondFactorKind, PlainKey> = {
  totp: "secondStep.method.totpHint",
  sms: "secondStep.method.smsHint",
  whatsapp: "secondStep.method.whatsappHint",
};

/**
 * The countries offered for a text or WhatsApp number, with their calling codes. A short list of
 * where clients are; anything else can be typed in full with its `+`.
 */
// DECISION (§1.100): a short list, United States first; a number typed with its own `+` wins.
export const COUNTRIES: readonly { code: string; name: string; dial: string }[] = [
  { code: "US", name: "United States", dial: "1" },
  { code: "CA", name: "Canada", dial: "1" },
  { code: "MX", name: "México", dial: "52" },
  { code: "GB", name: "United Kingdom", dial: "44" },
  { code: "ES", name: "España", dial: "34" },
  { code: "FR", name: "France", dial: "33" },
  { code: "DE", name: "Deutschland", dial: "49" },
  { code: "IT", name: "Italia", dial: "39" },
  { code: "PT", name: "Portugal", dial: "351" },
  { code: "BR", name: "Brasil", dial: "55" },
];

/** A number as typed, in E.164 (`+15551234567`), or null when it can't be one. */
export function toE164(dial: string, typed: string): string | null {
  const t = typed.trim();
  const digits = t.replace(/\D/g, "");
  const full = t.startsWith("+") ? digits : `${dial}${digits.replace(/^0+/, "")}`;
  return /^[1-9]\d{6,14}$/.test(full) ? `+${full}` : null;
}

/** A code as typed: spaces and dashes dropped. */
export function cleanCode(typed: string): string {
  return typed.replace(/[\s-]/g, "");
}

/** The authenticator key from an `otpauth://` link, in groups of four for typing. */
export function otpSecret(uri: string): string | null {
  try {
    const secret = new URL(uri).searchParams.get("secret");
    return secret ? (secret.match(/.{1,4}/g) ?? [secret]).join(" ") : null;
  } catch {
    return null;
  }
}

type View =
  | { kind: "choose" }
  | { kind: "totp-setup"; otpauthUri: string | null }
  | { kind: "phone-setup"; method: "sms" | "whatsapp" }
  | { kind: "code"; method: SecondFactorKind; phoneHint: string | null; sent: boolean }
  | { kind: "recovery" }
  | { kind: "phone" }
  | { kind: "email-link" }
  | { kind: "saved"; codes: string[] };

/** A full page load (an object, so a test can watch it: jsdom can't navigate). */
export const fullPageLoad = { to: (url: string) => window.location.replace(url) };

export function SecondStepScreen() {
  const { t } = useI18n();
  const api = useApiClient();
  const { refresh, signOut } = useSessionState();
  const navigate = useNavigate();
  const location = useLocation();
  const returnTo = new URLSearchParams(location.search).get("return_to");
  const [status, setStatus] = useState<SecondFactorStatus | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [view, setView] = useState<View | null>(null);

  async function finish() {
    // §1.116: a sign-in for the phone app goes on to the API's handoff, a full page load (not one
    // of the app's pages), which hands the session to the phone.
    if (returnTo === apiRoutes.mobileHandoff.path) {
      fullPageLoad.to(returnTo);
      return;
    }
    const next = await refresh();
    const home = next.status === "signed_in" ? homeFor(next.session) : "/";
    navigate(safeReturnTo(returnTo, home), { replace: true });
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: asked once, when the page opens.
  useEffect(() => {
    let live = true;
    api
      .call(apiRoutes.secondFactorStatus)
      .then((s) => {
        if (!live) return;
        setStatus(s);
        // Not waiting on a step (already done, exempt, or the step is off): on to the app.
        if (s.state !== "pending") {
          void finish();
          return;
        }
        setView(firstView(s));
      })
      .catch((e) => {
        if (live) setLoadError(e);
      });
    return () => {
      live = false;
    };
  }, []);

  if (loadError) {
    return (
      <SignInFrame>
        <ErrorNotice error={loadError} />
        <SignOutLink onSignOut={signOut} />
      </SignInFrame>
    );
  }
  if (!status || !view) {
    return (
      <SignInFrame>
        <Loading />
      </SignInFrame>
    );
  }

  return (
    <SignInFrame>
      <div data-testid="second-step" data-view={view.kind}>
        <p className="eyebrow text-ink-muted">{t("secondStep.eyebrow")}</p>
        {view.kind === "choose" ? (
          <ChooseMethod status={status} onChosen={(_method, setup) => setView(setup)} />
        ) : view.kind === "totp-setup" ? (
          <TotpSetup
            otpauthUri={view.otpauthUri}
            onPassed={(codes) => (codes ? setView({ kind: "saved", codes }) : void finish())}
          />
        ) : view.kind === "phone-setup" ? (
          <PhoneSetup
            method={view.method}
            onSent={(phoneHint) =>
              setView({ kind: "code", method: view.method, phoneHint, sent: true })
            }
            onBack={() => setView({ kind: "choose" })}
          />
        ) : view.kind === "code" ? (
          <EnterCode
            key={view.method}
            method={view.method}
            phoneHint={view.phoneHint}
            sent={view.sent}
            setup={status.setupNeeded}
            others={verified(status).filter((m) => m.kind !== view.method)}
            onOther={(m) =>
              setView({ kind: "code", method: m.kind, phoneHint: m.phoneHint, sent: false })
            }
            onRecovery={
              status.setupNeeded || status.recoveryCodesLeft === 0
                ? null
                : () => setView({ kind: "recovery" })
            }
            onPassed={(codes) => (codes ? setView({ kind: "saved", codes }) : void finish())}
            onPhone={
              status.phones > 0 && !status.setupNeeded ? () => setView({ kind: "phone" }) : null
            }
          />
        ) : view.kind === "email-link" ? (
          <EmailLink
            onSetUp={(next) => {
              setStatus(next);
              setView(firstView(next));
            }}
          />
        ) : view.kind === "phone" ? (
          <PhoneApproval
            onPassed={() => void finish()}
            onCode={() => setView(codeView(status))}
            onRecovery={status.recoveryCodesLeft === 0 ? null : () => setView({ kind: "recovery" })}
          />
        ) : view.kind === "recovery" ? (
          <UseRecovery onBack={() => setView(firstView(status))} onPassed={() => void finish()} />
        ) : (
          <SaveRecoveryCodes codes={view.codes} onDone={() => void finish()} />
        )}
        {view.kind !== "saved" ? <SignOutLink onSignOut={signOut} /> : null}
      </div>
    </SignInFrame>
  );
}

function verified(status: SecondFactorStatus): SecondFactorMethodView[] {
  return status.methods.filter((m) => m.verified && status.allowed.includes(m.kind));
}

/**
 * Where the page starts: choose a method to set up, the phone app when one can approve (§1.154),
 * or a code from a method already set up.
 */
function firstView(status: SecondFactorStatus): View {
  if (!status.setupNeeded && status.phones > 0) return { kind: "phone" };
  return codeView(status);
}

/** A code from the person's first method (the authenticator app first), or setting one up. */
function codeView(status: SecondFactorStatus): View {
  // Owner, 2026-11-19: a first method is set up from the emailed link where email can go.
  if (status.setupNeeded && status.setupByEmail) return { kind: "email-link" };
  const methods = verified(status);
  const first = methods.find((m) => m.kind === "totp") ?? methods[0];
  if (status.setupNeeded || !first) return { kind: "choose" };
  return { kind: "code", method: first.kind, phoneHint: first.phoneHint, sent: false };
}

/**
 * Owner, 2026-11-19: the first method is set up from a link sent to the person's sign-in address,
 * so whoever has the password must also have the inbox. This page sends it, then asks again once
 * the person says they set something up.
 */
function EmailLink({ onSetUp }: { onSetUp: (status: SecondFactorStatus) => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const api = useApiClient();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setProblem(null);
    try {
      const res = await api.call(apiRoutes.secondFactorSetupLink, { body: {} });
      setSentTo(res.emailHint);
    } catch (err) {
      setProblem(errorText(err, i18n));
    } finally {
      setBusy(false);
    }
  }

  async function check() {
    setBusy(true);
    setProblem(null);
    try {
      const next = await api.call(apiRoutes.secondFactorStatus);
      if (next.setupNeeded) setProblem(t("secondStep.emailLink.notYet"));
      else onSetUp(next);
    } catch (err) {
      setProblem(errorText(err, i18n));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4" data-testid="second-step-email-link">
      <h1 className="type-heading text-ink">{t("secondStep.emailLink.title")}</h1>
      {sentTo ? (
        <p className="text-ink" role="status" data-testid="second-step-email-sent">
          {t("secondStep.emailLink.sent", { email: sentTo })}
        </p>
      ) : (
        <p className="text-ink">{t("secondStep.emailLink.intro")}</p>
      )}
      {problem ? <p className="ds-error text-sm">{problem}</p> : null}
      {sentTo ? (
        <>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => void check()}
            data-testid="second-step-email-check"
          >
            {t("secondStep.emailLink.check")}
          </Button>
          <button
            type="button"
            className="ui-link text-left text-sm text-link hover:underline"
            disabled={busy}
            onClick={() => void send()}
            data-testid="second-step-email-again"
          >
            {t("secondStep.emailLink.again")}
          </button>
        </>
      ) : (
        <Button
          variant="primary"
          disabled={busy}
          onClick={() => void send()}
          data-testid="second-step-email-send"
        >
          {t("secondStep.emailLink.send")}
        </Button>
      )}
    </div>
  );
}

function ChooseMethod({
  status,
  onChosen,
}: {
  status: SecondFactorStatus;
  onChosen: (method: SecondFactorKind, view: View) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const api = useApiClient();
  const [method, setMethod] = useState<SecondFactorKind>(status.allowed[0] ?? "totp");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const operatorOnly = status.allowed.length === 1 && status.allowed[0] === "totp";

  async function next(e: FormEvent) {
    e.preventDefault();
    if (method !== "totp") {
      onChosen(method, { kind: "phone-setup", method });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await api.call(apiRoutes.secondFactorSetup, { body: { kind: "totp" } });
      onChosen("totp", { kind: "totp-setup", otpauthUri: res.otpauthUri });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void next(e)}>
      <h1 className="type-heading text-ink">{t("secondStep.setupTitle")}</h1>
      <p className="text-ink">{t("secondStep.setupIntro")}</p>
      {operatorOnly ? (
        <p className="text-sm text-ink-muted">{t("secondStep.operatorOnly")}</p>
      ) : null}
      <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
        <legend className="sr-only">{t("secondStep.setupTitle")}</legend>
        {status.allowed.map((kind) => (
          <label
            key={kind}
            className="flex cursor-pointer items-start gap-3 rounded-md border border-line p-3"
            data-testid={`second-step-method-${kind}`}
          >
            <input
              type="radio"
              name="method"
              className="mt-1 size-4 shrink-0 accent-slate"
              checked={method === kind}
              onChange={() => setMethod(kind)}
            />
            <span>
              <span className="block font-medium text-ink">{t(METHOD_LABEL[kind])}</span>
              <span className="block text-sm text-ink-muted">{t(METHOD_HINT[kind])}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {error ? <p className="ds-error text-sm">{errorText(error, i18n)}</p> : null}
      <Button type="submit" variant="primary" disabled={busy} data-testid="second-step-continue">
        {t("secondStep.continue")}
      </Button>
    </form>
  );
}

/**
 * A QR code of `text`, as SVG: one path of dark squares on a white ground with the standard quiet
 * zone, the same in light and dark themes (a camera reads dark on light).
 */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(text, { ecc: "M", border: 4 });
    let d = "";
    qr.data.forEach((row, y) => {
      row.forEach((dark, x) => {
        if (dark) d += `M${x} ${y}h1v1h-1z`;
      });
    });
    return { size: qr.size, path: d };
  }, [text]);
  return (
    <div
      className="self-center rounded-md border border-line p-2"
      style={{ backgroundColor: "#fff" }}
    >
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${size} ${size}`}
        width={200}
        height={200}
        shapeRendering="crispEdges"
        data-testid="second-step-qr"
      >
        <path d={path} fill="#000" />
      </svg>
    </div>
  );
}

function TotpSetup({
  otpauthUri,
  onPassed,
}: {
  otpauthUri: string | null;
  onPassed: (codes: string[] | null) => void;
}) {
  const { t } = useI18n();
  const secret = useMemo(() => (otpauthUri ? otpSecret(otpauthUri) : null), [otpauthUri]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="type-heading text-ink">{t("secondStep.totp.title")}</h1>
      <p className="text-ink">{t("secondStep.totp.step1")}</p>
      {otpauthUri ? <QrCode text={otpauthUri} label={t("secondStep.totp.qr")} /> : null}
      {secret ? (
        <div className="rounded-md border border-line p-3">
          <p className="text-sm text-ink-muted">{t("secondStep.totp.key")}</p>
          <p
            className="mt-1 font-mono text-base break-all text-ink select-all"
            data-testid="second-step-secret"
          >
            {secret}
          </p>
        </div>
      ) : null}
      {otpauthUri ? (
        <a
          href={otpauthUri}
          className="ui-link text-sm text-link hover:underline"
          data-testid="second-step-open-app"
        >
          {t("secondStep.totp.openApp")}
        </a>
      ) : null}
      <p className="text-ink">{t("secondStep.totp.step2")}</p>
      <CodeForm method="totp" setup onPassed={onPassed} />
    </div>
  );
}

function PhoneSetup({
  method,
  onSent,
  onBack,
}: {
  method: "sms" | "whatsapp";
  onSent: (phoneHint: string | null) => void;
  onBack: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const api = useApiClient();
  const [country, setCountry] = useState("US");
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const dial = COUNTRIES.find((c) => c.code === country)?.dial ?? "1";

  async function send(e: FormEvent) {
    e.preventDefault();
    const phone = toE164(dial, number);
    if (!phone) {
      setProblem(t("secondStep.phone.invalid"));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const res = await api.call(apiRoutes.secondFactorSetup, { body: { kind: method, phone } });
      onSent(res.phoneHint);
    } catch (err) {
      setProblem(errorText(err, i18n));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void send(e)}>
      <h1 className="type-heading text-ink">{t(METHOD_LABEL[method])}</h1>
      <Field label={t("secondStep.phone.country")}>
        <Select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          data-testid="second-step-country"
        >
          {COUNTRIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.name} (+{c.dial})
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label={t("secondStep.phone.number")}
        hint={t("secondStep.phone.hint")}
        error={problem ?? undefined}
        testId="second-step-phone"
      >
        <TextInput
          type="tel"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          autoComplete="tel-national"
          inputMode="tel"
          required
          invalid={!!problem}
          data-testid="second-step-phone"
        />
      </Field>
      <Button type="submit" variant="primary" disabled={busy} data-testid="second-step-send">
        {t("secondStep.phone.send")}
      </Button>
      <button type="button" className="ui-link text-sm text-link hover:underline" onClick={onBack}>
        {t("secondStep.otherMethod")}
      </button>
    </form>
  );
}

function EnterCode({
  method,
  phoneHint,
  sent,
  setup,
  others,
  onOther,
  onRecovery,
  onPassed,
  onPhone,
}: {
  method: SecondFactorKind;
  phoneHint: string | null;
  sent: boolean;
  setup: boolean;
  others: SecondFactorMethodView[];
  onOther: (m: SecondFactorMethodView) => void;
  onRecovery: (() => void) | null;
  onPassed: (codes: string[] | null) => void;
  /** §1.154: back to approving on the phone app, when a phone can. */
  onPhone: (() => void) | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const api = useApiClient();
  const [hasSent, setHasSent] = useState(sent);
  const [notice, setNotice] = useState<string | null>(null);
  const [sendError, setSendError] = useState<unknown>(null);
  const [sending, setSending] = useState(false);
  const phone = method !== "totp";

  async function send() {
    if (method === "totp") return;
    setSending(true);
    setSendError(null);
    try {
      const res = await api.call(apiRoutes.secondFactorSend, { body: { kind: method } });
      setNotice(hasSent ? t("secondStep.sent", { phone: res.phoneHint }) : null);
      setHasSent(true);
    } catch (err) {
      setSendError(err);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="type-heading text-ink">{t("secondStep.title")}</h1>
      {phone && !hasSent ? (
        <>
          <p className="text-ink">
            {t(METHOD_LABEL[method])}
            {phoneHint ? ` · ${phoneHint}` : ""}
          </p>
          {sendError ? <p className="ds-error text-sm">{errorText(sendError, i18n)}</p> : null}
          <Button
            variant="primary"
            disabled={sending}
            onClick={() => void send()}
            data-testid="second-step-send"
          >
            {t("secondStep.phone.send")}
          </Button>
        </>
      ) : (
        <>
          <p className="text-ink">{t("secondStep.intro")}</p>
          {notice ? (
            <p className="text-sm text-ink-muted" role="status">
              {notice}
            </p>
          ) : null}
          <CodeForm
            method={method}
            setup={setup}
            hint={
              phone
                ? t("secondStep.code.hintSent", { phone: phoneHint ?? "" })
                : t("secondStep.code.hintApp")
            }
            onPassed={onPassed}
          />
          {phone ? (
            <button
              type="button"
              className="ui-link text-left text-sm text-link hover:underline"
              disabled={sending}
              onClick={() => void send()}
              data-testid="second-step-resend"
            >
              {t("secondStep.resend")}
            </button>
          ) : null}
          {sendError ? <p className="ds-error text-sm">{errorText(sendError, i18n)}</p> : null}
        </>
      )}
      {others.length > 0 ? (
        <div className="flex flex-col gap-1">
          {others.map((m) => (
            <button
              key={m.kind}
              type="button"
              className="ui-link text-left text-sm text-link hover:underline"
              onClick={() => onOther(m)}
              data-testid={`second-step-other-${m.kind}`}
            >
              {t("secondStep.otherMethod")}: {t(METHOD_LABEL[m.kind])}
            </button>
          ))}
        </div>
      ) : null}
      {onPhone ? (
        <button
          type="button"
          className="ui-link text-left text-sm text-link hover:underline"
          onClick={onPhone}
          data-testid="second-step-use-phone"
        >
          {t("secondStep.phoneApprove.instead")}
        </button>
      ) : null}
      {onRecovery ? (
        <button
          type="button"
          className="ui-link text-left text-sm text-link hover:underline"
          onClick={onRecovery}
          data-testid="second-step-use-recovery"
        >
          {t("secondStep.useRecovery")}
        </button>
      ) : null}
      {!setup ? <p className="text-sm text-ink-muted">{t("secondStep.lost")}</p> : null}
    </div>
  );
}

/** The code and "remember this browser"; finishes the sign-in (and a setup) on the server. */
/**
 * §1.154: the sign-in waits on the person's phone. The page asks once, shows the number to tap,
 * and asks the API every 2 seconds whether the phone has answered; approved, the API has passed
 * the step. The key that ties the request to this page stays in memory, never in storage.
 */
function PhoneApproval({
  onPassed,
  onCode,
  onRecovery,
}: {
  onPassed: () => void;
  onCode: () => void;
  onRecovery: (() => void) | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const api = useApiClient();
  const [asked, setAsked] = useState<PhoneApprovalStarted | null>(null);
  const [state, setState] = useState<"asking" | "pending" | "denied" | "expired">("asking");
  const [error, setError] = useState<unknown>(null);
  const [remember, setRemember] = useState(false);
  const rememberRef = useRef(remember);
  rememberRef.current = remember;
  const [round, setRound] = useState(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: asks again only when `round` changes.
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setState("asking");
    setError(null);
    setAsked(null);
    async function check(started: PhoneApprovalStarted) {
      try {
        const res = await api.call(apiRoutes.secondFactorPhoneCheck, {
          body: { id: started.id, key: started.key, remember: rememberRef.current },
        });
        if (!live) return;
        if (res.status === "approved") {
          onPassed();
          return;
        }
        setState(res.status);
        if (res.status === "pending")
          timer = setTimeout(() => void check(started), PHONE_APPROVAL_POLL_MS);
      } catch (err) {
        if (live) setError(err);
      }
    }
    api
      .call(apiRoutes.secondFactorPhone, { body: {} })
      .then((started) => {
        if (!live) return;
        setAsked(started);
        setState("pending");
        timer = setTimeout(() => void check(started), PHONE_APPROVAL_POLL_MS);
      })
      .catch((err) => {
        if (live) setError(err);
      });
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [round]);

  return (
    <div className="flex flex-col gap-4" data-testid="second-step-phone" data-state={state}>
      <h1 className="type-heading text-ink">{t("secondStep.phoneApprove.title")}</h1>
      {error ? (
        <p className="ds-error text-sm">{errorText(error, i18n)}</p>
      ) : state === "denied" ? (
        <p className="ds-error text-sm" role="status">
          {t("secondStep.phoneApprove.denied")}
        </p>
      ) : state === "expired" ? (
        <p className="text-ink" role="status">
          {t("secondStep.phoneApprove.expired")}
        </p>
      ) : asked ? (
        <>
          <p className="text-ink">{t("secondStep.phoneApprove.intro")}</p>
          <p className="type-display text-center text-ink tabular-nums">
            <span className="sr-only">{t("secondStep.phoneApprove.number")}: </span>
            <span data-testid="second-step-phone-number">{asked.number}</span>
          </p>
          <p className="text-sm text-ink-muted" role="status">
            {t("secondStep.phoneApprove.waiting")}
          </p>
          <label className="flex items-center gap-3 text-sm text-ink">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-slate"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              data-testid="second-step-remember"
            />
            {t("secondStep.remember")}
          </label>
        </>
      ) : (
        <Loading />
      )}
      {state === "denied" || state === "expired" || error ? (
        <Button
          variant="primary"
          onClick={() => setRound((r) => r + 1)}
          data-testid="second-step-phone-again"
        >
          {t("secondStep.phoneApprove.again")}
        </Button>
      ) : null}
      <button
        type="button"
        className="ui-link text-left text-sm text-link hover:underline"
        onClick={onCode}
        data-testid="second-step-use-code"
      >
        {t("secondStep.phoneApprove.useCode")}
      </button>
      {onRecovery ? (
        <button
          type="button"
          className="ui-link text-left text-sm text-link hover:underline"
          onClick={onRecovery}
          data-testid="second-step-use-recovery"
        >
          {t("secondStep.useRecovery")}
        </button>
      ) : null}
      <p className="text-sm text-ink-muted">{t("secondStep.lost")}</p>
    </div>
  );
}

function CodeForm({
  method,
  setup,
  hint,
  onPassed,
}: {
  method: SecondFactorKind;
  setup: boolean;
  hint?: string;
  onPassed: (codes: string[] | null) => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const api = useApiClient();
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function verify(e: FormEvent) {
    e.preventDefault();
    const clean = cleanCode(code);
    if (!/^\d{6,8}$/.test(clean)) {
      setProblem(t("secondStep.code.invalid"));
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const res = await api.call(apiRoutes.secondFactorVerify, {
        body: { kind: method, code: clean, remember },
      });
      onPassed(setup ? (res.recoveryCodes ?? null) : null);
    } catch (err) {
      setProblem(errorText(err, i18n));
      setBusy(false);
    }
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void verify(e)}>
      <Field
        label={t("secondStep.code.label")}
        hint={hint}
        error={problem ?? undefined}
        testId="second-step-code"
      >
        <TextInput
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="one-time-code"
          inputMode="numeric"
          autoFocus
          required
          invalid={!!problem}
          data-testid="second-step-code"
        />
      </Field>
      <label className="flex items-center gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="size-4 shrink-0 accent-slate"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          data-testid="second-step-remember"
        />
        {t("secondStep.remember")}
      </label>
      <Button type="submit" variant="primary" disabled={busy} data-testid="second-step-verify">
        {t("secondStep.verify")}
      </Button>
    </form>
  );
}

function UseRecovery({ onBack, onPassed }: { onBack: () => void; onPassed: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const api = useApiClient();
  const [code, setCode] = useState("");
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);

  async function use(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const res = await api.call(apiRoutes.secondFactorRecovery, {
        body: { code: code.trim(), remember },
      });
      setLeft(res.recoveryCodesLeft);
    } catch (err) {
      setProblem(errorText(err, i18n));
      setBusy(false);
    }
  }

  if (left !== null) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-ink" role="status" data-testid="second-step-recovery-left">
          {t("secondStep.recoveryLow", { count: left })}
        </p>
        <p className="text-sm text-ink-muted">{t("secondStep.lost")}</p>
        <Button variant="primary" onClick={onPassed} data-testid="second-step-recovery-continue">
          {t("secondStep.continue")}
        </Button>
      </div>
    );
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={(e) => void use(e)}>
      <h1 className="type-heading text-ink">{t("secondStep.recovery.title")}</h1>
      <Field
        label={t("secondStep.recovery.label")}
        hint={t("secondStep.recovery.hint")}
        error={problem ?? undefined}
        testId="second-step-recovery"
      >
        <TextInput
          value={code}
          onChange={(e) => setCode(e.target.value)}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
          invalid={!!problem}
          data-testid="second-step-recovery"
        />
      </Field>
      <label className="flex items-center gap-3 text-sm text-ink">
        <input
          type="checkbox"
          className="size-4 shrink-0 accent-slate"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
        />
        {t("secondStep.remember")}
      </label>
      <Button
        type="submit"
        variant="primary"
        disabled={busy}
        data-testid="second-step-recovery-use"
      >
        {t("secondStep.recovery.use")}
      </Button>
      <button
        type="button"
        className="ui-link text-left text-sm text-link hover:underline"
        onClick={onBack}
      >
        {t("secondStep.recovery.back")}
      </button>
    </form>
  );
}

/** The recovery codes, once: copy, download, then on. They are never shown again. */
export function SaveRecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const { t } = useI18n();
  const text = codes.join("\n");

  function download() {
    const blob = new Blob([`Mezonas recovery codes\n\n${text}\n`], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mezonas-recovery-codes.txt";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-4" data-testid="second-step-saved">
      <h1 className="type-heading text-ink">{t("secondStep.recovery.savedTitle")}</h1>
      <p className="text-ink">{t("secondStep.recovery.savedIntro")}</p>
      <ol
        className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-md border border-line p-4 font-mono text-ink select-all"
        aria-label={t("secondStep.recovery.label")}
        data-testid="second-step-codes"
        data-count={codes.length || RECOVERY_CODE_COUNT}
      >
        {codes.map((c) => (
          <li key={c}>{c}</li>
        ))}
      </ol>
      <Button onClick={download} data-testid="second-step-download">
        {t("secondStep.recovery.download")}
      </Button>
      <Button variant="primary" onClick={onDone} data-testid="second-step-saved-continue">
        {t("secondStep.recovery.confirm")}
      </Button>
    </div>
  );
}

function SignOutLink({ onSignOut }: { onSignOut: () => Promise<void> }) {
  const { t } = useI18n();
  return (
    <p className="mt-6 text-center text-sm">
      <button
        type="button"
        className="ui-link text-ink-muted hover:text-ink hover:underline"
        onClick={() => void onSignOut()}
        data-testid="second-step-sign-out"
      >
        {t("secondStep.signOut")}
      </button>
    </p>
  );
}
