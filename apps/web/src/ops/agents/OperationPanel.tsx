// A client agent's operation (ARCHITECTURE §9.3, §14 "Operation"; plan §1.2 "Client agent
// activation"). `OperationPanel` (the agent page's Versions): its run status, activate (with every
// reason it can't yet), pause, retire, the test run activation needs, and the go-live stage.
// `ServicePanel` (Settings): its service name and description in the portal, its approver, the
// connections it is bound to and their grants. None of this is a new version: it is the agent
// row, logged.
import { type AgentBundle, connectionAccountName } from "@countersign/core";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { ResponseOf } from "../../api/client";
import { type AgentSummary, apiRoutes, type VersionSummary } from "../../api/routes";
import { type ApiState, useApi } from "../../api/useApi";

import { isRunGoing } from "../../runs/format";
import { usePoll } from "../../runs/usePoll";
import {
  Badge,
  Button,
  Card,
  ErrorNotice,
  Loading,
  SectionLabel,
  type Tone,
} from "../../ui/primitives";
import { BIND_ANCHOR, GRANTS_ANCHOR, ReadinessPanel } from "../connectors/AgentPanels";
import { GoLivePanel } from "./GoLivePanel";
import { GrantsPanel } from "./GrantsPanel";
import {
  JSON_INPUT_PROPS,
  type PayloadSource,
  PayloadSourceSelect,
  parsePayload,
  payloadFor,
  samplePayload,
  triggerEventType,
  useRecentEvents,
} from "./TestPayload";
import {
  detailMessages,
  errorText,
  Field,
  Notice,
  notifyAgentsChanged,
  Select,
  TextArea,
  TextInput,
  useAction,
} from "./ui";

type Connection = ResponseOf<typeof apiRoutes.opsClient>["connections"][number];

/** Whether an agent can work in it, as the API counts it (connected, else a no-sign-in tool's). */
// DECISION: where the API leaves `usable` out, only a connected one counts.
function usableConnection(c: Pick<Connection, "status" | "usable">): boolean {
  return c.usable ?? c.status === "connected";
}

const RUN_STATUS_TONE: Record<string, Tone> = {
  active: "positive",
  paused: "neutral",
  retired: "neutral",
  draft: "neutral",
};

const APPROVERS: { value: "" | "client_admin" | "operator"; label: string }[] = [
  { value: "", label: "The client's setting" },
  { value: "client_admin", label: "The client's admin" },
  { value: "operator", label: "Us (the operator)" },
];

export function OperationPanel({
  agent,
  live,
  liveBundle,
  listPath,
  onChanged,
}: {
  agent: AgentSummary;
  live: VersionSummary | null;
  liveBundle: AgentBundle | null;
  /** AS1: the agent's Get it live list, which says what holds it instead of a list here. */
  listPath?: string | undefined;
  onChanged(): void;
}) {
  const activation = useApi(apiRoutes.opsActivation, { params: { id: agent.id } });
  // DECISION: while the live version's latest test run is going, the activation check polls every
  // 2 s (the run page's rate, plan §1.2 "Live updates"), so it turns ready when the run passes.
  const testRun = activation.data?.testRun ?? null;
  usePoll(
    activation.reload,
    testRun ? isRunGoing(testRun.status) : false,
    2_000,
    activation.loading,
  );
  return (
    <div className="flex flex-col gap-5">
      <StatusCard
        agent={agent}
        activation={activation}
        live={live}
        liveBundle={liveBundle}
        listPath={listPath}
        onChanged={() => {
          activation.reload();
          onChanged();
        }}
      />
      {/* v0.12 W1-A: the go-live stage, its trial and running a past event live. */}
      <GoLivePanel
        key={`${agent.id}:${agent.runStatus}`}
        agent={agent}
        liveBundle={liveBundle}
        onChanged={onChanged}
      />
    </div>
  );
}

