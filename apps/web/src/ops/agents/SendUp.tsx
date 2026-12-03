// Environments, sending up (docs/environments-plan.md §6): the agent page's "Send up". It shows the
// group the export takes (the agent and the agents it hands off to), live or newest drafts, the link
// to give the other environment (valid for 15 minutes), and the file to download.
import { useEffect, useState } from "react";
import { type AgentSummary, apiRoutes } from "../../api/routes";
import { Button, CopyButton } from "../../ui/primitives";
import { errorText, Notice, plural, useAction } from "./ui";

interface Sent {
  fileId: string;
  downloadUrl: string;
  expiresAt: string;
  agents: { agentId: string; slug: string; name: string; versionId: string }[];
  warnings: string[];
}

export function SendUp({ agent }: { agent: AgentSummary }) {
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState(false);
  const [sent, setSent] = useState<Sent | null>(null);
  const action = useAction();
  const download = useAction();
  const { call } = action;

  useEffect(() => {
    if (!open) return;
    let live = true;
    setSent(null);
    void call(apiRoutes.opsAgentExport, {
      params: { id: agent.id },
      query: drafts ? { drafts: "1" } : {},
    }).then((res) => {
      if (live && res.ok) setSent(res.data as unknown as Sent);
    });
    return () => {
      live = false;
    };
  }, [open, drafts, agent.id, call]);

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
    URL.revokeObjectURL(url);
  }

  if (!open) {
    return (
      <Button variant="ghost" size="sm" data-testid="agent-send-up" onClick={() => setOpen(true)}>
        Send up
      </Button>
    );
  }
  return (
    <div className="ds-card flex w-80 flex-col gap-3 p-4 text-left" data-testid="send-up-panel">
      <p className="text-sm text-ink-muted">
        Takes this agent and the agents it hands work to, to bring in on the other Mezonas. It lands
        there as drafts.
      </p>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant={drafts ? "secondary" : "primary"}
          data-testid="send-up-live"
          onClick={() => setDrafts(false)}
        >
          Live versions
        </Button>
        <Button
          size="sm"
          variant={drafts ? "primary" : "secondary"}
          data-testid="send-up-drafts"
          onClick={() => setDrafts(true)}
        >
          Newest drafts
        </Button>
      </div>
      {action.error ? (
        <Notice tone="warning" testId="send-up-error">
          {errorText(action.error)}
        </Notice>
      ) : null}
      {action.busy && !sent ? <p className="text-sm text-ink-muted">Getting the file…</p> : null}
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
              Left blank in the file: {sent.warnings.join(", ")}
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
          {download.error ? <Notice tone="warning">{errorText(download.error)}</Notice> : null}
        </>
      ) : null}
      <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
        Close
      </Button>
    </div>
  );
}
