// The client page's Agents tab (`/ops/clients/:clientId/agents`): the client's own agents as cards
// in the prototype's style (badge, name, what it does, its status in words, its version and the
// tools it is bound to), drafts dashed, and New agent. Each card opens the agent's page.
// Each started one also links to what the client sees of it (§1.163).
import type { OpsAgentActivity } from "@countersign/core";
import { Link, useParams } from "react-router-dom";
import { agentStage } from "../../agents/status";
import { type AgentSummary, apiRoutes } from "../../api/routes";
import { useApi } from "../../api/useApi";
import { connectorName } from "../../inbox/change";
import { fullTime, lastRunWords } from "../../runs/format";
import { AgentBadge } from "../../ui/badges";
import { Clamp } from "../../ui/Clamp";
import { Columns, Section } from "../../ui/page";
import { Badge, buttonClass, Card, EmptyState, IdCopy, Tag } from "../../ui/primitives";
import { Skeleton, SkeletonCard } from "../../ui/skeleton";
import { RunningCue, StatusChip } from "../../ui/status";
import { prefetchAgent, useIntent } from "../agents/prefetch";
import { OPS_PATHS } from "../paths";
import type { AgentLinkState } from "../screens/AgentPage";
import { ClientViewLink } from "./ClientAgentView";
import { ClientFrame, useClientPage } from "./ClientFrame";
import { OwnersSection } from "./ClientOwners";

export function ClientAgentsScreen() {
  const { clientId = "" } = useParams();
  return (
    <ClientFrame
      clientId={clientId}
      actions={
        <Link
          to={`${OPS_PATHS.client(clientId)}/agents/new`}
          className={buttonClass("primary")}
          data-testid="ops-client-new-agent"
        >
          New agent
        </Link>
      }
    >
      {/* v0.19: the area owners above the processes they oversee (ARCHITECTURE §10.15). */}
      <Owners clientId={clientId} />
      <Agents clientId={clientId} />
    </ClientFrame>
  );
}

function Owners({ clientId }: { clientId: string }) {
  const { data } = useClientPage();
  return <OwnersSection clientId={clientId} activity={data?.activity} />;
}

function Agents({ clientId }: { clientId: string }) {
  const { data, error } = useClientPage();
  // Connector names for the cards' tool tags (never the raw ids).
  const catalog = useApi(apiRoutes.opsConnectors, { life: "catalog" });
  if (!data) {
    return error ? null : (
      <Section title="Agents" testId="ops-client-agents-section">
        <Skeleton testId="ops-client-agents-skeleton">
          <Columns count={2}>
            <SkeletonCard lines={3} />
            <SkeletonCard lines={3} />
          </Columns>
        </Skeleton>
      </Section>
    );
  }
  const names = Object.fromEntries(
    (catalog.data?.connectors ?? []).map((c) => [c.id, c.name] as const),
  );
  return (
    <Section
      title="Agents"
      // How many are live is the frame's line above every tab (one home per fact).
      testId="ops-client-agents-section"
    >
      {data.agents.length === 0 ? (
        <EmptyState
          line="No agents yet. Fork a template into this client from Agent lab, or build one for it."
          action={{
            label: "New agent",
            to: OPS_PATHS.newAgent(clientId),
            testId: "ops-client-empty-new-agent",
          }}
        />
      ) : (
        <div data-testid="ops-client-agents">
          <Columns count={2}>
            {data.agents.map((a) => (
              <AgentCard
                key={a.id}
                clientId={clientId}
                agent={a}
                names={names}
                activity={data.activity?.find((x) => x.agentId === a.id)}
              />
            ))}
          </Columns>
        </div>
      )}
    </Section>
  );
}

function AgentCard({
  clientId,
  agent,
  names,
  activity,
}: {
  clientId: string;
  agent: AgentSummary;
  names: Record<string, string>;
  /** Its runs: when it last ran, and whether a run is going now. */
  activity: OpsAgentActivity | undefined;
}) {
  const last = activity?.lastRun ?? null;
  const connectors = Object.keys(agent.bindings);
  const origin = agent.testCopy
    ? "template test copy"
    : agent.templateId
      ? "from a template"
      : "built for this client";
  const name = agent.serviceName ?? agent.name;
  // agents/status: where it is (In trial, Live, …), the same words as every other screen. A
  // published version is not "Live" (it may still be in trial); a card without one says Draft.
  const stage = agentStage(agent);
  const intent = useIntent();
  return (
    <Card dashed={agent.liveVersionId === null} testId={`ops-agent-card-${agent.slug}`}>
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-3">
          <Link
            to={`${OPS_PATHS.client(clientId)}/agents/${agent.slug}`}
            state={{ agentId: agent.id } satisfies AgentLinkState}
            className="flex min-w-0 items-center gap-3"
            {...intent(agent.id, (p) => prefetchAgent(p, agent.id))}
          >
            <AgentBadge name={name} seed={agent.id} />
            <span className="min-w-0">
              <span className="block font-medium text-ink hover:underline">{name}</span>
              <span className="block truncate text-sm text-ink-muted">
                {[agent.role, origin].filter(Boolean).join(" · ")}
              </span>
            </span>
          </Link>
          <span className="flex shrink-0 items-center gap-1.5">
            {/* Owner, 2026-12-01: a spark bouncing round a web of cells while a run is going. */}
            {last?.status === "running" ? (
              <RunningCue testId={`ops-agent-card-${agent.slug}-running`} />
            ) : null}
            <StatusChip state={stage.state} testId={`ops-agent-card-${agent.slug}-status`}>
              {stage.words}
            </StatusChip>
          </span>
        </div>
        {agent.serviceDescription ? <p className="text-ink">{agent.serviceDescription}</p> : null}
        {last ? (
          <p className="text-sm text-ink-muted">
            Last run{" "}
            <Clamp
              lines={1}
              className="inline"
              tip={fullTime(last.at)}
              testId={`ops-agent-card-${agent.slug}-last`}
            >
              {lastRunWords(last.at)}
            </Clamp>
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-1.5">
          {agent.liveVersionId === null ? <Badge tone="neutral">Draft</Badge> : null}
          {connectors.map((c) => (
            <Tag key={c}>{names[c] ?? connectorName(c)}</Tag>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          {/* §1.163: the agent's page in the client's portal, read only. */}
          <ClientViewLink
            clientId={clientId}
            agent={agent}
            className="text-sm text-link hover:underline"
          />
          <IdCopy id={agent.id} testId={`ops-agent-card-${agent.slug}-id`} />
        </div>
      </div>
    </Card>
  );
}
