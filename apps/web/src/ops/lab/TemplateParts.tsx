// A template's panels, shared by its own page (the Overview tab) and nowhere else since the lab
// became a gallery: where it runs (its client copies, versions behind, merges to review and
// changes to promote), the panels it adds to the client's agent page, and Copy into a client,
// which forks it into a client as that client's own draft agent. Publishing a template changes no
// client agent: each takes the new version as a reviewed update merge (invariant 11).
import { pickLocalized } from "@countersign/core";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ResponseOf } from "../../api/client";
import { apiRoutes } from "../../api/routes";
import { useApi } from "../../api/useApi";
import { AgentBadge } from "../../ui/badges";
import { Badge, Button, Card, ErrorNotice, Loading, Tag, type Tone } from "../../ui/primitives";
import { StatusChip } from "../../ui/status";
import { AREAS, type AreaId } from "../agents/AreaPart";
import { StartOption } from "../agents/NewAgentParts";
import {
  errorText,
  Field,
  Notice,
  notifyAgentsChanged,
  plural,
  Select,
  useAction,
} from "../agents/ui";
import { TurnOnSheet } from "../flow/TurnOnSheet";
import type { AgentLinkState } from "../screens/AgentPage";

type UsedBy = ResponseOf<typeof apiRoutes.opsUsedBy>["agents"][number];

/** The agent's id travels with links to its page, so the page needn't look it up by slug. */
export function handOver(id: string): AgentLinkState {
  return { agentId: id };
}

// DECISION: a panel still loading after 8 s says so and offers Try again, rather than "Loading…"
// for ever (the owner's review: "Where it runs" never finished). A request that never answers
// (a dropped connection, a Worker past its limit) is the one case useApi can't turn into an error.
const SLOW_MS = 8_000;

/** True once `loading` has lasted `ms`; false again when it stops. */
export function useSlow(loading: boolean, ms = SLOW_MS): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), ms);
    return () => clearTimeout(timer);
  }, [loading, ms]);
  return slow;
}

function usedByChip(u: UsedBy) {
  if (!u.agent.liveVersionId) return <StatusChip state="idle">Not live</StatusChip>;
  if (!u.agent.linked) return <StatusChip state="idle">Detached</StatusChip>;
  if (u.behind > 0) return <StatusChip state="waiting">{u.behind} behind</StatusChip>;
  return <StatusChip state="done">Current</StatusChip>;
}

