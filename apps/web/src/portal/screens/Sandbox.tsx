// `/sandbox`, `/sandbox/agents/:id` and `/sandbox/:runId` (docs/plan.md §1.243; owner, 2026-12-04:
// "it should very much be an agent list for agents that are published within the client and not
// yet published where they can test and make minor modifications to the agent before publishing").
// - The list: every agent of yours, where it stands (a draft, live, or live with a draft waiting),
//   its supervisor (the area's owner), its last test and one next step; filtered by where it stands
//   and by supervisor.
// - An agent: its steps as the agent lab draws them (the builder's chart, read only, each step's
//   card with its details), from the draft when there is one; Run a test on a recent document, a
//   file of yours, a form, or made-up data, with the test people you pick; its tests; your settings;
//   and Publish (a client admin) once a test of that exact version passed.
// - One run: its steps, what it would do and the notices it would send. Nothing is written
//   (invariant 8). "Send to me" sends one message to the person looking only. Runs of ours read
//   "Mezonas". Never a bundle, instructions, prompts or cost (invariant 11): only what
//   `/api/sandbox` returns.
import type {
  SandboxAgent,
  SandboxRunSummary,
  SandboxStartBody,
  SandboxTestData,
  SandboxView,
  TestPersonPick,
} from "@countersign/core";
import { sopRoutes } from "@countersign/core";
import { type FormEvent, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { apiRoutes } from "../../api/routes";
import { uploadFiles } from "../../api/upload";
import { useApi, useApiClient } from "../../api/useApi";
import { useI18n } from "../../i18n/i18n";
import { usePoll } from "../../runs/usePoll";
import { SandboxRunBody } from "../../sandbox/SandboxRunBody";
import { useShownRun } from "../../sandbox/useShownRun";
import { SANDBOX_CHIP, type SandboxWords, sandboxWords } from "../../sandbox/words";
import { Loaded, Page, Section } from "../../ui/page";
import {
  Badge,
  Button,
  buttonClass,
  Card,
  EmptyState,
  ErrorNotice,
  PageHeader,
} from "../../ui/primitives";
import { SkeletonRows } from "../../ui/skeleton";
import { StatusChip } from "../../ui/status";
import { PORTAL_PATHS } from "../paths";
import { type FormValues, formFields, formInput, RunFormFields } from "../runForm";
import { LocalWorkflowView } from "./AgentWorkflow";

/** How often a running sandbox run, or a list with one, is read again. */
const POLL_MS = 2000;

type Show = "all" | "waiting" | "live";

/** Whether the agent has a version waiting to be published. */
const waiting = (a: SandboxAgent) => a.state !== "live";

export function PortalSandboxScreen() {
  const { t } = useI18n();
  const view = useApi(apiRoutes.portalSandbox);
  const going =
    view.data?.agents.some((a) => a.running || a.lastTest?.status === "running") ||
    view.data?.runs.some((r) => r.status === "running") ||
    false;
  usePoll(view.reload, going, POLL_MS, view.loading);
  return (
    <Page testId="portal-sandbox">
      <PageHeader title={t("sandbox.list.title")} subtitle={t("sandbox.list.intro")} />
      <Loaded state={view} skeleton={<SkeletonRows rows={5} columns={1} />}>
        {(v) => <AgentList view={v} onChanged={view.reload} />}
      </Loaded>
    </Page>
  );
}

function AgentList({ view, onChanged }: { view: SandboxView; onChanged: () => void }) {
  const { t } = useI18n();
  const [search, setSearch] = useSearchParams();
  const show = (search.get("show") as Show | null) ?? "all";
  const supervisor = search.get("supervisor") ?? "";
  const supervisors = [
    ...new Set(view.agents.flatMap((a) => (a.supervisor ? [a.supervisor] : []))),
  ].sort();
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(search);
    if (value && value !== "all") next.set(key, value);
    else next.delete(key);
    setSearch(next, { replace: true });
  };
  const counts = {
    all: view.agents.length,
    waiting: view.agents.filter(waiting).length,
    live: view.agents.filter((a) => a.state !== "draft").length,
  };
  const shown = view.agents.filter(
    (a) =>
      (show === "all" ||
        (show === "waiting" && waiting(a)) ||
        (show === "live" && a.state !== "draft")) &&
      (!supervisor || a.supervisor === supervisor),
  );
  if (view.agents.length === 0) {
    return <EmptyState compact line={t("sandbox.noAgents")} testId="sandbox-no-agents" />;
  }
  return (
    <div className="flex flex-col gap-4" data-testid="sandbox-list">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset className="ds-seg flex-wrap" aria-label={t("sandbox.filter.show")}>
          {(["all", "waiting", "live"] as const).map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={show === k}
              onClick={() => set("show", k)}
              data-testid={`sandbox-show-${k}`}
            >
              {t(`sandbox.filter.${k}`, { count: counts[k] })}
            </button>
          ))}
        </fieldset>
        {supervisors.length > 0 ? (
          <label className="flex items-center gap-2 text-sm text-ink-muted">
            {t("sandbox.filter.supervisor")}
            <select
              className="ds-select"
              value={supervisor}
              onChange={(e) => set("supervisor", e.target.value)}
              data-testid="sandbox-supervisor"
            >
              <option value="">{t("sandbox.filter.allSupervisors")}</option>
              {supervisors.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {shown.length === 0 ? (
        <EmptyState compact line={t("sandbox.filter.none")} testId="sandbox-none-shown" />
      ) : (
        <Card flush className="overflow-hidden">
          <div className="dt dt-ana overflow-x-auto rounded-none border-0">
            <table data-testid="sandbox-agents" className="w-full table-fixed min-w-[880px]">
              <thead>
                <tr className="dt-cols">
                  <th className="w-[30%]">{t("sandbox.col.agent")}</th>
                  <th className="w-[20%]">{t("sandbox.col.supervisor")}</th>
                  <th className="w-[18%]">{t("sandbox.col.stands")}</th>
                  <th className="w-[20%]">{t("sandbox.col.lastTest")}</th>
                  <th className="w-[136px] text-right">
                    <span className="sr-only">{t("sandbox.col.action")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((a) => (
                  <AgentRow key={a.id} agent={a} onChanged={onChanged} />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {view.canPublish ? null : (
        <p className="text-sm text-ink-muted" data-testid="sandbox-who-publishes">
          {t("sandbox.publish.who")}
        </p>
      )}
    </div>
  );
}

/** Where it stands, in two lines: the state, then what waits or its version. */
export function Stands({ agent }: { agent: SandboxAgent }) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-start gap-1.5">
      {agent.state === "draft" ? (
        <Badge tone="accent">{t("sandbox.state.draft")}</Badge>
      ) : (
        <Badge tone="positive">{t("sandbox.state.live")}</Badge>
      )}
      {agent.state === "live_with_draft" ? (
        <Badge tone="warning">{t("sandbox.state.waiting")}</Badge>
      ) : (
        <span className="text-sm text-ink-muted">
          {agent.state === "draft"
            ? t("sandbox.state.new")
            : t("sandbox.state.version", { number: agent.version })}
        </span>
      )}
    </div>
  );
}

/** The last test, in two lines: how it went, then when. */
export function LastTest({ agent }: { agent: SandboxAgent }) {
  const { t, fmt } = useI18n();
  const test = agent.lastTest;
  if (!test) {
    return (
      <div className="flex flex-col items-start gap-1.5">
        <Badge>{t("sandbox.test.none")}</Badge>
        <span className="text-sm text-ink-muted">
          {t("sandbox.test.noneOf", { number: agent.version })}
        </span>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-1.5">
      {test.status === "passed" ? (
        <Badge tone="positive">{t("sandbox.test.passed")}</Badge>
      ) : test.status === "failed" ? (
        <Badge tone="risk">{t("sandbox.test.failed")}</Badge>
      ) : (
        <Badge tone="accent">{t("sandbox.test.running")}</Badge>
      )}
      <span className="text-sm text-ink-muted">{fmt.time(test.at)}</span>
    </div>
  );
}

function AgentRow({ agent, onChanged }: { agent: SandboxAgent; onChanged: () => void }) {
  const { t } = useI18n();
  const to = PORTAL_PATHS.sandboxAgent(agent.id);
  const failed = agent.lastTest?.status === "failed";
  const untested = waiting(agent) && !agent.lastTest;
  const label = failed
    ? t("sandbox.action.fix")
    : untested
      ? t("sandbox.action.test")
      : t("sandbox.action.open");
  return (
    <tr data-testid={`sandbox-row-${agent.id}`}>
      <td>
        <Link to={to} className="ui-link font-medium" data-testid={`sandbox-open-${agent.id}`}>
          {agent.name}
        </Link>
      </td>
      <td>
        <span className="block text-ink">{agent.supervisor ?? t("sandbox.noSupervisor")}</span>
        {agent.area ? <span className="block text-sm text-ink-muted">{agent.area}</span> : null}
      </td>
      <td>
        <Stands agent={agent} />
      </td>
      <td>
        <LastTest agent={agent} />
      </td>
      <td className="text-right">
        {agent.canPublish ? (
          <PublishButton agent={agent} onDone={onChanged} />
        ) : (
          <Link
            to={to}
            className={buttonClass("secondary", "w-24 justify-center", "sm")}
            data-testid={`sandbox-action-${agent.id}`}
          >
            {label}
          </Link>
        )}
      </td>
    </tr>
  );
}

function PublishButton({
  agent,
  onDone,
  wide,
}: {
  agent: SandboxAgent;
  onDone: () => void;
  wide?: boolean;
}) {
  const { t } = useI18n();
  const api = useApiClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return (
    <span className="inline-flex flex-col items-end gap-2">
      <Button
        variant="primary"
        size="sm"
        className={wide ? undefined : "w-24 justify-center"}
        disabled={!agent.canPublish}
        working={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await api.call(apiRoutes.portalSandboxPublish, { params: { id: agent.id } });
            onDone();
          } catch (e) {
            setError(e);
          } finally {
            setBusy(false);
          }
        }}
        data-testid={`sandbox-publish-${agent.id}`}
      >
        {wide ? t("sandbox.agent.publish", { number: agent.version }) : t("sandbox.action.publish")}
      </Button>
      {error ? <ErrorNotice error={error} /> : null}
    </span>
  );
}

// ── One agent ────────────────────────────────────────────────────────────────────────────────

/** The agent's steps as the Sandbox tests them: its draft when there is one. */
function AgentSteps({ id }: { id: string }) {
  const sop = useApi(sopRoutes.portalAgentSop, { params: { id }, query: { version: "sandbox" } });
  return (
    <Loaded state={sop} skeleton={<SkeletonRows rows={8} columns={1} />}>
      {(view) => <LocalWorkflowView id={id} view={view} />}
    </Loaded>
  );
}

export function PortalSandboxAgentScreen() {
  const { id = "" } = useParams<{ id: string }>();
  const { t } = useI18n();
  const view = useApi(apiRoutes.portalSandboxAgent, { params: { id } });
  const agent = view.data?.agent;
  const going =
    agent?.running ||
    agent?.lastTest?.status === "running" ||
    view.data?.runs.some((r) => r.status === "running") ||
    false;
  usePoll(view.reload, going, POLL_MS, view.loading);
  return (
    <Page testId="portal-sandbox-agent">
      <PageHeader
        eyebrow={
          <Link to={PORTAL_PATHS.sandbox} className="ui-link hover:underline">
            {t("sandbox.title")}
          </Link>
        }
        title={agent?.name ?? t("sandbox.title")}
        subtitle={
          agent
            ? [
                agent.area,
                agent.supervisor
                  ? t("sandbox.agent.supervisedBy", { name: agent.supervisor })
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        actions={
          agent && view.data?.canPublish && agent.state !== "live" ? (
            <PublishButton agent={agent} onDone={view.reload} wide />
          ) : null
        }
      />
      <Loaded state={view} skeleton={<SkeletonRows rows={8} columns={1} />}>
        {(v) => (
          <div className="flex flex-col gap-10">
            <div className="flex flex-wrap items-start gap-8" data-testid="sandbox-agent-state">
              <Stands agent={v.agent} />
              <LastTest agent={v.agent} />
              <p className="max-w-md text-sm text-ink-muted">
                {v.agent.state === "live_with_draft"
                  ? t("sandbox.agent.liveKeeps")
                  : v.agent.state === "draft"
                    ? t("sandbox.agent.draftWrites")
                    : t("sandbox.agent.isLive")}
                {v.canPublish && v.agent.state !== "live" && !v.agent.canPublish
                  ? ` ${t("sandbox.agent.publishNeedsTest")}`
                  : ""}
              </p>
            </div>
            <Section title={t("sandbox.agent.steps")} testId="sandbox-agent-steps">
              <AgentSteps id={v.agent.id} />
            </Section>
            <Section title={t("sandbox.agent.test")} testId="sandbox-agent-test">
              {v.canTry ? (
                <TestPanel agent={v.agent} picksPeople={v.canPublish} onStarted={view.reload} />
              ) : (
                <p className="text-sm text-ink-muted" data-testid="sandbox-read-only">
                  {t("sandbox.readOnly")}
                </p>
              )}
            </Section>
            <AgentRuns runs={v.runs} />
            <Section title={t("sandbox.agent.settings")} testId="sandbox-agent-settings">
              <p className="text-sm text-ink-muted">{t("sandbox.agent.settingsHint")}</p>
              <div className="mt-3 flex flex-wrap gap-3">
                <Link
                  to={PORTAL_PATHS.agentSettings(v.agent.id)}
                  className={buttonClass("secondary", undefined, "sm")}
                >
                  {t("sandbox.agent.agentSettings")}
                </Link>
                <Link
                  to={PORTAL_PATHS.approvals}
                  className={buttonClass("secondary", undefined, "sm")}
                >
                  {t("sandbox.agent.approvers")}
                </Link>
              </div>
            </Section>
          </div>
        )}
      </Loaded>
    </Page>
  );
}

type DataFrom = "recent" | "upload" | "form" | "makeUp";

/** Run a test: on what (as the lab's Try it offers it), with whom, then start it. */
function TestPanel({
  agent,
  picksPeople,
  onStarted,
}: {
  agent: SandboxAgent;
  picksPeople: boolean;
  onStarted: () => void;
}) {
  const { t, fmt } = useI18n();
  const api = useApiClient();
  const navigate = useNavigate();
  const forms = agent.forms.flatMap((form) => {
    const fields = formFields(form.input);
    return fields ? [{ form, fields }] : [];
  });
  const takesDocument = agent.documents.length > 0 || (agent.canStart && forms.length === 0);
  const [from, setFrom] = useState<DataFrom>(
    agent.documents.length > 0 ? "recent" : forms.length > 0 ? "form" : "upload",
  );
  const [documentId, setDocumentId] = useState<string>(agent.documents[0]?.documentId ?? "");
  const [workflow, setWorkflow] = useState<string>(forms[0]?.form.workflow ?? "");
  const [values, setValues] = useState<FormValues>(new Map());
  const [notes, setNotes] = useState("");
  const [made, setMade] = useState<SandboxTestData | null>(null);
  const [uploaded, setUploaded] = useState<{ id: string; filename: string } | null>(null);
  const [people, setPeople] = useState<TestPersonPick[]>([]);
  const [busy, setBusy] = useState<"make" | "upload" | "start" | null>(null);
  const [error, setError] = useState<unknown>(null);

  if (!agent.canStart) {
    return (
      <p className="text-sm text-ink-muted" data-testid="sandbox-cant-start">
        {t("sandbox.agent.cantStart")}
      </p>
    );
  }
  const chosenForm = forms.find((f) => f.form.workflow === workflow);

  async function run<T>(what: "make" | "upload" | "start", work: () => Promise<T>) {
    setBusy(what);
    setError(null);
    try {
      return await work();
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setBusy(null);
    }
  }

  const makeUp = () =>
    run("make", async () => {
      const out = await api.call(apiRoutes.portalSandboxTestData, {
        params: { id: agent.id },
        body: {
          ...(from === "form" || (!takesDocument && chosenForm) ? { workflow } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
      });
      setMade(out);
      if (out.kind === "form") {
        setWorkflow(out.workflow);
        setValues(new Map(Object.entries(out.input).map(([k, v]) => [k, String(v ?? "")])));
      }
    });

  const upload = (files: File[]) =>
    run("upload", async () => {
      const out = await uploadFiles(files, undefined, `${apiRoutes.portalUploads.path}?for=try`);
      const doc = out.results.find((r) => r.kind === "document" && r.document)?.document;
      if (!doc) throw new Error(out.results[0]?.error ?? t("sandbox.data.refused"));
      setUploaded({ id: doc.id, filename: doc.filename });
    });

  const body = (): SandboxStartBody | null => {
    const testPeople = people.length > 0 ? { testPeople: people } : {};
    if (from === "recent" && documentId) return { agentId: agent.id, documentId, ...testPeople };
    if (from === "upload" && uploaded)
      return { agentId: agent.id, documentId: uploaded.id, ...testPeople };
    if (from === "makeUp" && made?.kind === "document")
      return { agentId: agent.id, documentId: made.documentId, ...testPeople };
    if ((from === "form" || (from === "makeUp" && made?.kind === "form")) && chosenForm)
      return {
        agentId: agent.id,
        workflow: chosenForm.form.workflow,
        input: formInput(chosenForm.fields, values),
        ...testPeople,
      };
    return null;
  };

  const start = (e: FormEvent) => {
    e.preventDefault();
    const b = body();
    if (!b) return;
    void run("start", async () => {
      const out = await api.call(apiRoutes.portalSandboxStart, { body: b });
      onStarted();
      navigate(PORTAL_PATHS.sandboxRun(out.run.runId));
    });
  };

  const options: DataFrom[] = [
    ...(agent.documents.length > 0 ? (["recent"] as const) : []),
    ...(takesDocument ? (["upload"] as const) : []),
    ...(forms.length > 0 ? (["form"] as const) : []),
    "makeUp",
  ];
  const showForm = chosenForm && (from === "form" || (from === "makeUp" && made?.kind === "form"));

  return (
    <form onSubmit={start} className="flex flex-col gap-5" data-testid="sandbox-test-panel">
      {agent.running ? (
        <p className="text-sm text-ink-muted" data-testid="sandbox-agent-running">
          {t("sandbox.running", { name: agent.name })}
        </p>
      ) : null}
      <div className="flex flex-col gap-2">
        <span className="font-medium text-ink">{t("sandbox.data.title")}</span>
        <fieldset className="ds-seg flex-wrap self-start" aria-label={t("sandbox.data.title")}>
          {options.map((o) => (
            <button
              key={o}
              type="button"
              aria-pressed={from === o}
              onClick={() => setFrom(o)}
              data-testid={`sandbox-from-${o}`}
            >
              {t(`sandbox.data.${o}`)}
            </button>
          ))}
        </fieldset>
      </div>
      {from === "recent" ? (
        <label className="flex flex-col gap-1.5 text-sm text-ink-muted">
          {t("sandbox.data.recent")}
          <select
            className="ds-select"
            value={documentId}
            onChange={(e) => setDocumentId(e.target.value)}
            data-testid="sandbox-recent"
          >
            {agent.documents.map((d) => (
              <option key={d.documentId} value={d.documentId}>
                {[d.title, d.from, fmt.time(d.at)].filter(Boolean).join(" · ")}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {from === "upload" ? (
        <div className="flex flex-col gap-1.5 text-sm">
          <input
            type="file"
            accept="application/pdf,image/*"
            aria-label={t("sandbox.data.upload")}
            disabled={busy !== null}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              if (files.length > 0) void upload(files.slice(0, 1));
            }}
            data-testid="sandbox-upload"
          />
          <span className="text-ink-muted">
            {uploaded
              ? t("sandbox.data.uploaded", { name: uploaded.filename })
              : t("sandbox.data.uploadHint")}
          </span>
        </div>
      ) : null}
      {from === "makeUp" ? (
        <div className="flex flex-col gap-2">
          {forms.length > 1 ? (
            <select
              className="ds-select self-start"
              value={workflow}
              onChange={(e) => setWorkflow(e.target.value)}
              aria-label={t("sandbox.forms")}
            >
              {forms.map(({ form }) => (
                <option key={form.workflow} value={form.workflow}>
                  {form.label}
                </option>
              ))}
            </select>
          ) : null}
          <label className="flex flex-col gap-1.5 text-sm text-ink-muted">
            {t("sandbox.data.notes")}
            <textarea
              className="ds-input min-h-20"
              value={notes}
              maxLength={1000}
              onChange={(e) => setNotes(e.target.value)}
              data-testid="sandbox-notes"
            />
          </label>
          <Button
            size="sm"
            className="self-start"
            working={busy === "make"}
            disabled={busy !== null}
            onClick={() => void makeUp()}
            data-testid="sandbox-make-up"
          >
            {busy === "make" ? t("sandbox.data.making") : t("sandbox.data.makeUp")}
          </Button>
          {made?.kind === "document" ? (
            <p className="text-sm text-ink-muted" data-testid="sandbox-made">
              {t("sandbox.data.madeDocument", { name: made.filename })}
            </p>
          ) : made?.kind === "form" ? (
            <p className="text-sm text-ink-muted" data-testid="sandbox-made">
              {t("sandbox.data.madeForm")}
            </p>
          ) : null}
        </div>
      ) : null}
      {showForm && chosenForm ? (
        <div
          className="flex flex-col gap-3"
          data-testid={`sandbox-form-${chosenForm.form.workflow}`}
        >
          {from === "form" && forms.length > 1 ? (
            <select
              className="ds-select self-start"
              value={workflow}
              onChange={(e) => setWorkflow(e.target.value)}
              aria-label={t("sandbox.forms")}
            >
              {forms.map(({ form }) => (
                <option key={form.workflow} value={form.workflow}>
                  {form.label}
                </option>
              ))}
            </select>
          ) : (
            <span className="font-medium text-ink">{chosenForm.form.label}</span>
          )}
          <RunFormFields
            fields={chosenForm.fields}
            values={values}
            onChange={(key, value) => setValues((m) => new Map(m).set(key, value))}
          />
        </div>
      ) : null}
      {picksPeople ? <TestPeople picked={people} onChange={setPeople} /> : null}
      {error ? <ErrorNotice error={error} /> : null}
      <Button
        type="submit"
        variant="primary"
        className="self-start"
        disabled={agent.running || busy !== null || body() === null}
        working={busy === "start"}
        data-testid="sandbox-run-test"
      >
        {busy === "start" ? t("sandbox.starting") : t("sandbox.agent.runTest")}
      </Button>
    </form>
  );
}

/** Who the test may reach: people from your contacts, or a one-off tester of yours. */
function TestPeople({
  picked,
  onChange,
}: {
  picked: TestPersonPick[];
  onChange: (next: TestPersonPick[]) => void;
}) {
  const { t } = useI18n();
  const contacts = useApi(apiRoutes.portalContacts);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const ids = new Set(picked.flatMap((p) => ("personId" in p ? [p.personId] : [])));
  const list = (contacts.data?.items ?? []).filter((c) => c.email || c.phone);
  const addOneOff = () => {
    const a = address.trim();
    if (!a) return;
    const isEmail = a.includes("@");
    onChange([
      ...picked,
      { name: name.trim() || a, ...(isEmail ? { email: a.toLowerCase() } : { phone: a }) },
    ]);
    setName("");
    setAddress("");
  };
  return (
    <fieldset className="flex flex-col gap-2" data-testid="sandbox-test-people">
      <legend className="mb-1 font-medium text-ink">{t("sandbox.people.title")}</legend>
      <p className="text-sm text-ink-muted">{t("sandbox.people.hint")}</p>
      <select
        className="ds-select self-start"
        value=""
        aria-label={t("sandbox.people.pick")}
        onChange={(e) => {
          const id = e.target.value;
          if (id && !ids.has(id)) onChange([...picked, { personId: id }]);
        }}
        data-testid="sandbox-people-pick"
      >
        <option value="">{t("sandbox.people.pick")}</option>
        {list.map((c) => (
          <option key={c.id} value={c.id} disabled={ids.has(c.id)}>
            {c.name}
          </option>
        ))}
      </select>
      <div className="flex flex-wrap items-end gap-2">
        <input
          className="ds-input"
          value={name}
          placeholder={t("sandbox.people.name")}
          aria-label={t("sandbox.people.name")}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          className="ds-input"
          value={address}
          placeholder={t("sandbox.people.address")}
          aria-label={t("sandbox.people.address")}
          onChange={(e) => setAddress(e.target.value)}
          data-testid="sandbox-people-address"
        />
        <Button size="sm" onClick={addOneOff} data-testid="sandbox-people-add">
          {t("sandbox.people.add")}
        </Button>
      </div>
      {picked.length === 0 ? (
        <p className="text-sm text-ink-muted">{t("sandbox.people.none")}</p>
      ) : (
        <ul className="flex flex-wrap gap-2" data-testid="sandbox-people-picked">
          {picked.map((p, i) => {
            const label =
              "personId" in p
                ? (list.find((c) => c.id === p.personId)?.name ?? p.personId)
                : (p.name ?? p.email ?? p.phone ?? "");
            return (
              <li key={"personId" in p ? p.personId : `${label}-${i}`}>
                <Badge tone="person">
                  {label}{" "}
                  <button
                    type="button"
                    className="ds-btn ds-btn--link text-xs"
                    aria-label={t("sandbox.people.remove", { name: label })}
                    onClick={() => onChange(picked.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </fieldset>
  );
}

function AgentRuns({ runs }: { runs: SandboxRunSummary[] }) {
  const i18n = useI18n();
  const words = useMemo(() => sandboxWords(i18n), [i18n]);
  return <RecentRuns runs={runs} words={words} title={i18n.t("sandbox.agent.tests")} />;
}

function RecentRuns({
  runs,
  words,
  title,
}: {
  runs: SandboxRunSummary[];
  words: SandboxWords;
  title: string;
}) {
  const { t, fmt } = useI18n();
  return (
    <Section title={title} testId="sandbox-runs">
      {runs.length === 0 ? (
        <EmptyState compact line={t("sandbox.noRuns")} />
      ) : (
        <Card flush>
          {runs.map((r) => (
            <Link
              key={r.runId}
              to={PORTAL_PATHS.sandboxRun(r.runId)}
              className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 last:border-b-0 hover:bg-surface-subtle"
              data-testid={`sandbox-run-row-${r.runId}`}
            >
              <span className="min-w-0">
                <span className="block text-ink">{r.title}</span>
                <span className="block text-sm text-ink-muted">
                  {[
                    r.agentName,
                    r.byName ? t("sandbox.by", { name: r.byName }) : null,
                    fmt.time(r.startedAt),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </span>
              <span className="flex flex-wrap items-center gap-3">
                <span className="text-sm text-ink-muted">
                  {t("sandbox.changes", { count: r.changes })} ·{" "}
                  {t("sandbox.messages", { count: r.messages })}
                </span>
                <StatusChip state={SANDBOX_CHIP[r.status]}>{words.runStatus[r.status]}</StatusChip>
              </span>
            </Link>
          ))}
        </Card>
      )}
    </Section>
  );
}

// ── One run ──────────────────────────────────────────────────────────────────────────────────

export function PortalSandboxRunScreen() {
  const { runId = "" } = useParams<{ runId: string }>();
  const i18n = useI18n();
  const { t, fmt } = i18n;
  const words = useMemo(() => sandboxWords(i18n), [i18n]);
  const api = useApiClient();
  const view = useApi(apiRoutes.portalSandboxRun, { params: { runId } });
  const { run, answered } = useShownRun(view.data?.run);
  usePoll(view.reload, run?.status === "running", POLL_MS, view.loading);

  async function send(changeId: string): Promise<void> {
    const out = await api.call(apiRoutes.portalSandboxSend, { params: { runId, changeId } });
    answered(out.run);
  }

  return (
    <Page testId="portal-sandbox-run">
      <PageHeader
        eyebrow={
          <Link to={PORTAL_PATHS.sandbox} className="ui-link hover:underline">
            {t("sandbox.title")}
          </Link>
        }
        title={run?.title ?? t("sandbox.title")}
        badge={
          run ? (
            <StatusChip state={SANDBOX_CHIP[run.status]} testId="sandbox-run-status">
              {words.runStatus[run.status]}
            </StatusChip>
          ) : null
        }
        subtitle={
          run
            ? [
                run.agentName,
                run.byName ? t("sandbox.by", { name: run.byName }) : null,
                fmt.time(run.startedAt),
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
      />
      <Loaded state={view} skeleton={<SkeletonRows rows={6} columns={1} />}>
        {() => (run ? <SandboxRunBody run={run} words={words} onSend={send} /> : null)}
      </Loaded>
    </Page>
  );
}
