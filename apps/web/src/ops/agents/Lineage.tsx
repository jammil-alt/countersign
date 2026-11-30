// Which agent this is, at a glance, under the agent bar's title (the owner's review: "two Bill
// clerks"). A client agent says whose copy of which template it is, with links to the template
// and, when the version an update builds on (a draft included) is behind, "Take vN" (nothing of
// its own to merge) or "Review the merge" (the merge view); a template says that editing
// it changes no client's agent until each merges it in, and lists its client copies; a template's
// test copy points back at the template, where it should be edited.
import { useState } from "react";
import { Link } from "react-router-dom";
import type { ResponseOf } from "../../api/client";
import { type AgentSummary, apiRoutes } from "../../api/routes";
import type { ApiState } from "../../api/useApi";
import { useApi } from "../../api/useApi";
import { Badge, Button } from "../../ui/primitives";
import { errorText, notifyAgentsChanged, plural, useAction } from "./ui";

type AgentDetail = ResponseOf<typeof apiRoutes.opsAgent>;

/** "Template", "Client copy", "Test copy" or "Client agent": the badge beside the agent's name. */
export function agentKindBadge(view: AgentSummary): { label: string; tone: "accent" | "neutral" } {
  if (view.kind === "template") return { label: "Template", tone: "accent" };
  if (view.testCopy) return { label: "Test copy", tone: "neutral" };
  return { label: view.templateId ? "Client copy" : "Client agent", tone: "neutral" };
}

/** The template a client agent's version is based on, as a number ("v3"), when it is known. */
export function baseTemplateVersion(
  detail: Pick<AgentDetail, "live" | "latest" | "update">,
  template: Pick<AgentDetail, "versions"> | undefined,
): number | null {
  const baseId =
    detail.update?.baseVersionId ??
    detail.live?.basedOnTemplateVersionId ??
    detail.latest?.basedOnTemplateVersionId ??
    null;
  if (!baseId || !template) return null;
  return template.versions.find((v) => v.id === baseId)?.version ?? null;
}

export function AgentLineage({
  view,
  detail,
  clientName,
  template,
  onChanged,
}: {
  view: AgentSummary;
  detail: Pick<AgentDetail, "live" | "latest" | "update">;
  clientName: string | undefined;
  /** The client agent's template (GET /api/ops/agents/:templateId), fetched by the page. */
  template: ApiState<AgentDetail> | null;
  /** A new version was made here (the template's update taken): the page reloads the agent. */
  onChanged?: () => void;
}) {
  if (view.kind === "template") return <TemplateLineage view={view} />;

  const client = clientName ?? "This client";
  if (!view.templateId) {
    return (
      <p className="text-sm text-ink-muted" data-testid="agent-lineage-line">
        Written for {client} from no template. Edits here change only this agent.
      </p>
    );
  }

  const templateName = template?.data?.agent.name ?? null;
  const templateSlug = template?.data?.agent.slug ?? null;
  const version = baseTemplateVersion(detail, template?.data);
  const name = templateName ? `the ${templateName} template` : "its template";
  const templateLink = templateSlug ? (
    <Link
      to={`/ops/templates/${templateSlug}`}
      className="ui-link text-link hover:underline"
      data-testid="agent-lineage-template"
    >
      {name}
      {version ? `, v${version}` : ""}
    </Link>
  ) : (
    <>
      {name}
      {version ? `, v${version}` : ""}
    </>
  );

  if (view.testCopy) {
    return (
      <p className="text-sm text-ink-muted" data-testid="agent-lineage-line">
        The test copy of {templateLink} in {client}. It only test-runs: edit the template, not this
        copy.
      </p>
    );
  }

  const update = detail.update;
  return (
    <div
      className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted"
      data-testid="agent-lineage-line"
    >
      <span>
        {client}'s copy of {templateLink}.{" "}
        {view.linked
          ? "Edits here change only this client's agent."
          : "Detached: it takes no template updates."}
      </span>
      {view.linked && update?.available ? (
        <TemplateUpdate
          agentId={view.id}
          update={update}
          liveNumber={
            update.templateLiveVersion ??
            template?.data?.versions.find((v) => v.id === update.templateLiveVersionId)?.version ??
            null
          }
          onTaken={onChanged}
        />
      ) : null}
    </div>
  );
}