/**
 * A client agent's service and connections (the agent page's Settings): its name and description
 * in the portal, its approver, the connections it is bound to and each one's grant.
 */
export function ServicePanel({
  agent,
  connections,
  onChanged,
}: {
  agent: AgentSummary;
  connections: readonly Connection[];
  onChanged(): void;
}) {
  const activation = useApi(apiRoutes.opsActivation, { params: { id: agent.id } });
  const names = useConnectorNames(agent.id);
  const [grantsVersion, setGrantsVersion] = useState(0);
  return (
    <div className="flex flex-col gap-5">
      <div id={BIND_ANCHOR} className="scroll-mt-4">
        <ServiceForm
          key={agent.id}
          agent={agent}
          connections={connections}
          names={names}
          required={activation.data?.requiredConnectors ?? []}
          onSaved={() => {
            activation.reload();
            onChanged();
            setGrantsVersion((n) => n + 1);
          }}
        />
      </div>
      {/* Connectors C6: per connector, ready or what's missing, our fixes and the client's. */}
      {agent.tenantId && !agent.testCopy ? (
        <ReadinessPanel
          key={`readiness:${agent.id}:${grantsVersion}`}
          agentId={agent.id}
          clientId={agent.tenantId}
        />
      ) : null}
      {/* Remounted after a binding change, so it lists what the agent is bound to now. */}
      <div id={GRANTS_ANCHOR} className="scroll-mt-4">
        <GrantsPanel
          key={`${agent.id}:${grantsVersion}`}
          agentId={agent.id}
          clientId={agent.tenantId ?? null}
        />
      </div>
    </div>
  );
}

