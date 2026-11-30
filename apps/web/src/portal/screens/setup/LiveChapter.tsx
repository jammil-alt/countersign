// Go live (docs/setup-plan.md §7; docs/plan.md §1.206, SU6): each agent is its own sign-off
// (owner, 2026-11-30). With several, a card per agent with its state; the one picked opens under a
// heading that names it, and the others are listed after it. With one, it opens. A sign-off reads
// the agent's scope in your words (what it does, reads and may change, who signs and answers, your
// choices, what is still open), the client admin signs it, and the steps left before it goes live
// follow, from what Getting started already says of it. Signing never starts the trial: the lead
// does, and every change waits for a signature until you say otherwise (invariant 8). Read from
// `/api/getting-started` and the scope route: the client's own words only.
import {
  type GettingStartedView,
  gettingStartedRoutes,
  type ScopeView,
  type SetupAgentLine,
} from "@countersign/core";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useApi, useApiClient } from "../../../api/useApi";
import type { PlainKey } from "../../../i18n/catalog";
import { useI18n } from "../../../i18n/i18n";
import { Loaded, Section } from "../../../ui/page";
import { Badge, Button, Card, CardGo, ErrorNotice } from "../../../ui/primitives";
import { PORTAL_PATHS } from "../../paths";
import { ChapterFrame } from "./ChapterFrame";
import { chapterPath } from "./chapters";

export function LiveChapterScreen() {
  const { agentId } = useParams();
  const overview = useApi(gettingStartedRoutes.portalGettingStarted);
  return (
    <ChapterFrame chapter="live">
      <Loaded state={overview}>{(view) => <Live view={view} agentId={agentId ?? null} />}</Loaded>
    </ChapterFrame>
  );
}

const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Its scope is still to sign: Getting started lists "Sign the scope" for it. */
const unsignedOf = (a: SetupAgentLine) => a.left.some((l) => l.key === "scope");

function Live({ view, agentId }: { view: GettingStartedView; agentId: string | null }) {
  const { t } = useI18n();
  const picked = agentId ?? (view.agents.length === 1 ? (view.agents[0]?.agentId ?? null) : null);
  const leadName = view.lead?.name ?? null;
  if (!picked && view.agents.length === 0) {
    return <p className="text-ink-muted">{t("setup.live.none")}</p>;
  }
  const line = view.agents.find((a) => a.agentId === picked) ?? null;
  const several = view.agents.length > 1;
  const others = view.agents.filter((a) => a.agentId !== picked);
  // DECISION (owner, 2026-11-30: the list above the one sign-off read as part of it): each agent is
  // its own card, the one picked opens under a heading that names it, and the other agents come
  // after it, so nothing above a sign-off looks like part of it.
  return (
    <div className="flex flex-col gap-8" data-testid="start-live">
      {picked ? (
        <Section
          title={several && line ? t("setup.live.signOff", { agent: line.name }) : undefined}
          testId="start-live-picked"
        >
          <ScopeLoader key={picked} agentId={picked} line={line} leadName={leadName} />
        </Section>
      ) : null}
      {several && others.length > 0 ? (
        <Section title={picked ? t("setup.live.others") : t("setup.live.agents")}>
          <p className="mb-3 text-ink-muted">{t("setup.live.pick")}</p>
          <AgentCards agents={others} />
        </Section>
      ) : null}
    </div>
  );
}

