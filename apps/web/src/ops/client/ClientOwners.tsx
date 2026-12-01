// v0.19 O4 (ARCHITECTURE §10.15, docs/plan.md §1.117): the client's area owners, at the top of the
// client page's Agents tab. One card per owner, in the agent cards' style (staging, 2026-12-01:
// "owner cards similar to the agent cards, listing the agents they supervise, opening in a side
// modal"): its badge, name, area and version, and each agent it watches, linked to its page. The
// card opens a side sheet with its settings: its name (renamable), the model it reasons on (any
// priced provider, or each process's own), its notes (Markdown, the "memory file"), how closely it
// reviews processes that saved no setting, and the memory notes it saved from its own decisions,
// each deletable. Saving makes the owner's next version; renaming makes none.

import {
  type OpsAgentActivity,
  type OpsOwnerView,
  OVERSIGHT_REVIEWS,
  type OversightReview,
} from "@countersign/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import { apiRoutes } from "../../api/routes";
import { useApi, useApiClient } from "../../api/useApi";
import { fullTime, lastRunWords } from "../../runs/format";
import { AgentBadge } from "../../ui/badges";
import { Clamp } from "../../ui/Clamp";
import { Field, Select, TextArea, TextInput } from "../../ui/forms";
import { Columns, Section } from "../../ui/page";
import { Button, Card, CardGo, ErrorNotice, IdCopy, Tag } from "../../ui/primitives";
import { SideSheet } from "../../ui/sheet";
import { type ChipState, RunningCue, StatusChip } from "../../ui/status";
import { MODEL_OPTIONS, modelOptionLabel } from "../agents/definition-form";
import { OPS_PATHS } from "../paths";
import { runChip } from "../run/words";

const AREA_WORDS: Record<OpsOwnerView["area"], string> = {
  purchasing: "Purchasing",
  sales: "Sales",
  receivables: "Receivables",
  bookkeeping: "Bookkeeping",
  marketing: "Marketing",
  general: "Operations",
};

const REVIEW_WORDS: Record<OversightReview | "default", string> = {
  default: "The platform's default (new processes: failures; older ones: off)",
  off: "Off",
  failures: "Failures only",
  checkpoints: "Failures, and outputs a write uses",
  all: "Every step (about twice the model calls)",
};

export function OwnersSection({
  clientId,
  activity,
}: {
  clientId: string;
  /** Each agent's runs, from the client page: its last run and state on the owner's card. */
  activity?: readonly OpsAgentActivity[] | undefined;
}) {
  const owners = useApi(apiRoutes.opsClientOwners, { params: { id: clientId } });
  const [openId, setOpenId] = useState<string | null>(null);
  const list = owners.data?.owners ?? [];
  const open = list.find((o) => o.id === openId) ?? null;
  return (
    <Section title="Owners" testId="ops-client-owners-section">
      <p className="mb-3 text-sm text-ink-muted">
        One owner per business area watches every process in it, fixes what it can within the plan,
        and suggests lasting changes for you to approve.
      </p>
      {owners.error ? <ErrorNotice error={owners.error} onRetry={owners.reload} /> : null}
      {owners.data?.owners.length === 0 ? (
        <p className="text-sm text-ink-muted">No owners yet: they appear with the first process.</p>
      ) : null}
      {list.length > 0 ? (
        <Columns count={2}>
          {list.map((o) => (
            <OwnerCard key={o.id} owner={o} activity={activity} onOpen={() => setOpenId(o.id)} />
          ))}
        </Columns>
      ) : null}
      {open ? (
        <SideSheet
          testId={`ops-owner-${open.area}`}
          eyebrow={
            <span className="flex items-center gap-2">
              <Tag>{AREA_WORDS[open.area]}</Tag>
              <span className="text-sm text-ink-muted">Version {open.version}</span>
            </span>
          }
          title={open.name}
          onClose={() => setOpenId(null)}
        >
          <OwnerForm key={open.id} owner={open} onSaved={owners.reload} />
        </SideSheet>
      ) : null}
    </Section>
  );
}

