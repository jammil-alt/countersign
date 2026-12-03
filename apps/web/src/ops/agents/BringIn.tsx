// Environments, sending up (docs/environments-plan.md §6): "Bring in agents". Paste the other
// environment's link or upload its file, pick the client (or templates), and submit. A refusal
// changes nothing and is shown in words. Conflicts show the merge view's rows (production's value
// and the file's side by side) with a choice each; resubmitting sends the choices. What landed is
// listed per agent, with approvals set back and what the draft loosens, and the drafts publish
// together after a confirm.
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
import { errorDetails, errorText, Field, Notice, plural, Select, useAction } from "./ui";

type Result = import("../../api/client").ResponseOf<typeof apiRoutes.opsAgentImport>;
type Landing = Result["agents"][number];
type Refusal = { code: string; agent?: string; workflow?: string; at?: string; message: string };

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

/** Where a refusal points: the agent, then the workflow and step it names. */
function refusalPlace(r: Refusal): string {
  return [r.agent, r.workflow, r.at ? `step ${r.at}` : null].filter(Boolean).join(" · ");
}

export function BringInScreen() {
  const clients = useApi(apiRoutes.opsClients, { query: { view: "names" } });
  const [link, setLink] = useState("");
  const [file, setFile] = useState<{ name: string; json: unknown } | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [clientId, setClientId] = useState("");
  const [picked, setPicked] = useState<Record<string, Record<string, Resolution>>>({});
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
    const resolutions = withChoices
      ? Object.fromEntries(
          Object.entries(picked).map(([slug, byPath]) => [slug, Object.values(byPath)]),
        )
      : undefined;
    const res = await action.call(apiRoutes.opsAgentImport, {
      body: {
        ...(file ? { file: file.json } : { url: link.trim() }),
        ...(clientId ? { clientId } : {}),
        ...(resolutions ? { resolutions } : {}),
      },
    });
    if (res.ok) {
      setConflicts(null);
      setResult(res.data);
      return;
    }
    const e = res.error;
    const details = errorDetails(e) as { refusals?: Refusal[]; agents?: Landing[] } | undefined;
    if (isApiError(e) && e.code === "import_refused") setRefusals(details?.refusals ?? []);
    if (isApiError(e) && e.code === "import_conflicts") setConflicts(details?.agents ?? []);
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

  const ready = (file !== null || link.trim() !== "") && !action.busy;
  const waiting = (conflicts ?? []).reduce(
    (n, a) => n + a.conflicts.filter((c) => !picked[a.slug]?.[c.path]).length,
    0,
  );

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
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
            >
              <option value="">Templates</option>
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
        <Notice tone="warning" testId="bring-in-refused">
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
            {conflicts.map((a) => (
              <section key={a.slug}>
                <h2 className="eyebrow text-ink-muted">{a.name}</h2>
                <ul className="divide-y divide-line">
                  {a.conflicts.map((c, i) => (
                    <ConflictRow
                      key={c.path}
                      conflict={c}
                      index={i}
                      labels={{}}
                      names={NAMES}
                      picked={picked[a.slug]?.[c.path]}
                      focused={false}
                      onPick={(r) =>
                        setPicked((p) => {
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
            {publish.error ? (
              <Notice tone="warning" testId="bring-in-publish-error">
                {isApiError(publish.error) && publish.error.code === "reimport"
                  ? "Production changed since this was brought in: bring it in again."
                  : errorText(publish.error)}
              </Notice>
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
    </Page>
  );
}

function Landed({ result }: { result: Result }) {
  return (
    <div className="flex flex-col gap-3" data-testid="bring-in-landed">
      {result.agents.map((a) => (
        <Card key={a.slug}>
          <div className="flex flex-col gap-2 p-4" data-testid={`bring-in-agent-${a.slug}`}>
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-medium">{a.name}</p>
              <Badge tone={a.landed === "unchanged" ? "neutral" : "positive"}>
                {LANDED[a.landed]}
              </Badge>
              {a.version ? (
                <span className="text-sm text-ink-muted">draft v{a.version.version}</span>
              ) : null}
              {a.agentId && result.clientId ? (
                <Link
                  to={`/ops/clients/${result.clientId}/agents/${a.slug}`}
                  className="text-sm text-slate"
                >
                  Open
                </Link>
              ) : null}
            </div>
            {a.approvals.length > 0 ? (
              <div data-testid={`bring-in-approvals-${a.slug}`}>
                <p className="text-sm font-medium">Approvals kept as they are here</p>
                <ul className="list-disc pl-5 text-sm">
                  {a.approvals.map((p) => (
                    <li key={`${p.workflow}-${p.at}-${p.what}`}>
                      {p.what}: {p.reason}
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