export function WhereItRuns({ templateId }: { templateId: string }) {
  const res = useApi(apiRoutes.opsUsedBy, { params: { id: templateId } });
  const slow = useSlow(res.loading && !res.data);
  return (
    <Card flush
      title="Where it runs"
      meta={<span className="text-sm text-ink-muted">Lineage</span>}
      testId="lab-used-by"
    >
      {res.error ? (
        <div className="px-6 py-4">
          <ErrorNotice error={res.error} onRetry={res.reload} />
        </div>
      ) : null}
      {!res.data && !res.error ? (
        slow ? (
          <div
            className="flex flex-wrap items-center gap-3 px-6 py-4"
            data-testid="lab-used-by-slow"
          >
            <p className="text-sm text-ink-muted">
              This is taking longer than it should. Your clients' copies are still on their way.
            </p>
            <Button size="sm" variant="ghost" onClick={res.reload}>
              Try again
            </Button>
          </div>
        ) : (
          <div className="px-6">
            <Loading />
          </div>
        )
      ) : null}
      {res.data && res.data.agents.length === 0 ? (
        <p className="px-6 py-5 text-sm text-ink-muted">
          No client has a copy yet. Copy it into a client as that client's own agent.
        </p>
      ) : null}
      {res.data && res.data.agents.length > 0 ? (
        <ul className="flex flex-col divide-y divide-line">
          {res.data.agents.map((u) => (
            <li
              key={u.agent.id}
              className="flex items-start gap-3 px-6 py-4"
              data-testid={`lab-used-by-${u.agent.id}`}
            >
              <AgentBadge name={u.agent.name} seed={u.agent.id} size="sm" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Link
                  to={`/ops/clients/${u.client.id}/agents/${u.agent.slug}`}
                  className="ui-link font-medium text-ink hover:underline"
                >
                  {u.client.name}'s copy · {u.agent.serviceName ?? u.agent.name}
                </Link>
                <span className="text-sm text-ink-muted">
                  {u.baseVersion ? `From v${u.baseVersion}` : "Forked"}
                  {" · "}
                  {u.customizations > 0
                    ? plural(u.customizations, "client change")
                    : "no client changes"}
                  {u.conflicts ? ` · ${plural(u.conflicts, "conflict")} to settle` : ""}
                </span>
                {u.agent.linked && u.behind > 0 && res.data?.templateLiveVersion ? (
                  <Link
                    to={`/ops/agents/${u.agent.id}/merge?mode=update`}
                    className="ui-link text-sm text-link hover:underline"
                    data-testid={`lab-used-by-${u.agent.id}-merge`}
                  >
                    Update it from template v{res.data.templateLiveVersion}
                  </Link>
                ) : null}
                {u.customizations > 0 && u.agent.liveVersionId ? (
                  <Link
                    to={`/ops/agents/${u.agent.id}/merge?mode=promote`}
                    className="ui-link text-sm text-link hover:underline"
                    data-testid={`lab-used-by-${u.agent.id}-promote`}
                  >
                    Promote its changes to the template
                  </Link>
                ) : null}
              </div>
              {usedByChip(u)}
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

export function ClientViewCard({ agentId }: { agentId: string }) {
  const res = useApi(apiRoutes.opsAgentClientView, { params: { id: agentId } });
  return (
    <Card
      title="Client view"
      testId="lab-client-view"
      meta={res.data?.clientView?.panels.length ? <Tag>Custom</Tag> : null}
      
    >
      {res.error ? <ErrorNotice error={res.error} onRetry={res.reload} /> : null}
      {!res.data && !res.error ? <Loading /> : null}
      {res.data ? (
        res.data.clientView && res.data.clientView.panels.length > 0 ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-ink-muted">
              Panels this template adds to the client's agent page. They travel with every fork.
            </p>
            {res.data.clientView.panels.map((p) => {
              const kpis = res.data?.clientView?.kpis ?? [];
              return (
                <div key={p.id} className="rounded-md bg-surface-subtle px-4 py-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <b className="font-medium text-ink">
                      {p.kind === "kpis"
                        ? p.kpis
                            .map((id) => {
                              const k = kpis.find((x) => x.id === id);
                              return k ? pickLocalized(k.label) : id;
                            })
                            .join(", ")
                        : p.report}
                    </b>
                    <span className="text-sm text-ink-muted">
                      {p.kind === "kpis"
                        ? plural(p.kpis.length, "figure")
                        : `${p.pack} · pack report`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-ink-muted">
            {res.data.versionId
              ? "No panels: the client's agent page shows its runs and changes only."
              : "Publish a version to set what the client's agent page shows."}
          </p>
        )
      ) : null}
    </Card>
  );
}

export function AssignForm({
  templateId,
  version,
  onCancel,
}: {
  templateId: string;
  version: number | null;
  onCancel(): void;
}) {
  const clients = useApi(apiRoutes.opsClients, { query: { view: "names" } });
  const [clientId, setClientId] = useState("");
  const [area, setArea] = useState<AreaId | "">("");
  const [then, setThen] = useState<"list" | "builder">("list");
  const action = useAction();
  const navigate = useNavigate();
  // DECISION: the Sandbox stays out of the list, as before: a template reaches it through Turn on
  // in the Sandbox (its own copy there) or its test copy.
  const choices = (clients.data?.clients ?? []).filter((c) => !c.sandbox);
  const chosen = clientId || choices[0]?.id || "";
  const client = choices.find((c) => c.id === chosen);
  const preview = useApi(
    apiRoutes.opsForkPreview,
    chosen ? { params: { id: templateId }, query: { clientId: chosen } } : null,
  );
  const suggested = (preview.data?.area ?? null) as AreaId | null;
  // DECISION: the area is prefilled from the template (its declared area, its pack's or its
  // actions'); where none is found the operator picks one, General included, before copying.
  const chosenArea: AreaId | "" = area || suggested || "";

  async function copy() {
    if (!chosen || !chosenArea) return;
    const res = await action.call(apiRoutes.opsFork, {
      params: { id: templateId },
      body: { clientId: chosen, area: chosenArea },
    });
    if (res.ok) {
      notifyAgentsChanged();
      const base = `/ops/clients/${chosen}/agents/${res.data.agent.slug}`;
      navigate(then === "builder" ? `${base}/revise` : base, {
        state: handOver(res.data.agent.id),
      });
    }
  }

  return (
    <div
      className="ds-card flex w-full max-w-xl flex-col gap-5 p-5 text-left"
      data-testid="lab-assign-form"
    >
      <p className="text-sm text-ink-muted">
        Copies v{version}, the live version. The client gets its own copy; the template doesn't
        change.
      </p>
      {clients.error ? <ErrorNotice error={clients.error} onRetry={clients.reload} /> : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Field label="Client">
          <Select
            data-testid="lab-assign-client-select"
            value={chosen}
            onChange={(e) => setClientId(e.target.value)}
          >
            {choices.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Business area"
          hint={
            suggested && chosenArea === suggested
              ? "From the template. Its area owner watches its runs."
              : "Its area owner watches its runs."
          }
        >
          <Select
            data-testid="lab-assign-area-select"
            value={chosenArea}
            onChange={(e) => setArea(e.target.value as AreaId | "")}
          >
            {chosenArea ? null : <option value="">Pick an area</option>}
            {AREAS.map(([id, words]) => (
              <option key={id} value={id}>
                {id === suggested ? `${words} (from the template)` : words}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="flex flex-col gap-2" data-testid="lab-assign-preview">
        <p className="text-sm font-medium text-ink">What we'll do for you</p>
        {preview.error ? <ErrorNotice error={preview.error} onRetry={preview.reload} /> : null}
        {!preview.data && !preview.error ? <Loading /> : null}
        {preview.data ? (
          <CopyPreview preview={preview.data} clientName={client?.name ?? "the client"} />
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-sm font-medium text-ink">Then</p>
        <StartOption
          selected={then === "list"}
          title="Go to its page"
          text="Use it as the template made it. You can still change its steps later."
          onSelect={() => setThen("list")}
          testId="lab-assign-then-list"
        />
        <StartOption
          selected={then === "builder"}
          title="Work on it with the Builder first"
          text={`Say what ${client?.name ?? "the client"} does differently. The Builder drafts the changes for this client.`}
          onSelect={() => setThen("builder")}
          testId="lab-assign-then-builder"
        />
      </div>

      {action.error ? <Notice tone="warning">{errorText(action.error)}</Notice> : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          data-testid="lab-assign-confirm"
          disabled={action.busy || !chosen || !chosenArea}
          onClick={copy}
        >
          {action.busy ? "Copying…" : client ? `Copy into ${client.name}` : "Copy"}
        </Button>
      </div>
    </div>
  );
}

type ForkPreview = ResponseOf<typeof apiRoutes.opsForkPreview>;

/** "What we'll do for you": each tool it needs and each pack it switches on, in words. */
function CopyPreview({ preview, clientName }: { preview: ForkPreview; clientName: string }) {
  const lines: { key: string; tone: Tone; who: string; words: string }[] = [];
  for (const c of preview.connectors) {
    if (c.will === "link") {
      const account = c.connection?.name ? `: ${c.connection.name}` : "";
      lines.push({
        key: `c-${c.connector}`,
        tone: "positive",
        who: "Done by us",
        words: `Link ${c.name}${account}, the only one connected`,
      });
    } else if (c.will === "pick") {
      lines.push({
        key: `c-${c.connector}`,
        tone: "warning",
        who: "You pick",
        words: `${c.name}: ${c.usable} are connected. You'll pick which one on its page.`,
      });
    } else {
      lines.push({
        key: `c-${c.connector}`,
        tone: "neutral",
        who: `${clientName}'s`,
        words: `${c.name} isn't connected yet. ${clientName} connects it.`,
      });
    }
  }
  for (const p of preview.packs) {
    if (p.will === "switch_on") {
      lines.push({
        key: `p-${p.pack}`,
        tone: "positive",
        who: "Done by us",
        words: `Switch on ${p.name} for ${clientName}`,
      });
    } else if (p.will === "needs_setup") {
      lines.push({
        key: `p-${p.pack}`,
        tone: "warning",
        who: "You set up",
        words: `${p.name} stays off: ${p.reason ?? "it needs setting up first"}`,
      });
    }
  }
  if (lines.length === 0) {
    return <p className="text-sm text-ink-muted">Nothing to link or switch on.</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {lines.map((l) => (
        <li
          key={l.key}
          className="flex items-start gap-3 rounded-md border border-line px-3 py-2"
          data-testid={`lab-assign-preview-${l.key}`}
        >
          <Badge tone={l.tone} className="shrink-0">
            {l.who}
          </Badge>
          <span className="text-sm text-ink">{l.words}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Sandbox inbound (2026-11-27): Turn on in the Sandbox. The Turn on sheet at the Sandbox client:
 * it publishes the version, copies the template there as the Sandbox's own agent (never its test
 * copy, which only test-runs), activates it and starts its trial, so it takes real mail at its own
 * address and test messages, every write waiting for a signature. Then its Workflow tab opens,
 * where the address and Send a test message are. From Try it (`onStarted`), it stays where it is,
 * and Try it in the sheet only closes it.
 */
export function TurnOnInSandbox({
  templateId,
  base,
  workflow,
  onStarted,
}: {
  templateId: string;
  /** The template's page; without it, Try it closes the sheet. */
  base?: string;
  /** The workflow the sheet's Try it opens in the step builder, Try it open (`#try`). */
  workflow?: string;
  /** In place of opening the Sandbox agent's Workflow tab once its trial started. */
  onStarted?(): void;
}) {
  const clients = useApi(apiRoutes.opsClients, { query: { view: "names" } });
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const sandbox = (clients.data?.clients ?? []).find((c) => c.sandbox);
  if (!sandbox) return null;
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        data-testid="lab-turn-on-sandbox"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        Turn on in the Sandbox
      </Button>
      {open ? (
        <TurnOnSheet
          agentId={templateId}
          template
          clients={[{ id: sandbox.id, name: sandbox.name }]}
          clientId={sandbox.id}
          // Staging, 2026-11-28: Try it went to the Versions tab's tests, the page the operator was
          // usually on, with the sheet still open, so nothing seemed to happen. It closes the sheet
          // and opens the step builder with Try it open, where a try is made.
          onTry={() => {
            setOpen(false);
            if (base) navigate(workflow ? `${base}/steps/${workflow}#try` : `${base}/tests`);
          }}
          onStarted={(r) => {
            notifyAgentsChanged();
            if (onStarted) {
              setOpen(false);
              onStarted();
            } else if (r.agentId) navigate(`/ops/agents/${r.agentId}/workflow`);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

/** Copy into a client (agent setup AS2, plan §4.1): a button that opens the copy form under the page's actions. */
export function AssignToClient({ templateId, version }: { templateId: string; version: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        data-testid="lab-assign"
        aria-expanded={open}
        onClick={() => setOpen((x) => !x)}
      >
        Copy into a client
      </Button>
      {open ? (
        <AssignForm templateId={templateId} version={version} onCancel={() => setOpen(false)} />
      ) : null}
    </>
  );
}
