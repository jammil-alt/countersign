// Environments, sending up (docs/environments-plan.md §6): the agent page's "Send up". It shows the
// group the export takes (the agent and the agents it hands off to), live or newest drafts, and
// two ways to send it. "Send to production" (docs/environment-link-plan.md), on staging once the
// production link is set up: pick a production client and the agents land there as drafts, the
// answer shown as Bring in shows it (what landed, the conflicts with a choice each, the
// refusals); a client agent only. "Download the file": the link to give the other environment
// (valid for 15 minutes) and the file. It opens in a side sheet, as Turn on in the Sandbox does: in
// the More panel it was cut off (staging, 2026-12-03).
import { useState } from "react";
import { z } from "zod";
import { type AgentSummary, apiRoutes } from "../../api/routes";
import { useApi } from "../../api/useApi";
import { Badge, Button, CopyButton } from "../../ui/primitives";
import { SideSheet } from "../../ui/sheet";
import {
  ConflictRows,
  type ImportResult,
  importProblems,
  isHandled,
  Landed,
  type Landing,
  linkState,
  type Picked,
  type Refusal,
  Refusals,
  resolutionsOf,
  waitingOn,
} from "./BringIn";
import { errorText, Field, Notice, plural, Select, useAction } from "./ui";

// The route answers loosely (the same path gives the whole file with inline=1), so the link
// answer is read here.
const Sent = z.object({
  downloadUrl: z.string(),
  agents: z.array(z.object({ agentId: z.string(), name: z.string() })),
  warnings: z.array(z.string()),
});
type Sent = z.infer<typeof Sent>;

/** In a conflict, production's live value is "ours" there; this agent's is "theirs". */
const SIDES = { base: "As last pulled", ours: "Production", theirs: "This agent" } as const;

export function SendUp({ agent }: { agent: AgentSummary }) {
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const action = useAction();
  const download = useAction();
  const { call } = action;

  // Each export stores a file and writes an audit row, so it is made only on the button.
  async function make() {
    setSent(null);
    const res = await call(apiRoutes.opsAgentExport, {
      params: { id: agent.id },
      query: drafts ? { drafts: "1" } : {},
    });
    if (!res.ok) return;
    const parsed = Sent.safeParse(res.data);
    if (parsed.success) setSent(parsed.data);
  }

  function choose(next: boolean) {
    setDrafts(next);
    setSent(null);
  }

  async function downloadFile() {
    const res = await download.call(apiRoutes.opsAgentExport, {
      params: { id: agent.id },
      query: drafts ? { drafts: "1", inline: "1" } : { inline: "1" },
    });
    if (!res.ok) return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(res.data)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `mezonas-${agent.slug}.json`;
    a.click();
    // After the click has started the download.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        data-testid="agent-send-up"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Send up
      </Button>
      {open ? (
        <SideSheet title="Send up" onClose={() => setOpen(false)} testId="send-up-panel">
          <div className="flex flex-col gap-3">
            <p className="text-sm text-ink-muted">
              Takes this agent and the agents it hands work to, to the other Mezonas. It lands there
              as drafts.
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={drafts ? "secondary" : "primary"}
                data-testid="send-up-live"
                onClick={() => choose(false)}
              >
                Live versions
              </Button>
              <Button
                size="sm"
                variant={drafts ? "primary" : "secondary"}
                data-testid="send-up-drafts"
                onClick={() => choose(true)}
              >
                Newest drafts
              </Button>
            </div>

            {agent.kind === "client" && !agent.testCopy ? (
              <SendToProduction agent={agent} drafts={drafts} />
            ) : null}

            <h3 className="eyebrow text-ink-muted">Download the file</h3>
            {!sent ? (
              <Button
                variant="primary"
                size="sm"
                data-testid="send-up-make"
                disabled={action.busy}
                onClick={make}
              >
                {action.busy ? "Making the file…" : "Make the send-up file"}
              </Button>
            ) : null}
            {action.error ? (
              <Notice tone="warning" testId="send-up-error">
                {errorText(action.error)}
              </Notice>
            ) : null}
            {sent ? (
              <>
                <p className="text-sm font-medium" data-testid="send-up-group">
                  {plural(sent.agents.length, "agent")} in the file
                </p>
                <ul className="list-disc pl-5 text-sm" data-testid="send-up-agents">
                  {sent.agents.map((a) => (
                    <li key={a.agentId}>{a.name}</li>
                  ))}
                </ul>
                {sent.warnings.length > 0 ? (
                  <Notice tone="neutral" testId="send-up-warnings">
                    {plural(sent.warnings.length, "field")} that look like secrets were left blank
                    in the file.
                  </Notice>
                ) : null}
                <p className="text-sm text-ink-muted">
                  The link works for 15 minutes. Paste it into Bring in agents on the other Mezonas.
                </p>
                <div className="flex flex-wrap gap-2">
                  <CopyButton text={sent.downloadUrl} testId="send-up-copy" label="Copy the link" />
                  <Button
                    size="sm"
                    variant="secondary"
                    data-testid="send-up-download"
                    disabled={download.busy}
                    onClick={downloadFile}
                  >
                    {download.busy ? "Preparing…" : "Download file"}
                  </Button>
                </div>
                {download.error ? (
                  <Notice tone="warning">{errorText(download.error)}</Notice>
                ) : null}
              </>
            ) : null}
          </div>
        </SideSheet>
      ) : null}
    </>
  );
}

