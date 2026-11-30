// Owner, 2026-11-29: a client agent's business area, set in its Settings (`PATCH
// /api/ops/agents/:id/area`, docs/plan.md §1.117). Its runs are watched by that area's owner, who
// keeps that area's notes and feedback; Default reads the area from its template or its pack.
import { useState } from "react";
import { type AgentSummary, apiRoutes } from "../../api/routes";
import { useApi, useApiClient } from "../../api/useApi";
import { Button, ErrorNotice, Loading } from "../../ui/primitives";
import { Field, Select } from "./ui";

export const AREAS = [
  ["purchasing", "Purchasing"],
  ["sales", "Sales"],
  ["receivables", "Receivables"],
  ["bookkeeping", "Bookkeeping"],
  ["marketing", "Marketing"],
  ["general", "General"],
] as const;
export type AreaId = (typeof AREAS)[number][0];

const AREA_WORDS = Object.fromEntries(AREAS) as Record<AreaId, string>;

export function AreaPart({ agent }: { agent: AgentSummary }) {
  const clientId = agent.tenantId ?? null;
  const owners = useApi(apiRoutes.opsClientOwners, clientId ? { params: { id: clientId } } : null);
  const api = useApiClient();
  const [choice, setChoice] = useState<AreaId | "default" | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<unknown>(null);

  if (!clientId) return null;
  if (owners.error) return <ErrorNotice error={owners.error} onRetry={owners.reload} />;
  if (!owners.data) return <Loading />;
  const owner = owners.data.owners.find((o) => o.processes.some((p) => p.agentId === agent.id));
  const set = owner?.processes.find((p) => p.agentId === agent.id)?.areaSet === true;
  const current: AreaId | "default" = set && owner ? (owner.area as AreaId) : "default";
  const value = choice ?? current;

  async function save() {
    setSaving(true);
    setProblem(null);
    try {
      await api.call(apiRoutes.opsAgentArea, {
        params: { id: agent.id },
        body: { area: value === "default" ? null : value },
      });
      setChoice(null);
      owners.reload();
    } catch (error) {
      setProblem(error);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-3" data-testid="agent-settings-area-part">
      <div>
        <h2 className="type-subheading text-ink">Business area</h2>
        <p className="mt-1 text-sm text-ink-muted">
          Applies at once, with no new version. Its runs are watched by the area's owner, who keeps
          that area's notes and feedback.
        </p>
      </div>
      <p className="text-sm text-ink" data-testid="agent-area-now">
        {owner
          ? `Now in ${AREA_WORDS[owner.area as AreaId] ?? owner.area}, watched by ${owner.name}${
              set ? "." : " (from its template or pack)."
            }`
          : "Not in an area yet: it gets one on its first run."}
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Area">
          <Select
            data-testid="agent-area-select"
            value={value}
            onChange={(e) => setChoice(e.target.value as AreaId | "default")}
          >
            <option value="default">Default (from its template or pack)</option>
            {AREAS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </Select>
        </Field>
        <Button
          data-testid="agent-area-save"
          disabled={saving || value === current}
          onClick={() => void save()}
        >
          Save
        </Button>
      </div>
      {problem ? <ErrorNotice error={problem} /> : null}
    </div>
  );
}
