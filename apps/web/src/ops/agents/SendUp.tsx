// Environments, sending up (docs/environments-plan.md §6): the agent page's "Send up". It shows the
// group the export takes (the agent and the agents it hands off to), live or newest drafts, the link
// to give the other environment (valid for 15 minutes), and the file to download. It opens in a side
// sheet, as Turn on in the Sandbox does: in the More panel it was cut off (staging, 2026-12-03).
import { useState } from "react";
import { z } from "zod";
import { type AgentSummary, apiRoutes } from "../../api/routes";
import { Button, CopyButton } from "../../ui/primitives";
import { SideSheet } from "../../ui/sheet";
import { errorText, Notice, plural, useAction } from "./ui";

// The route answers loosely (the same path gives the whole file with inline=1), so the link
// answer is read here.
const Sent = z.object({
  downloadUrl: z.string(),
  agents: z.array(z.object({ agentId: z.string(), name: z.string() })),
  warnings: z.array(z.string()),
});
type Sent = z.infer<typeof Sent>;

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
              Takes this agent and the agents it hands work to, to bring in on the other Mezonas. It
              lands there as drafts.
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