function StatusCard({
  agent,
  activation,
  live,
  liveBundle,
  listPath,
  onChanged,
}: {
  agent: AgentSummary;
  activation: ApiState<ResponseOf<typeof apiRoutes.opsActivation>>;
  live: VersionSummary | null;
  liveBundle: AgentBundle | null;
  listPath?: string | undefined;
  onChanged(): void;
}) {
  const action = useAction();
  const [retiring, setRetiring] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  // The agent as activate, pause or retire answered it: the chip shows the new status at once,
  // not after the agent screen has reloaded the whole agent (versions and bundles) to learn it.
  const [answered, setAnswered] = useState<AgentSummary | null>(null);
  // Once the screen's own copy of the agent changes, it is the newer one again.
  // biome-ignore lint/correctness/useExhaustiveDependencies: clears on a change to the prop's status.
  useEffect(() => setAnswered(null), [agent.runStatus]);
  const status =
    (answered && answered.id === agent.id ? answered.runStatus : agent.runStatus) ?? "draft";

  // Which press is waiting on the server: its button says so until the answer (1.8). Nothing
  // shows as activated, paused or retired before the server says it is (invariant 8).
  const [pressed, setPressed] = useState<"activate" | "pause" | "retire" | null>(null);
  const busyWith = (kind: "activate" | "pause" | "retire") => action.busy && pressed === kind;

  async function run(kind: "activate" | "pause" | "retire") {
    setRetiring(false);
    setPressed(kind);
    const route =
      kind === "activate"
        ? apiRoutes.opsActivate
        : kind === "pause"
          ? apiRoutes.opsPause
          : apiRoutes.opsRetire;
    const res = await action.call(route, { params: { id: agent.id } });
    if (res.ok) {
      setAnswered(res.data.agent);
      setDone(
        kind === "activate"
          ? status === "paused"
            ? "Resumed: its triggers start runs again."
            : "Started: its triggers start runs now. Until it goes live, every change waits for approval."
          : kind === "pause"
            ? "Paused: no new runs start; running ones finish."
            : "Retired: it never runs again. Its history stays.",
      );
      notifyAgentsChanged();
      onChanged();
    }
  }

  const problems = activation.data?.problems ?? [];
  const testRun = activation.data?.testRun ?? null;
  const testGoing = testRun ? isRunGoing(testRun.status) : false;
  return (
    <Card className="p-5" testId="agent-operation-status">
      <SectionLabel>
        <span className="flex items-center gap-2">
          Status
          <Badge tone={RUN_STATUS_TONE[status] ?? "neutral"} testId="agent-run-status">
            {status.charAt(0).toUpperCase() + status.slice(1)}
          </Badge>
        </span>
      </SectionLabel>

      {agent.testCopy ? (
        <p className="mb-3 text-ink">
          A template's test copy in this client: it only test-runs, and is never activated. Fork the
          template into the client to run it there.
        </p>
      ) : null}

      {activation.error ? (
        <ErrorNotice error={activation.error} onRetry={activation.reload} />
      ) : null}
      {/* The check only matters until the agent is active: once it is, nothing waits on it. */}
      {!activation.data && !activation.error && status !== "active" && status !== "retired" ? (
        <Loading label="Checking activation…" />
      ) : null}
      {testRun && live && status !== "retired" && (testGoing || testRun.status === "failed") ? (
        <p
          className="mb-3 text-ink"
          data-testid={testGoing ? "agent-activation-test-running" : "agent-activation-test-failed"}
        >
          {testGoing
            ? `A test run of v${live.version} is going. We check again when it finishes.`
            : `The last test run of v${live.version} failed.`}{" "}
          <Link to={`/ops/runs/${testRun.id}`} className="ui-link text-link underline">
            Open the run
          </Link>
        </p>
      ) : null}
      {activation.data && status !== "active" && status !== "retired" ? (
        problems.length === 0 ? (
          <p className="text-ink" data-testid="agent-activation-ready">
            Ready to start: connections bound, live version valid and tested on this client.
          </p>
        ) : listPath ? (
          // AS1: what holds it is said once, on the agent's Get it live list, by step name.
          <p className="text-ink" data-testid="agent-activation-held">
            Not ready to start yet.{" "}
            <Link
              to={listPath}
              className="ui-link text-link underline"
              data-testid="agent-activation-list"
            >
              See what holds it on Get it live
            </Link>
          </p>
        ) : (
          <div data-testid="agent-activation-problems">
            <p className="mb-1.5 text-ink">Before it can start:</p>
            <ul className="list-disc pl-5 text-ink">
              {problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )
      ) : null}

      {done ? (
        <div className="mt-3">
          <Notice tone="positive" testId="agent-operation-done">
            {done}
          </Notice>
        </div>
      ) : null}
      {action.error ? (
        <div className="mt-3">
          <Notice tone="warning" testId="agent-operation-error">
            {errorText(action.error)}
            {detailMessages(action.error).length > 1 ? (
              <ul className="mt-2 list-disc pl-5">
                {detailMessages(action.error).map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            ) : null}
          </Notice>
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {status === "active" ? (
          <Button data-testid="agent-pause" disabled={action.busy} onClick={() => run("pause")}>
            {busyWith("pause") ? "Pausing…" : "Pause"}
          </Button>
        ) : status !== "retired" ? (
          <Button
            variant="primary"
            data-testid="agent-activate"
            disabled={action.busy || !activation.data?.ready || agent.testCopy}
            onClick={() => run("activate")}
          >
            {/* v0.12 W1-A: Activate starts the trial (or resumes a paused agent). */}
            {busyWith("activate") ? "Starting…" : status === "paused" ? "Resume" : "Start trial"}
          </Button>
        ) : null}
        {status !== "retired" ? (
          // The confirm button stays, disabled and saying "Retiring…", until the server answers.
          retiring || busyWith("retire") ? (
            <Button
              data-testid="agent-retire-confirm"
              disabled={action.busy}
              onClick={() => run("retire")}
            >
              {busyWith("retire") ? "Retiring…" : "Retire for good?"}
            </Button>
          ) : (
            <Button variant="ghost" data-testid="agent-retire" onClick={() => setRetiring(true)}>
              Retire
            </Button>
          )
        ) : null}
        <Button variant="ghost" data-testid="agent-activation-recheck" onClick={activation.reload}>
          Check again
        </Button>
      </div>

      {status !== "retired" ? (
        <TestRun agent={agent} live={live} liveBundle={liveBundle} onStarted={activation.reload} />
      ) : null}
    </Card>
  );
}

export function TestRun({
  agent,
  live,
  liveBundle,
  listed = false,
  onStarted,
}: {
  agent: AgentSummary;
  /** The version tested: the live one, or (`listed`) the one Get it live reads, a draft included. */
  live: VersionSummary | null;
  liveBundle: AgentBundle | null;
  /**
   * AS4: the test of the Get it live list's item 6, for the version the list reads (the latest,
   * a draft included): the test run of that version is what the trial asks for.
   */
  listed?: boolean;
  /** The activation check (or the list) reloads, sees the run and polls it. */
  onStarted(): void;
}) {
  const workflows = liveBundle?.workflows ?? [];
  const [workflow, setWorkflow] = useState(workflows[0]?.slug ?? "");
  // Blank means `{}` (the placeholder): a prefilled `{}` left an extra brace when `{…}` was typed.
  const [payload, setPayload] = useState("");
  const [source, setSource] = useState<PayloadSource>("manual");
  const [started, setStarted] = useState<string | null>(null);
  const parsed = parsePayload(payload);
  const action = useAction();
  const catalog = useApi(apiRoutes.opsEventCatalog, { life: "catalog" });
  const chosen = workflows.find((w) => w.slug === workflow)?.workflow ?? null;
  const eventType = triggerEventType(chosen);
  const sample = chosen && catalog.data ? samplePayload(chosen, catalog.data.events) : undefined;
  // A client agent test-runs on its own client's data: its recent events are that client's.
  const recent = useRecentEvents(agent.tenantId, eventType);

  function choose(next: PayloadSource) {
    setSource(next);
    const filled = payloadFor(next, sample, recent.data?.events ?? []);
    if (filled !== null) setPayload(filled);
  }

  if (!live || !liveBundle) {
    return (
      <p className="mt-4 text-sm text-ink-muted">
        Publish a version, then test-run it here: activation needs one passing test run of the live
        version on this client.
      </p>
    );
  }
  if (workflows.length === 0) {
    return (
      <p className="mt-4 text-sm text-ink-muted">v{live.version} has no workflows to test-run.</p>
    );
  }

  async function start() {
    if (!live || !parsed.ok) return;
    const res = await action.call(apiRoutes.opsTestRun, {
      params: { id: agent.id, vid: live.id },
      body: { workflow, payload: parsed.value },
    });
    if (res.ok) {
      setStarted(res.data.runId);
      onStarted();
    }
  }

  return (
    <div
      className={listed ? "mt-2 flex flex-col" : "mt-5 border-t border-line pt-4"}
      data-testid="agent-test-run"
    >
      <p className="mb-3 text-sm text-ink-muted">
        {listed
          ? `Test run of v${live.version}${live.status === "draft" ? " (draft)" : ""} on this client's data.`
          : `Test run of the live version v${live.version} on this client's data.`}{" "}
        It never changes the client's tools: what it would do is recorded as proposed.
      </p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-[220px_1fr] md:items-end">
        <Field label="Workflow">
          <Select
            data-testid="agent-test-run-workflow-select"
            value={workflow}
            onChange={(e) => {
              setWorkflow(e.target.value);
              // Another workflow's trigger: its own sample and events.
              setSource("manual");
              setPayload("");
            }}
          >
            {workflows.map((w) => (
              <option key={w.slug} value={w.slug}>
                {w.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Input from">
          <PayloadSourceSelect
            testId="agent-test-run-source"
            value={source}
            hasSample={sample !== undefined}
            eventType={eventType}
            recent={recent}
            onChange={choose}
          />
        </Field>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-[1fr_auto] md:items-end">
        <Field
          label="Input (JSON)"
          error={parsed.ok ? undefined : "The input must be JSON, e.g. {}."}
        >
          <TextArea
            {...JSON_INPUT_PROPS}
            data-testid="agent-test-run-payload-input"
            invalid={!parsed.ok}
            className="font-mono text-sm"
            rows={source === "manual" ? 2 : 6}
            value={payload}
            onChange={(e) => {
              setPayload(e.target.value);
              // Edited by hand, it is no longer the sample or the event as emitted.
              setSource("manual");
            }}
          />
        </Field>
        <Button
          data-testid="agent-test-run-start"
          disabled={action.busy || !workflow || !parsed.ok}
          onClick={start}
        >
          {action.busy ? "Starting…" : `Test-run v${live.version}`}
        </Button>
      </div>
      {started ? (
        <p className="mt-3 text-sm text-ink" data-testid="agent-test-run-started">
          Started.{" "}
          <Link to={`/ops/runs/${started}`} className="ui-link text-link underline">
            Open the run
          </Link>
          . {listed ? "The list updates when it finishes." : "Activation updates when it finishes."}
        </p>
      ) : null}
      {action.error ? (
        <div className="mt-3">
          <Notice tone="warning">{errorText(action.error)}</Notice>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Connector names by id ("qbo" → "QuickBooks Online"), from the agent's builder catalog: what the
 * operator reads instead of connector ids.
 */
// DECISION (1.5, the lead's call on the per-screen gate): the names stay on the builder catalog,
// which the Workflow tab needs whole, so the move to that tab finds it in the store. A catalog's
// life keeps it fresh for five minutes; the agent page asks it beside the agent on the Overview.
export function useConnectorNames(
  agentId: string,
  /** The manifests' names the agent brought (`names.connectors` on its detail), used first. */
  known?: Readonly<Record<string, string>> | undefined,
): (id: string) => string {
  const catalog = useApi(apiRoutes.opsBuilderCatalog, { params: { id: agentId }, life: "catalog" });
  return (id: string) => {
    const [connector, site] = id.split(":");
    // QA (2026-11-22): the builder's catalog still loading (or failed) read "Qbo" here; the
    // agent's own names come first, and the id in capitals only for a connector none names.
    const name =
      (connector ? known?.[connector] : undefined) ??
      catalog.data?.connectors.find((c) => c.id === connector)?.name ??
      (connector ? connector.charAt(0).toUpperCase() + connector.slice(1) : id);
    return site ? `${name} · ${site}` : name;
  };
}

const CONNECTION_STATUS: Record<string, string> = {
  connected: "connected",
  active: "connected",
  error: "needs attention",
  disconnected: "disconnected",
  pending: "not finished",
};

function ServiceForm({
  agent,
  connections,
  names,
  required,
  onSaved,
}: {
  agent: AgentSummary;
  connections: readonly Connection[];
  names(id: string): string;
  required: readonly string[];
  onSaved(): void;
}) {
  const [serviceName, setServiceName] = useState(agent.serviceName ?? "");
  const [serviceDescription, setServiceDescription] = useState(agent.serviceDescription ?? "");
  const [approver, setApprover] = useState<"" | "client_admin" | "operator">(
    agent.approver === "client_admin" || agent.approver === "operator" ? agent.approver : "",
  );
  const [bindings, setBindings] = useState<Record<string, string>>(agent.bindings);
  const [saved, setSaved] = useState(false);
  const action = useAction();
  // Connections told apart by a site (website logins) bind by `<connector>:<site>`, one row each
  // (docs/plan.md §1.26 "Binding browser sites"); every other connector binds by its id.
  const keyOf = (x: Connection) =>
    typeof x.config.site === "string" ? `${x.connector}:${x.config.site}` : x.connector;
  const connectors = [
    ...new Set([
      ...required.flatMap((c) => {
        const sited = connections.filter((x) => x.connector === c && keyOf(x) !== c);
        return sited.length > 0 ? sited.map(keyOf) : [c];
      }),
      ...Object.keys(agent.bindings),
    ]),
  ].sort();

  async function save() {
    setSaved(false);
    const res = await action.call(apiRoutes.opsOperation, {
      params: { id: agent.id },
      body: {
        serviceName: serviceName.trim() || null,
        serviceDescription: serviceDescription.trim() || null,
        approver: approver || null,
        bindings: Object.fromEntries(Object.entries(bindings).filter(([, id]) => id)),
      },
    });
    if (res.ok) {
      setSaved(true);
      notifyAgentsChanged();
      onSaved();
    }
  }

  return (
    <Card className="p-5" testId="agent-operation">
      <SectionLabel>Service and connections</SectionLabel>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Service name" hint="What the client sees in the portal.">
          <TextInput
            data-testid="agent-operation-service-name-input"
            value={serviceName}
            onChange={(e) => setServiceName(e.target.value)}
          />
        </Field>
        <Field label="Approver" hint="Who approves its steps unless a step names someone.">
          <Select
            data-testid="agent-operation-approver-select"
            value={approver}
            onChange={(e) => setApprover(e.target.value as typeof approver)}
          >
            {APPROVERS.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Service description"
          className="md:col-span-2"
          hint="What it does, in plain language, for the portal."
        >
          <TextArea
            data-testid="agent-operation-service-description-input"
            rows={2}
            value={serviceDescription}
            onChange={(e) => setServiceDescription(e.target.value)}
          />
        </Field>
      </div>

      <div className="mt-5">
        <p className="mb-2 text-sm font-medium text-ink">Connections it works in</p>
        {connectors.length === 0 ? (
          <p className="text-sm text-ink-muted">Its live version needs no connections.</p>
        ) : (
          <div className="flex flex-col gap-2">
            {connectors.map((c) => {
              // Agent setup AS2: only connections an agent can work in are offered; one that is
              // disconnected (or still waiting for its sign-in) shows only while it is the
              // saved binding, marked with its status, so it can be changed.
              const options = connections.filter(
                (x) => keyOf(x) === c && (usableConnection(x) || agent.bindings[c] === x.id),
              );
              return (
                <div
                  key={c}
                  className="grid grid-cols-1 items-center gap-2 md:grid-cols-[220px_1fr]"
                >
                  <span className="flex items-center gap-2 text-base text-ink">
                    {names(c)}
                    {required.includes(c.split(":")[0] ?? c) ? (
                      <Badge tone="neutral">Needed</Badge>
                    ) : null}
                  </span>
                  <Select
                    data-testid={`agent-operation-binding-${c}-select`}
                    value={bindings[c] ?? ""}
                    onChange={(e) => setBindings((b) => ({ ...b, [c]: e.target.value }))}
                  >
                    <option value="">
                      {options.length
                        ? "Not bound"
                        : connections.some((x) => keyOf(x) === c)
                          ? "Not connected: the client connects it"
                          : "This client has no such connection yet"}
                    </option>
                    {options.map((o) => (
                      <option key={o.id} value={o.id}>
                        {connectionAccountName(o.config) ?? names(c)} ·{" "}
                        {CONNECTION_STATUS[o.status] ?? o.status}
                      </option>
                    ))}
                  </Select>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {saved ? (
        <div className="mt-4">
          <Notice tone="positive" testId="agent-operation-saved">
            Saved.
          </Notice>
        </div>
      ) : null}
      {action.error ? (
        <div className="mt-4">
          <Notice tone="warning" testId="agent-operation-save-error">
            {errorText(action.error)}
          </Notice>
        </div>
      ) : null}
      <div className="mt-4 flex justify-end">
        <Button
          variant="primary"
          data-testid="agent-operation-save"
          disabled={action.busy}
          onClick={save}
        >
          {action.busy ? "Saving…" : "Save"}
        </Button>
      </div>
    </Card>
  );
}
