// Environments, sending up (docs/environments-plan.md §6): "Bring in agents". Paste the other
// environment's link or upload its file, pick the client (or templates), and submit. A refusal
// changes nothing and is shown in words. Conflicts show the merge view's rows (production's value
// and the file's side by side) with a choice each; resubmitting sends the choices. What landed is
// listed per agent, with approvals set back and what the draft loosens, and the drafts publish
// together after a confirm. On staging, with the production link set up, "Pull from production"
// takes a production agent by its id into its client's stand-in (docs/environment-link-plan.md).
import type { Resolution } from "@countersign/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import { isApiError } from "../../api/client";
import { apiRoutes } from "../../api/routes";
import { useApi } from "../../api/useApi";
import { Page } from "../../ui/page";
import { Badge, Button, Card, PageHeader } from "../../ui/primitives";
import { ConflictRow } from "../merge/MergeScreen";
import type { Side } from "../merge/model";
import { OPS_PATHS } from "../paths";
import { errorDetails, errorText, Field, Notice, plural, Select, useAction } from "./ui";

// Send to production (./SendUp.tsx) answers as this import does, and shows its answer with the
// pieces below: the refusals, the conflicts with a choice each, and what landed.
export type ImportResult = import("../../api/client").ResponseOf<typeof apiRoutes.opsAgentImport>;
type Result = ImportResult;
export type Landing = Result["agents"][number];
export type Refusal = {
  code: string;
  agent?: string;
  workflow?: string;
  at?: string;
  message: string;
  /** Names the server added so the screen needn't show slugs and step ids. */
  agentName?: string;
  workflowName?: string;
  stepName?: string;
};

/** "Put them in": the one choice that isn't a client. */
const TEMPLATES = "templates";

// What was set back, in words (core's ApprovalResetWhat), and why (its `reason`).
const SET_BACK: Record<string, string> = {
  approval: "Approval on this step",
  contact_first_message: "Approval on the first message to a contact",
  contact_later_messages: "Approval on later messages to a contact",
  mode: "How the agent runs",
  record_grants: "The records it may read or change",
  can_command: "The other agents it may ask",
  email_intake: "Who may start it by email",
  approver: "Its default approver",
  kind: "Whether it is a platform agent",
  person_on_reject: "What a turn-down does",
  person_if_no_answer: "What happens when nobody answers",
};
/** Where the agents landed, in words: this environment, or production (Send to production). */
type Place = "here" | "in production";

const WHY: Record<string, (place: Place) => string> = {
  looser_than_live: (place) => `the file loosened it, so it stays as it is live ${place}`,
  new_step: (place) => `a new step ${place}, so it starts with approval on`,
};

// Production's value is "ours" (what is live here); the file's is "theirs".
const NAMES: Record<Side | "base", string> = {
  base: "As last pulled",
  ours: "Here",
  theirs: "The file",
};

const LANDED: Record<Landing["landed"], string> = {
  merged: "Merged into the agent here",
  new: "New agent",
  unchanged: "No change",
};

