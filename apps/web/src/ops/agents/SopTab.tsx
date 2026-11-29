// A client agent's SOP in the back office (docs/sop-plan.md §2: "The back office keeps its Manual
// tab for building, plus the client's SOP"; owner, 2026-11-29: only on agents inside a client's
// account). The same document the client reads in the portal, from `opsAgentSop`, read only: "Ask
// about this" and "This is wrong" are the client's, so they are left out here. Its own chunk.
import { sopRoutes } from "@countersign/core";
import { useApi } from "../../api/useApi";
import { SopDocument } from "../../sop/SopDocument";
import { Loaded } from "../../ui/page";
import { SkeletonRows } from "../../ui/skeleton";

export function SopTab({ agentId }: { agentId: string }) {
  const sop = useApi(sopRoutes.opsAgentSop, { params: { id: agentId } });
  return (
    <div className="flex flex-col gap-4" data-testid="agent-sop">
      <p className="text-sm text-ink-muted">
        The agent's SOP as the client reads it in their portal, made from how it is set up now.
      </p>
      <Loaded state={sop} skeleton={<SkeletonRows rows={8} columns={1} />}>
        {(view) => <SopDocument view={view} />}
      </Loaded>
    </div>
  );
}