/**
 * Send to production: a production client from the list production answers, then the import
 * there. Not shown on production itself; where the link isn't set up, it says so.
 */
function SendToProduction({ agent, drafts }: { agent: AgentSummary; drafts: boolean }) {
  const clients = useApi(apiRoutes.opsProductionClients, {});
  const state = linkState(clients);
  const [target, setTarget] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [refusals, setRefusals] = useState<Refusal[] | null>(null);
  const [conflicts, setConflicts] = useState<Landing[] | null>(null);
  const [picked, setPicked] = useState<Picked>({});
  const action = useAction();

  async function send(withChoices: boolean) {
    setResult(null);
    setRefusals(null);
    if (!withChoices) {
      setPicked({});
      setConflicts(null);
    }
    const res = await action.call(apiRoutes.opsAgentSend, {
      params: { id: agent.id },
      body: {
        clientId: target,
        ...(drafts ? { drafts: true } : {}),
        ...(withChoices ? { resolutions: resolutionsOf(picked) } : {}),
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

  if (state === "here" || state === "loading") return null;
  const waiting = waitingOn(conflicts, picked);
  const landed = (result?.agents ?? []).filter((a) => a.version).length;
  return (
    <section className="flex flex-col gap-3" data-testid="send-to-production">
      <h3 className="eyebrow text-ink-muted">Send to production</h3>
      {state === "off" ? (
        <p className="text-sm text-ink-muted" data-testid="send-production-off">
          The production link isn't set up. Download the file instead.
        </p>
      ) : state === "failed" ? (
        <Notice tone="warning">{errorText(clients.error)}</Notice>
      ) : (
        <>
          <Field label="Production client">
            <Select
              data-testid="send-production-client"
              value={target}
              onChange={(e) => {
                setTarget(e.target.value);
                setConflicts(null);
                setResult(null);
                setRefusals(null);
              }}
            >
              <option value="">Choose…</option>
              {(clients.data?.clients ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          {conflicts === null ? (
            <Button
              variant="primary"
              size="sm"
              data-testid="send-production-submit"
              disabled={target === "" || action.busy}
              onClick={() => send(false)}
            >
              {action.busy ? "Sending…" : "Send to production"}
            </Button>
          ) : null}
          {refusals ? <Refusals refusals={refusals} testId="send-production-refused" /> : null}
          {action.error && !refusals && !isHandled(action.error) ? (
            <Notice tone="warning" testId="send-production-error">
              {errorText(action.error)}
            </Notice>
          ) : null}
          {conflicts ? (
            <div className="flex flex-col gap-3" data-testid="send-production-conflicts">
              <p className="text-sm">
                The same setting was changed in production and here. Choose which to keep. Nothing
                has changed yet.
              </p>
              <ConflictRows
                conflicts={conflicts}
                picked={picked}
                onPicked={setPicked}
                names={SIDES}
              />
              <div className="flex items-center gap-3">
                <Button
                  variant="primary"
                  size="sm"
                  data-testid="send-production-resolve"
                  disabled={waiting > 0 || action.busy}
                  onClick={() => send(true)}
                >
                  {action.busy ? "Sending…" : "Send with these choices"}
                </Button>
                {waiting > 0 ? (
                  <Badge tone="warning">{plural(waiting, "choice")} waiting on you</Badge>
                ) : null}
              </div>
            </div>
          ) : null}
          {result ? (
            <>
              <Notice tone="positive" testId="send-production-done">
                {landed > 0
                  ? `${plural(landed, "draft")} in production. Publish them in production's back office.`
                  : "Nothing changed in production: it already has these versions."}
              </Notice>
              <Landed result={result} elsewhere />
            </>
          ) : null}
        </>
      )}
    </section>
  );
}