/**
 * AS3 (docs/agent-setup-plan.md §3.2 item 4): the template moved on since the version an update
 * builds on (a draft included). A copy with no changes of its own takes the new version in one
 * click ("Take v24": a new version holding the template's, nothing to merge); otherwise the merge
 * view reviews the three-way merge.
 */
function TemplateUpdate({
  agentId,
  update,
  liveNumber,
  onTaken,
}: {
  agentId: string;
  update: NonNullable<AgentDetail["update"]>;
  /** The template's live version number, when it is known. */
  liveNumber: number | null;
  onTaken: (() => void) | undefined;
}) {
  const action = useAction();
  const [taken, setTaken] = useState<number | null>(null);
  const out = liveNumber ? `Template v${liveNumber} is out` : "A newer template version is out";
  const behind = `${plural(update.behind, "version")} behind`;
  const merge = `/ops/agents/${agentId}/merge?mode=update`;
  async function take() {
    // The update route re-copies when there is nothing of the client's to merge.
    const res = await action.call(apiRoutes.opsUpdate, {
      params: { id: agentId },
      body: { resolutions: [] },
    });
    if (!res.ok) return;
    setTaken(res.data.version.version);
    if (onTaken) onTaken();
    else notifyAgentsChanged();
  }
  if (taken !== null) {
    return (
      <span data-testid="agent-lineage-taken">
        {liveNumber ? `Now on template v${liveNumber}` : "Copied in"}, as this copy's v{taken}.
      </span>
    );
  }
  if (update.recopy) {
    return (
      <>
        <span>
          {out} ({behind}). This copy has no changes of its own, so it is copied in as a new
          version, with nothing to merge.
        </span>
        <Button
          size="sm"
          working={action.busy}
          onClick={() => void take()}
          data-testid="agent-lineage-recopy"
        >
          {liveNumber ? `Take v${liveNumber}` : "Take it"}
        </Button>
        <Link
          to={merge}
          className="ui-link text-link hover:underline"
          data-testid="agent-lineage-changes"
        >
          See the changes
        </Link>
        {action.error ? (
          <span className="text-risk" role="alert" data-testid="agent-lineage-error">
            {errorText(action.error)}
          </span>
        ) : null}
      </>
    );
  }
  return (
    <>
      <span>
        {out} ({behind}).
      </span>
      <Link
        to={merge}
        className="ui-link text-link hover:underline"
        data-testid="agent-lineage-update-link"
      >
        Review the merge
      </Link>
    </>
  );
}

function TemplateLineage({ view }: { view: AgentSummary }) {
  const usedBy = useApi(apiRoutes.opsUsedBy, { params: { id: view.id } });
  const copies = usedBy.data?.agents ?? [];
  return (
    <div className="flex flex-col gap-1 text-sm text-ink-muted" data-testid="agent-lineage-line">
      <p>Template. Edits here don't change clients' agents until you merge them in.</p>
      {copies.length > 0 ? (
        <p data-testid="agent-lineage-copies">
          {`Client ${copies.length === 1 ? "copy" : "copies"}: `}
          {copies.map((u, i) => (
            <span key={u.agent.id}>
              {i > 0 ? ", " : ""}
              <Link
                to={`/ops/clients/${u.client.id}/agents/${u.agent.slug}`}
                className="ui-link text-link hover:underline"
              >
                {u.client.name}
              </Link>
              {u.behind > 0 ? (
                <Badge tone="accent" className="ml-1.5">
                  {u.behind} behind
                </Badge>
              ) : null}
            </span>
          ))}
        </p>
      ) : usedBy.data ? (
        <p data-testid="agent-lineage-copies">No client has a copy yet.</p>
      ) : null}
    </div>
  );
}