/** One card per agent, each its own sign-off with its state; a card opens that agent's. */
function AgentCards({ agents }: { agents: readonly SetupAgentLine[] }) {
  const { t } = useI18n();
  return (
    <nav className="flex flex-col gap-3" aria-label={t("setup.live.agents")}>
      {agents.map((a) => {
        const unsigned = unsignedOf(a);
        return (
          <Link
            key={a.agentId}
            to={PORTAL_PATHS.startLive(a.agentId)}
            className="ui-cardlink ds-card flex items-center justify-between gap-3 px-5 py-4"
            data-testid={`start-live-agent-${a.agentId}`}
          >
            <span className="flex min-w-0 flex-col">
              <span className="font-medium text-ink">{a.name}</span>
              {a.description ? (
                <span className="line-clamp-1 text-sm text-ink-muted">{a.description}</span>
              ) : null}
            </span>
            <span className="flex shrink-0 items-center gap-3">
              <Badge tone={unsigned ? "warning" : "positive"}>
                {unsigned ? t("setup.live.toSign") : t("setup.live.signed")}
              </Badge>
              <CardGo />
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

function ScopeLoader({
  agentId,
  line,
  leadName,
}: {
  agentId: string;
  line: SetupAgentLine | null;
  leadName: string | null;
}) {
  const state = useApi(gettingStartedRoutes.portalSetupScope, { params: { id: agentId } });
  return (
    <Loaded state={state}>
      {(d) => <Scope initial={d.scope} line={line} leadName={leadName} />}
    </Loaded>
  );
}

const ROWS: { key: keyof ScopeView; label: PlainKey }[] = [
  { key: "does", label: "setup.live.does" },
  { key: "reads", label: "setup.live.reads" },
  { key: "changes", label: "setup.live.changes" },
  { key: "signs", label: "setup.live.signs" },
  { key: "answers", label: "setup.live.answers" },
  { key: "choices", label: "setup.live.choices" },
  { key: "open", label: "setup.live.open" },
];

function Scope({
  initial,
  line,
  leadName,
}: {
  initial: ScopeView;
  line: SetupAgentLine | null;
  leadName: string | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const lead = leadName ?? t("setup.live.yourLead");
  const api = useApiClient();
  const [view, setView] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => setView(initial), [initial]);

  async function sign() {
    setBusy(true);
    setError(null);
    try {
      const out = await api.call(gettingStartedRoutes.portalSetupScopeSign, {
        params: { id: view.agentId },
      });
      setView(out.scope);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  const signedNow = view.signed !== null && view.signed.version === view.version;
  const body = signedNow
    ? t("setup.live.signedBy", {
        name: view.signed?.byName ?? "",
        date: i18n.fmt.date(view.signed?.at ?? new Date().toISOString()),
        lead: capFirst(lead),
      })
    : view.canSign
      ? `${
          view.signed
            ? `${t("setup.live.signedOlder", { version: String(view.signed.version) })} `
            : ""
        }${t("setup.live.signBody", { lead })}`
      : t("setup.live.adminSigns", { lead });

  return (
    <div className="flex flex-col gap-6">
      <Card pad testId="start-live-scope">
        <p className="ds-eyebrow mb-4">
          {t("setup.live.eyebrow", { agent: view.name, version: String(view.version) })}
        </p>
        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
          {ROWS.map((row) => {
            const value = view[row.key];
            const lines = Array.isArray(value) ? (value as string[]) : [String(value)];
            return (
              <div key={row.key} className="contents" data-testid={`start-live-${row.key}`}>
                <dt className="text-sm text-ink-muted">{t(row.label)}</dt>
                <dd className="text-ink">
                  {lines.length === 0 ? (
                    <span className="text-ink-muted">{t("setup.live.nothing")}</span>
                  ) : lines.length === 1 ? (
                    lines[0]
                  ) : (
                    <ul className="flex flex-col gap-1">
                      {lines.map((l) => (
                        <li key={l}>{l}</li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </Card>

      <article className="mz-sign" data-testid="start-live-sign">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {signedNow ? (
            <Badge tone="positive" testId="start-live-signed">
              {t("setup.live.signed")}
            </Badge>
          ) : (
            <Badge tone="warning" testId="start-live-waiting">
              {view.canSign ? t("setup.live.waiting") : t("setup.live.waitingAdmin")}
            </Badge>
          )}
          <span className="ds-eyebrow">{t("setup.live.yourScope")}</span>
        </div>
        <h3 className="mz-sign__title">{t("setup.live.ready", { agent: view.name })}</h3>
        <p className="mz-sign__body" data-testid="start-live-sign-body">
          {body}
        </p>
        {error ? <ErrorNotice error={error} /> : null}
        <div className="mz-sign__foot">
          {leadName ? (
            <span className="mz-person mz-person--lead">
              {t("setup.live.checkedBy", { lead: leadName })}
            </span>
          ) : (
            <span />
          )}
          {view.canSign ? (
            <Button
              variant="primary"
              working={busy}
              onClick={() => void sign()}
              data-testid="start-live-sign-button"
            >
              {t("setup.live.sign")}
            </Button>
          ) : null}
        </div>
      </article>

      <NextSteps view={view} line={line} signedNow={signedNow} lead={lead} />
    </div>
  );
}

/**
 * The steps left before it goes live, as they stand (owner, 2026-11-30: factual, nothing we don't
 * track): what Getting started still lists for it (each with who it waits on, opening its
 * chapter), signing the scope, the lead starting the trial, the trial, then going live, which you
 * approve at its end. The first step not done is marked.
 */
function NextSteps({
  view,
  line,
  signedNow,
  lead,
}: {
  view: ScopeView;
  line: SetupAgentLine | null;
  signedNow: boolean;
  lead: string;
}) {
  const { t } = useI18n();
  const left = (line?.left ?? []).filter((l) => l.key !== "scope");
  const steps: { key: string; when: string; what: string | null; to?: string; done: boolean }[] = [
    ...left.map((l) => ({
      key: l.key,
      when: l.label,
      what: l.who ? (l.who.me ? t("setup.live.next.you") : l.who.name) : null,
      to: chapterPath(l.chapter, view.agentId),
      done: false,
    })),
    {
      key: "scope",
      when: t("setup.live.next.sign"),
      what: signedNow
        ? t("setup.live.next.signedBy", { name: view.signed?.byName ?? "" })
        : view.canSign
          ? t("setup.live.next.signYou")
          : t("setup.live.next.signAdmin"),
      done: signedNow,
    },
    {
      key: "start",
      when: t("setup.live.next.start"),
      what: t("setup.live.next.startBody", { lead: capFirst(lead) }),
      done: false,
    },
    {
      key: "trial",
      when: t("setup.live.next.trial", { days: String(view.trialDays) }),
      what: t("setup.live.next.trialBody"),
      done: false,
    },
    {
      key: "live",
      when: t("setup.live.next.after"),
      what: t("setup.live.next.afterBody"),
      done: false,
    },
  ];
  const now = steps.find((s) => !s.done)?.key;
  return (
    <section data-testid="start-live-next">
      <h3 className="type-subheading mb-3 text-ink">{t("setup.live.next")}</h3>
      <ol className="flex flex-col gap-4 border-l border-line pl-4">
        {steps.map((step) => (
          <li
            key={step.key}
            className={
              step.key === now ? "-ml-[17px] border-l-2 border-slate pl-[15px]" : undefined
            }
            data-testid={`start-live-step-${step.key}`}
          >
            <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
              {step.to ? (
                <Link className="ui-link text-ink" to={step.to}>
                  {step.when}
                </Link>
              ) : (
                step.when
              )}
              {step.done ? <Badge tone="positive">{t("setup.live.signed")}</Badge> : null}
            </p>
            {step.what ? <p className="text-sm text-ink-muted">{step.what}</p> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