/** Where a refusal points: the agent's name, then the workflow and step it names. */
function refusalPlace(r: Refusal): string {
  return [
    r.agentName ?? r.agent,
    r.workflowName ?? r.workflow,
    r.stepName ? `step ${r.stepName}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Errors the screen already shows as refusals or as the conflicts card. */
export const isHandled = (e: unknown) =>
  isApiError(e) && (e.code === "import_refused" || e.code === "import_conflicts");

/** The choices made so far, by agent slug, then by the conflict's path. */
export type Picked = Record<string, Record<string, Resolution>>;

/** The import's refusals or conflicts from its error, for the screen to show. */
export function importProblems(e: unknown): {
  refusals: Refusal[] | null;
  conflicts: Landing[] | null;
} {
  const details = errorDetails(e) as { refusals?: Refusal[]; agents?: Landing[] } | undefined;
  return {
    refusals: isApiError(e) && e.code === "import_refused" ? (details?.refusals ?? []) : null,
    conflicts: isApiError(e) && e.code === "import_conflicts" ? (details?.agents ?? []) : null,
  };
}

/** The choices as the import takes them back. */
export const resolutionsOf = (picked: Picked) =>
  Object.fromEntries(Object.entries(picked).map(([slug, byPath]) => [slug, Object.values(byPath)]));

/** Conflicts not yet chosen. */
export const waitingOn = (conflicts: Landing[] | null, picked: Picked) =>
  (conflicts ?? []).reduce(
    (n, a) => n + a.conflicts.filter((c) => !picked[a.slug]?.[c.path]).length,
    0,
  );

/** Each agent's conflicts, production's value and the file's side by side, a choice each. */
export function ConflictRows({
  conflicts,
  picked,
  onPicked,
  names = NAMES,
}: {
  conflicts: Landing[];
  picked: Picked;
  onPicked: (next: (p: Picked) => Picked) => void;
  /** What each side is called; the Bring in screen's by default. */
  names?: Record<Side | "base", string>;
}) {
  return (
    <>
      {conflicts.map((a) => (
        <section key={a.slug}>
          <h2 className="eyebrow text-ink-muted">{a.name}</h2>
          <ul className="divide-y divide-line">
            {a.conflicts.map((c, i) => (
              <ConflictRow
                key={c.path}
                conflict={c}
                index={i}
                labels={a.labels}
                names={names}
                picked={picked[a.slug]?.[c.path]}
                focused={false}
                onPick={(r) =>
                  onPicked((p) => {
                    const mine = { ...(p[a.slug] ?? {}) };
                    if (r) mine[c.path] = r;
                    else delete mine[c.path];
                    return { ...p, [a.slug]: mine };
                  })
                }
              />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

export function Refusals({ refusals, testId }: { refusals: Refusal[]; testId: string }) {
  return (
    <Notice tone="warning" testId={testId}>
      <p className="font-medium">
        Refused, and nothing was changed. {plural(refusals.length, "problem")}:
      </p>
      <ul className="mt-2 list-disc pl-5">
        {refusals.map((r) => (
          <li key={`${r.code}-${r.agent}-${r.at}-${r.message}`}>
            {refusalPlace(r) ? <strong>{refusalPlace(r)}: </strong> : null}
            {r.message}
          </li>
        ))}
      </ul>
    </Notice>
  );
}

/** One approval set back: where, what, and why, in words. */
function approvalText(
  p: Landing["approvals"][number],
  labels: Record<string, string>,
  place: Place,
): string {
  const where = [
    p.workflow ? (labels[`workflow:${p.workflow}`] ?? p.workflow) : null,
    p.at && labels[`step:${p.at}`] ? labels[`step:${p.at}`] : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const what = SET_BACK[p.what] ?? "A setting";
  const why = WHY[p.reason]?.(place) ?? `kept as it is ${place}`;
  return `${where ? `${where}: ` : ""}${what}, ${why}.`;
}

export function BringInScreen() {
  const clients = useApi(apiRoutes.opsClients, { query: { view: "names" } });
  const [link, setLink] = useState("");
  const [file, setFile] = useState<{ name: string; json: unknown } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [picked, setPicked] = useState<Picked>({});
  const [conflicts, setConflicts] = useState<Landing[] | null>(null);
  const [refusals, setRefusals] = useState<Refusal[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [published, setPublished] = useState<number | null>(null);
  const action = useAction();
  const publish = useAction();

  async function readFile(f: File | undefined) {
    setFileError(null);
    setFile(null);
    if (!f) return;
    try {
      setFile({ name: f.name, json: JSON.parse(await f.text()) });
    } catch {
      setFileError("That file isn't a Mezonas send-up file.");
    }
  }

  async function submit(withChoices: boolean) {
    setRefusals(null);
    setResult(null);
    setPublished(null);
    setConfirming(false);
    publish.clear();
    if (!withChoices) setPicked({});
    const resolutions = withChoices ? resolutionsOf(picked) : undefined;
    const res = await action.call(apiRoutes.opsAgentImport, {
      body: {
        ...(file ? { file: file.json } : { url: link.trim() }),
        ...(target && target !== TEMPLATES ? { clientId: target } : {}),
        ...(resolutions ? { resolutions } : {}),
      },
    });
    if (res.ok) {
      setConflicts(null);
      setResult(res.data);
      return;
    }
    const problems = importProblems(res.error);
    if (problems.refusals) setRefusals(problems.refusals);
    if (problems.conflicts) setConflicts(problems.conflicts);
  }

  const drafts = (result?.agents ?? []).filter((a) => a.version && a.agentId);
  async function publishAll() {
    const versions = drafts.map((a) => ({
      agentId: a.agentId as string,
      versionId: (a.version as { id: string }).id,
    }));
    const res = await publish.call(apiRoutes.opsAgentImportPublish, { body: { versions } });
    setConfirming(false);
    if (res.ok) setPublished(res.data.versions.length);
  }

  const publishDetails = errorDetails(publish.error) as { refusals?: Refusal[] } | undefined;
  const publishRefusals =
    isApiError(publish.error) && publish.error.code === "import_refused"
      ? (publishDetails?.refusals ?? [])
      : null;
  const ready = (file !== null || link.trim() !== "") && target !== "" && !action.busy;
  const waiting = waitingOn(conflicts, picked);

  return (
    <Page width="narrow" testId="bring-in">
      <PageHeader
        title="Bring in agents"
        subtitle="Take agents sent up from the other Mezonas. They land here as drafts; nothing goes live until you publish."
      />
      <Card>
        <div className="flex flex-col gap-4 p-4">
          <Field label="Link from the other Mezonas">
            <input
              className="ds-input"
              data-testid="bring-in-link"
              value={link}
              disabled={file !== null}
              placeholder="https://…"
              onChange={(e) => setLink(e.target.value)}
            />
          </Field>
          <Field label="Or the file" {...(fileError ? { error: fileError } : {})}>
            <input
              type="file"
              accept="application/json,.json"
              data-testid="bring-in-file"
              onChange={(e) => void readFile(e.target.files?.[0])}
            />
          </Field>
          <Field label="Put them in">
            <Select
              data-testid="bring-in-client"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">Choose…</option>
              <option value={TEMPLATES}>Templates (no client)</option>
              {(clients.data?.clients ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <div>
            <Button
              variant="primary"
              data-testid="bring-in-submit"
              disabled={!ready || conflicts !== null}
              onClick={() => submit(false)}
            >
              {action.busy && !conflicts ? "Bringing in…" : "Bring in"}
            </Button>
          </div>
        </div>
      </Card>

      {refusals ? (
        <Refusals refusals={refusals} testId="bring-in-refused" />
      ) : action.error && !conflicts ? (
        <Notice tone="warning" testId="bring-in-error">
          {errorText(action.error)}
        </Notice>
      ) : null}

      {conflicts ? (
        <Card>
          <div className="flex flex-col gap-4 p-4" data-testid="bring-in-conflicts">
            <p className="text-sm">
              The same setting was changed here and in the file. Choose which to keep. Nothing has
              changed yet.
            </p>
            <ConflictRows conflicts={conflicts} picked={picked} onPicked={setPicked} />
            {action.error && !refusals && !isHandled(action.error) ? (
              <Notice tone="warning" testId="bring-in-error">
                {errorText(action.error)}
              </Notice>
            ) : null}
            <div className="flex items-center gap-3">
              <Button
                variant="primary"
                data-testid="bring-in-resolve"
                disabled={waiting > 0 || action.busy}
                onClick={() => submit(true)}
              >
                {action.busy ? "Bringing in…" : "Bring in with these choices"}
              </Button>
              {waiting > 0 ? (
                <Badge tone="warning">{plural(waiting, "choice")} waiting on you</Badge>
              ) : null}
            </div>
          </div>
        </Card>
      ) : null}

      {result ? <Landed result={result} /> : null}

      {result && drafts.length > 0 ? (
        published !== null ? (
          <Notice tone="positive" testId="bring-in-published">
            {plural(published, "agent")} published together, each as its own new version.
          </Notice>
        ) : (
          <div className="flex flex-col gap-2">
            {publish.error && !publishRefusals ? (
              <Notice tone="warning" testId="bring-in-publish-error">
                {isApiError(publish.error) && publish.error.code === "reimport"
                  ? "Production changed since this was brought in: bring it in again."
                  : errorText(publish.error)}
              </Notice>
            ) : null}
            {publishRefusals ? (
              <Refusals refusals={publishRefusals} testId="bring-in-publish-refused" />
            ) : null}
            <div className="flex items-center gap-3">
              {confirming ? (
                <Button
                  variant="primary"
                  data-testid="bring-in-publish-confirm"
                  disabled={publish.busy}
                  onClick={publishAll}
                >
                  {publish.busy ? "Publishing…" : `Publish ${plural(drafts.length, "draft")}?`}
                </Button>
              ) : (
                <Button
                  variant="primary"
                  data-testid="bring-in-publish"
                  onClick={() => setConfirming(true)}
                >
                  Publish together
                </Button>
              )}
              {confirming ? (
                <Button variant="ghost" onClick={() => setConfirming(false)}>
                  Not yet
                </Button>
              ) : null}
            </div>
          </div>
        )
      ) : null}

      <PullFromProduction />
    </Page>
  );
}

type Pulled = import("../../api/client").ResponseOf<typeof apiRoutes.opsAgentPull>;

/**
 * Whether the production link is there: on staging once it is set up. On production itself the
 * link isn't one (`details.where`), and the card isn't shown.
 */
export function linkState(clients: {
  data?: unknown;
  error: unknown;
  loading: boolean;
}): "on" | "off" | "here" | "loading" | "failed" {
  if (clients.data) return "on";
  if (clients.loading) return "loading";
  if (isApiError(clients.error) && clients.error.code === "link_off") {
    const where = (errorDetails(clients.error) as { where?: string } | undefined)?.where;
    return where === "production" ? "here" : "off";
  }
  return "failed";
}

/**
 * The production link's pull (docs/environment-link-plan.md): a production agent, by its id, into
 * that client's stand-in here, as the file pull does. Production changes nothing but its audit row.
 */
// DECISION: on the Bring in screen, where a first pull can start before the stand-in exists; by
// the agent's id only (the link lists clients, not their agents).
function PullFromProduction() {
  const clients = useApi(apiRoutes.opsProductionClients, {});
  const state = linkState(clients);
  const [id, setId] = useState("");
  const [pulled, setPulled] = useState<Pulled | null>(null);
  const action = useAction();

  async function pull(force: boolean) {
    setPulled(null);
    const res = await action.call(apiRoutes.opsAgentPull, {
      body: { productionAgentId: id.trim(), ...(force ? { force: true } : {}) },
    });
    if (res.ok) setPulled(res.data);
  }

  if (state === "here" || state === "loading") return null;
  const unsent = isApiError(action.error) && action.error.code === "unsent_changes";
  const refusals = importProblems(action.error).refusals;
  return (
    <Card>
      <div className="flex flex-col gap-3 p-4" data-testid="pull-from-production">
        <h2 className="font-medium">Pull from production</h2>
        {state === "off" ? (
          <p className="text-sm text-ink-muted" data-testid="pull-link-off">
            The production link isn't set up. Export the agent on production and paste its link
            above.
          </p>
        ) : state === "failed" ? (
          <Notice tone="warning">{errorText(clients.error)}</Notice>
        ) : (
          <>
            <p className="text-sm text-ink-muted">
              Takes a production agent and the agents it hands work to into that client's stand-in
              here. Production doesn't change.
            </p>
            <Field label="Production agent's id">
              <input
                className="ds-input"
                data-testid="pull-agent-id"
                value={id}
                onChange={(e) => setId(e.target.value)}
              />
            </Field>
            <div>
              <Button
                variant="primary"
                data-testid="pull-submit"
                disabled={id.trim() === "" || action.busy}
                onClick={() => pull(false)}
              >
                {action.busy ? "Pulling…" : "Pull from production"}
              </Button>
            </div>
            {refusals ? (
              <Refusals refusals={refusals} testId="pull-refused" />
            ) : action.error ? (
              <Notice tone="warning" testId="pull-error">
                <p>{errorText(action.error)}</p>
                {unsent ? (
                  <div className="mt-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      data-testid="pull-force"
                      disabled={action.busy}
                      onClick={() => pull(true)}
                    >
                      Replace the stand-in's changes
                    </Button>
                  </div>
                ) : null}
              </Notice>
            ) : null}
            {pulled ? (
              <Notice tone="positive" testId="pull-done">
                <p>
                  {plural(pulled.agents.length, "agent")} pulled into{" "}
                  <Link to={OPS_PATHS.client(pulled.client.id)} className="text-slate">
                    {pulled.client.name}
                  </Link>
                  .
                </p>
                <ul className="mt-2 list-disc pl-5">
                  {pulled.agents.map((a) => (
                    <li key={a.slug}>
                      {a.name}:{" "}
                      {a.published
                        ? "published"
                        : `a draft${a.notPublished ? `, ${a.notPublished}` : ""}`}
                    </li>
                  ))}
                </ul>
                {pulled.notes.map((n) => (
                  <p key={n} className="mt-2">
                    {n}
                  </p>
                ))}
              </Notice>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}

/** What landed, per agent. `elsewhere`: it landed on production, so there is nothing here to open. */
export function Landed({ result, elsewhere = false }: { result: Result; elsewhere?: boolean }) {
  const place: Place = elsewhere ? "in production" : "here";
  return (
    <div className="flex flex-col gap-3" data-testid="bring-in-landed">
      {result.agents.map((a) => (
        <Card key={a.slug}>
          <div className="flex flex-col gap-2 p-4" data-testid={`bring-in-agent-${a.slug}`}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">{a.name}</p>
              <Badge tone={a.landed === "unchanged" ? "neutral" : "positive"}>
                {a.landed === "merged" ? `Merged into the agent ${place}` : LANDED[a.landed]}
              </Badge>
              {a.version ? (
                <span className="text-sm text-ink-muted">draft v{a.version.version}</span>
              ) : null}
              {!elsewhere && a.agentId && (result.clientId || a.kind === "template") ? (
                <Link
                  to={
                    a.kind === "template"
                      ? `/ops/templates/${a.slug}`
                      : `/ops/clients/${result.clientId}/agents/${a.slug}`
                  }
                  className="text-sm text-slate"
                >
                  Open
                </Link>
              ) : null}
            </div>
            {a.approvals.length > 0 ? (
              <div data-testid={`bring-in-approvals-${a.slug}`}>
                <p className="text-sm font-medium">Approvals kept as they are {place}</p>
                <ul className="list-disc pl-5 text-sm">
                  {a.approvals.map((p) => (
                    <li key={`${p.workflow}-${p.at}-${p.what}`}>
                      {approvalText(p, a.labels, place)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {a.widenings.length > 0 ? (
              <div data-testid={`bring-in-widenings-${a.slug}`}>
                <p className="text-sm font-medium">What this draft loosens</p>
                <ul className="list-disc pl-5 text-sm">
                  {a.widenings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        </Card>
      ))}
    </div>
  );
}
