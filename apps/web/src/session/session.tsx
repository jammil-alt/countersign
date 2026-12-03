import {
  browserLocale,
  DEFAULT_LOCALE,
  type Locale,
  type SessionResponse,
} from "@countersign/core";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { isApiError } from "../api/client";
import { apiRoutes } from "../api/routes";
import { useApiClient, useApiStore } from "../api/useApi";
import { loadCatalog, rememberLanguage } from "../i18n/catalog";
import { browserLanguages } from "../i18n/i18n";
import { identifyForErrors } from "../observability";
import { idleTooLong, watchInput } from "./activity";
import { forgetLocalDrafts } from "./drafts";
import { prefetchFrame, takeEarlySession } from "./early";

/** The API's answer to a session that still owes its second step (packages/auth, §1.100). */
export const SECOND_FACTOR_REQUIRED = "second_factor_required";

/** §1.100: the second step's page; the API's sign-in callback sends a pending sign-in here too. */
export const SECOND_STEP_PATH = "/sign-in/second-step";

/**
 * Where to go once signed in: the page asked for, if it is one of ours (a path, never another
 * site or a protocol-relative `//host`), else the person's home.
 */
export function safeReturnTo(raw: string | null, fallback: string): string {
  if (!raw?.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return fallback;
  if (raw.startsWith(SECOND_STEP_PATH) || raw.startsWith("/sign-in")) return fallback;
  return raw;
}

// DECISION: the app checks for idleness every 30 seconds; the API refuses an idle session anyway,
// this only signs the browser out cleanly instead of failing its next call.
const IDLE_CHECK_MS = 30_000;

// Who is signed in, shared between tabs (docs/audit-plan.md 1.2). Every answer to `/api/session`
// and every sign-out writes a fingerprint of this tab's scope (a hash of user and client, never an
// answer); a tab that sees another fingerprint than its own empties its store and asks who is
// signed in, so one person's stored answers never show under another's session. A fresh page load
// counts too, so a WorkOS sign-in (which arrives as one) reaches the tabs already open.
export const SESSION_SCOPE_KEY = "cs.sessionScope";

/** FNV-1a of the scope, in hex: who it is can't be read back from it. "" when signed out. */
export function scopeFingerprint(scope: string | null): string {
  if (!scope) return "";
  let h = 0x811c9dc5;
  for (let i = 0; i < scope.length; i++) {
    h ^= scope.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

function shareScope(scope: string | null): void {
  try {
    // Writing the value already there tells no one (no storage event), so this costs nothing.
    globalThis.localStorage?.setItem(SESSION_SCOPE_KEY, scopeFingerprint(scope));
  } catch {
    // Storage blocked: other tabs find out on their next call, which the API refuses or answers.
  }
}

/**
 * The language a state reads in: the session's; signed out (or failed), the browser's; English
 * while the session is not known yet, so nothing is downloaded for a language that may not be the
 * session's (the still frame has one word, for screen readers).
 */
export function stateLocale(state: SessionState): Locale {
  if (state.status === "signed_in") return state.session.language.effective;
  if (state.status === "loading") return DEFAULT_LOCALE;
  return browserLocale(browserLanguages()) ?? DEFAULT_LOCALE;
}

export type SessionState =
  | { status: "loading" }
  | { status: "signed_out" }
  /** §1.100: the password was right; the sign-in waits on its second step (`/sign-in/second-step`). */
  | { status: "second_step" }
  | { status: "error"; error: unknown }
  | { status: "signed_in"; session: SessionResponse };

interface SessionContextValue {
  state: SessionState;
  /** Reloads `/api/session` (after sign-in or a switch). */
  refresh: () => Promise<SessionState>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/**
 * Owner, 2026-11-20: whether this browser was signed in, for the first picture of the next visit
 * (public/frame.js): the app's frame for a browser known to be signed in, the logo alone
 * otherwise. Only a marker ("1"), never who; an error to reach the API changes nothing.
 */
export const SIGNED_IN_MARK = "mz.signedIn";
function rememberSignedIn(status: SessionState["status"]) {
  try {
    if (status === "signed_in") {
      window.localStorage.setItem(SIGNED_IN_MARK, "1");
      document.documentElement.removeAttribute("data-frame");
    } else if (status === "signed_out" || status === "second_step") {
      window.localStorage.removeItem(SIGNED_IN_MARK);
      document.documentElement.setAttribute("data-frame", "sign-in");
    }
  } catch {
    // Storage blocked: the logo alone, as for anyone not known to be signed in.
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useApiClient();
  const store = useApiStore();
  const [state, setState] = useState<SessionState>({ status: "loading" });

  const refresh = useCallback(async (): Promise<SessionState> => {
    let next: SessionState;
    // The first load asked before React mounted (main.tsx); every later refresh asks here.
    const early = takeEarlySession();
    try {
      next = { status: "signed_in", session: await (early ?? client.call(apiRoutes.session)) };
    } catch (error) {
      next =
        isApiError(error) && error.code === SECOND_FACTOR_REQUIRED
          ? { status: "second_step" }
          : isApiError(error) && error.unauthenticated
            ? { status: "signed_out" }
            : {
                status: "error",
                error,
              };
    }
    // On the first load, the frame's calls start once the session has answered (never beside it:
    // early.ts), while the language loads and React renders (docs/audit-plan.md 4.3). The store's
    // scope is not set yet; its first setting keeps what is already there.
    if (early && next.status === "signed_in") prefetchFrame(store, next.session);
    // Nothing shows until its language is here, so no screen reads in a language still loading
    // (docs/audit-plan.md 4.1). No language is in the bundle, English included (§1.208); a language
    // that fails to load reads in English this time and is asked for again on the next refresh.
    const locale = stateLocale(next);
    await loadCatalog(locale);
    if (next.status === "signed_in") rememberLanguage(locale);
    // Stored answers belong to one user and one active client: anything else empties the store
    // before a screen can read it (docs/audit-plan.md 1.2). Signed out, the store stays closed
    // until the signed-in screens have gone (the effect below opens it).
    if (next.status === "signed_in") {
      store.open();
      store.setScope(`${next.session.user.id}\u0001${next.session.activeTenantId ?? ""}`);
    } else {
      // A session that ended closes the store (the effect below opens it once its screens have
      // gone); a tab that was already signed out has nothing to drop and stays open.
      if (store.signedIn) store.close();
      else store.open();
      store.setScope("");
    }
    // The builder's drafts in this browser: only the signed-in person's are kept, none once the
    // session has ended however it ended (an error to reach the API changes nothing).
    if (next.status === "signed_in") forgetLocalDrafts(next.session.user.id);
    else if (next.status === "signed_out") forgetLocalDrafts();
    shareScope(store.currentScope);
    rememberSignedIn(next.status);
    setState(next);
    if (next.status === "signed_in") {
      identifyForErrors({
        id: next.session.user.id,
        operator: next.session.operator,
        tenantId: next.session.activeTenantId ?? null,
      });
    } else if (next.status === "signed_out") {
      identifyForErrors(null);
    }
    return next;
  }, [client, store]);

  const signOut = useCallback(async () => {
    // Signing out (by hand or after the idle limit) forgets every stored answer at once, and asks
    // nothing more until the signed-in screens have gone: they would ask with the old cookie.
    store.close();
    store.setScope("");
    shareScope("");
    // The builder's unsaved drafts in this browser go too, whoever's they were (./drafts.ts).
    forgetLocalDrafts();
    let redirectTo: string | null = null;
    try {
      redirectTo = (await client.call(apiRoutes.signOut)).redirectTo;
    } catch (error) {
      // A failed sign-out still drops the local session view; the next call re-checks it.
      rememberSignedIn("signed_out");
      setState({ status: "signed_out" });
      throw error;
    }
    rememberSignedIn("signed_out");
    identifyForErrors(null);
    if (redirectTo) {
      // WorkOS names its own sign-out page; the dev adapter never does.
      // DECISION (overnight S1.6): go there before anything says "signed out". Signed out sends
      // the app to /sign-in, which starts a WorkOS sign-in that cancelled this navigation, left
      // WorkOS's session alive and signed the person straight back in (two clicks to sign out).
      // Until the page goes, it shows the still frame ("loading"), which sends nowhere.
      setState({ status: "loading" });
      window.location.assign(redirectTo);
      return;
    }
    setState({ status: "signed_out" });
  }, [client, store]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Signed out (or the session failed): the signed-in screens are gone now, so the store may
  // answer the sign-in page again.
  const status = state.status;
  useEffect(() => {
    if (status === "signed_out" || status === "second_step" || status === "error") store.open();
  }, [status, store]);

  // Another tab found someone else (or no one) signed in: forget everything and ask who is
  // signed in here now. The same fingerprint as this tab's changes nothing.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onStorage = (e: StorageEvent) => {
      if (e.key !== SESSION_SCOPE_KEY) return;
      if ((e.newValue ?? "") === scopeFingerprint(store.currentScope)) return;
      if (store.signedIn) store.close();
      void refresh();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [refresh, store]);

  // Signed in: count the person's input, and sign out after 30 minutes without any (§1.35).
  const signedIn = state.status === "signed_in";
  useEffect(() => {
    if (!signedIn || typeof window === "undefined") return;
    const stop = watchInput(window);
    const timer = setInterval(() => {
      if (idleTooLong()) void signOut();
    }, IDLE_CHECK_MS);
    return () => {
      stop();
      clearInterval(timer);
    };
  }, [signedIn, signOut]);

  const value = useMemo(() => ({ state, refresh, signOut }), [state, refresh, signOut]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSessionState(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSessionState outside <SessionProvider>");
  return ctx;
}

/** The signed-in session, or null: signed out, or outside the provider (a part on its own). */
export function useOptionalSession(): SessionResponse | null {
  const ctx = useContext(SessionContext);
  return ctx?.state.status === "signed_in" ? ctx.state.session : null;
}

/** The signed-in session; only for screens rendered behind the sign-in gate. */
export function useSession(): SessionResponse {
  const { state } = useSessionState();
  if (state.status !== "signed_in") throw new Error("useSession before sign-in");
  return state.session;
}

/**
 * docs/environments-plan.md §2: true where the API holds the line (AGENT_FLOW_LOCK=on, production):
 * the workflow chart is read-only, with each step's settings still editable, and the Builder,
 * builds, Loop designer and shared skill editor are off. False outside a session (a part on its own).
 */
export function useFlowLock(): boolean {
  return useOptionalSession()?.flowLock === true;
}

/** Where a user lands after sign-in (plan §1.2): operators in /ops, clients in /. */
export function homeFor(session: SessionResponse): string {
  return session.operator ? "/ops" : "/";
}

export function displayName(user: SessionResponse["user"]): string {
  return user.name?.trim() || user.email;
}

/** The header avatar's one letter, as in the design. */
export function userInitial(user: SessionResponse["user"]): string {
  return (displayName(user)[0] ?? "?").toUpperCase();
}

/**
 * docs/plan.md §1.122: the agents a client user is limited to in the active client (the portal
 * shows only them, their runs and their items, and none of the business's settings); null for
 * every agent, and always null for client admins and operators.
 */
export function useAssignedAgents(): readonly string[] | null {
  return useOptionalSession()?.assignedAgents ?? null;
}