/** The owner as a card, like an agent's: who it is, its area, and every agent it watches. */
function OwnerCard({
  owner,
  activity,
  onOpen,
}: {
  owner: OpsOwnerView;
  /** Each agent's runs, from the client page (its last run and state). */
  activity: readonly OpsAgentActivity[] | undefined;
  onOpen: () => void;
}) {
  const testId = `ops-owner-card-${owner.area}`;
  const n = owner.processes.length;
  return (
    <Card testId={testId} className="ui-cardlink">
      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={onOpen}
          aria-haspopup="dialog"
          data-testid={`${testId}-open`}
          className="flex w-full min-w-0 items-start justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-slate"
        >
          <span className="flex min-w-0 items-center gap-3">
            <AgentBadge name={owner.name} seed={owner.id} />
            <span className="min-w-0">
              <span className="block font-medium text-ink">{owner.name}</span>
              <span className="block truncate text-sm text-ink-muted">
                {AREA_WORDS[owner.area]} owner · version {owner.version}
              </span>
            </span>
          </span>
          <CardGo />
        </button>
        <div className="flex flex-col gap-1.5">
          <span className="eyebrow text-ink-muted">
            {n === 1 ? "Supervises 1 agent" : `Supervises ${n} agents`}
          </span>
          {n === 0 ? (
            <span className="text-sm text-ink-muted">None yet</span>
          ) : (
            // Staging, 2026-12-01: each agent's last run and state, in columns that line up: when
            // (its exact date and time on hover), and a chip in the operator's colours (failed in
            // risk, waiting on someone in signal, done in positive) opening that run; a spark
            // bouncing round a web of cells while it runs.
            <ul className="ui-runlist" data-testid={`${testId}-agents`}>
              <li className="ui-runlist__head" aria-hidden="true">
                <span />
                <span />
                <span>Last run</span>
                <span />
                <span>Status</span>
              </li>
              {owner.processes.map((p) => {
                const a = activity?.find((x) => x.agentId === p.agentId);
                const last = a?.lastRun ?? null;
                const chip = a ? lastRunChip(a) : null;
                const running = last?.status === "running";
                return (
                  <li key={p.agentId} data-testid={`${testId}-agent-${p.agentId}`}>
                    <AgentBadge name={p.name} seed={p.agentId} size="sm" />
                    <Link to={`/ops/agents/${p.agentId}`} className="ui-link truncate text-link">
                      {p.name}
                    </Link>
                    <span className="ui-runlist__when">
                      {last ? (
                        <Clamp
                          lines={1}
                          tip={`Last run ${fullTime(last.at)}`}
                          testId={`${testId}-agent-${p.agentId}-last`}
                        >
                          {lastRunWords(last.at)}
                        </Clamp>
                      ) : (
                        "No runs yet"
                      )}
                    </span>
                    <span className="ui-runlist__state">
                      {running ? (
                        <RunningCue testId={`${testId}-agent-${p.agentId}-running`} />
                      ) : null}
                    </span>
                    <span className="ui-runlist__state">
                      {chip && last ? (
                        <Link
                          to={`${OPS_PATHS.runs}/${last.id}`}
                          className="no-underline"
                          aria-label={`Last run: ${chip.words}`}
                        >
                          <StatusChip
                            state={chip.state}
                            testId={`${testId}-agent-${p.agentId}-status`}
                          >
                            {chip.words}
                          </StatusChip>
                        </Link>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <IdCopy id={owner.id} testId={`${testId}-id`} />
      </div>
    </Card>
  );
}

/**
 * An agent's last run as a chip: waiting on someone (any of its runs) first, then how its last run
 * ended, in the run list's words.
 */
export function lastRunChip(a: OpsAgentActivity): { state: ChipState; words: string } | null {
  if (!a.lastRun) return null;
  if (a.waitingRuns > 0 || a.lastRun.waiting) return runChip("waiting");
  return runChip(a.lastRun.status);
}

/** Its settings, in the side sheet its card opens. */
function OwnerForm({ owner, onSaved }: { owner: OpsOwnerView; onSaved: () => void }) {
  const api = useApiClient();
  const [name, setName] = useState(owner.name);
  const [model, setModel] = useState(owner.model?.id ?? "");
  const [notes, setNotes] = useState(owner.notes);
  const [review, setReview] = useState<OversightReview | "default">(
    owner.oversight?.review ?? "default",
  );
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const testId = `ops-owner-${owner.area}`;

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      onSaved();
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };
  const changed =
    model !== (owner.model?.id ?? "") ||
    notes !== owner.notes ||
    review !== (owner.oversight?.review ?? "default");

  return (
    <div className="flex flex-col">
      <div className="grid grid-cols-1 gap-4">
        <Field label="Name" hint="2 to 12 letters. The client admin can rename it too.">
          <span className="flex gap-2">
            <TextInput
              value={name}
              data-testid={`${testId}-name`}
              onChange={(e) => setName(e.target.value)}
            />
            <Button
              disabled={busy || name.trim() === owner.name}
              data-testid={`${testId}-rename`}
              onClick={() =>
                act(() =>
                  api.call(apiRoutes.opsOwnerRename, {
                    params: { id: owner.id },
                    body: { name: name.trim() },
                  }),
                )
              }
            >
              Rename
            </Button>
          </span>
        </Field>
        <Field label="Model" hint="What it reasons on when it reviews a step.">
          <Select
            value={model}
            data-testid={`${testId}-model`}
            onChange={(e) => setModel(e.target.value)}
          >
            <option value="">Each process's own model</option>
            {[...new Set([...MODEL_OPTIONS, ...(owner.model ? [owner.model.id] : [])])].map((m) => (
              <option key={m} value={m}>
                {modelOptionLabel(m)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          label="Reviews"
          hint="For processes in this area that saved no setting of their own."
        >
          <Select
            value={review}
            data-testid={`${testId}-review`}
            onChange={(e) => setReview(e.target.value as OversightReview | "default")}
          >
            {(["default", ...OVERSIGHT_REVIEWS] as const).map((r) => (
              <option key={r} value={r}>
                {REVIEW_WORDS[r]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Processes">
          <span className="flex flex-wrap gap-1 text-sm" data-testid={`${testId}-processes`}>
            {owner.processes.length === 0
              ? "None yet"
              : owner.processes.map((p) => <Tag key={p.agentId}>{p.name}</Tag>)}
          </span>
        </Field>
      </div>
      <Field
        className="mt-4"
        label="Notes"
        hint="Markdown. How this client's area works, what to watch for, who to ask. It reads them on every review."
      >
        <TextArea
          rows={6}
          value={notes}
          data-testid={`${testId}-notes`}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Field>
      <div className="mt-3 flex items-center gap-3">
        <Button
          variant="primary"
          disabled={busy || !changed}
          data-testid={`${testId}-save`}
          onClick={() =>
            act(() =>
              api.call(apiRoutes.opsOwnerVersion, {
                params: { id: owner.id },
                body: {
                  model: model ? { id: model } : null,
                  notes,
                  oversight:
                    review === "default"
                      ? null
                      : {
                          review,
                          maxPerRun: owner.oversight?.maxPerRun ?? 3,
                          maxCostUsd: owner.oversight?.maxCostUsd ?? "0.25",
                        },
                },
              }),
            )
          }
        >
          Save as version {owner.version + 1}
        </Button>
        {error ? <ErrorNotice error={error} /> : null}
      </div>
      <div className="mt-5">
        <p className="text-sm font-medium text-ink">What it remembers</p>
        {owner.memory.length === 0 ? (
          <p className="text-sm text-ink-muted">
            Nothing yet. It saves notes from its own decisions.
          </p>
        ) : (
          <ul className="mt-1 flex flex-col gap-1" data-testid={`${testId}-memory`}>
            {owner.memory.map((m) => (
              <li key={m.id} className="flex items-start justify-between gap-3 text-sm">
                <span>{m.note}</span>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    act(() =>
                      api.call(apiRoutes.opsOwnerForget, {
                        params: { id: owner.id, noteId: m.id },
                      }),
                    )
                  }
                >
                  Forget
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
