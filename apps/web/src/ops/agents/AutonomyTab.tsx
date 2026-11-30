// The agent's Autonomy tab (docs/plan.md §1.253): what waits for a person, what it does on its
// own and what it never does, for a client agent from its first draft to live. Read from
// `opsAgentAutonomy`, made by code from the version's SOP, so it says what the gate decides. Two
// readings: now (at its stage: before live, every change is signed) and once live. Its own chunk.
import {
  type AutonomyItem,
  type AutonomyReading,
  type AutonomyView,
  sopRoutes,
} from "@countersign/core";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { VersionSummary } from "../../api/routes";
import { useApi } from "../../api/useApi";
import { Loaded } from "../../ui/page";
import { Card, Count, EmptyState, Tag } from "../../ui/primitives";
import { SkeletonRows } from "../../ui/skeleton";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "6 steps. 3 wait for a person, 3 run on their own." */
export function autonomySummary(r: AutonomyReading, never: number): string {
  const all = r.items.length;
  const parts = [
    `${plural(r.counts.waits, "waits", "wait")} for a person`,
    `${r.counts.own} ${r.counts.own === 1 ? "runs" : "run"} on its own`,
  ];
  if (r.counts.off) parts.push(`${r.counts.off} can't run: off on its connection`);
  return `${plural(all, "step")}. ${parts.join(", ")}. ${plural(never, "thing")} it never does.`;
}

/** How a step does its work, in the tab's words. */
function methodWords(i: AutonomyItem): string | null {
  switch (i.method) {
    case "rules":
      return "Rules";
    case "ai":
      return i.model ? `AI · ${i.model}` : "AI";
    case "rules_then_ai":
      return i.model ? `Rules, then AI · ${i.model}` : "Rules, then AI";
    case "person":
      return "Person";
    default:
      return null;
  }
}

function Row({
  item,
  moved,
  stepLink,
}: {
  item: AutonomyItem;
  moved: string | null;
  stepLink: (id: string) => string;
}) {
  const method = methodWords(item);
  const waits = item.group === "waits";
  const people = item.approvers.length
    ? item.approvers.map((a) => ({ name: a.party.name, note: a.condition }))
    : waits && item.doneBy
      ? [{ name: item.doneBy.name, note: item.byWhen }]
      : [];
  return (
    <li
      className="flex flex-wrap items-start gap-x-6 gap-y-3 px-4 py-4"
      data-testid={`autonomy-step-${item.stepId}`}
    >
      <span className="w-8 shrink-0 font-mono text-xs leading-6 text-ink-muted">{item.number}</span>
      <div className="flex min-w-0 flex-[999_1_320px] flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-ink">{item.name}</span>
          {moved ? (
            <span className="ds-tag bg-slate-tint text-slate" data-testid="autonomy-moved">
              {moved}
            </span>
          ) : null}
        </span>
        {item.purpose ? <span className="text-sm text-ink-muted">{item.purpose}</span> : null}
        <span className="mt-1 flex flex-wrap gap-1.5">
          {method ? (
            <Tag tone={item.method === "person" ? "person" : "neutral"}>{method}</Tag>
          ) : null}
          {item.systems.map((s) => (
            <Tag key={`${s.name}-${s.verb}`}>
              {s.name} · {s.verb}
            </Tag>
          ))}
        </span>
      </div>
      <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5 text-sm">
        {people.length ? (
          <>
            <span className="eyebrow text-ink-muted">
              {item.approvers.length ? "Signs" : "Done by"}
            </span>
            {people.map((p) => (
              <span key={p.name} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-medium text-copper">{p.name}</span>
                {p.note ? <span className="text-ink-muted">{p.note}</span> : null}
              </span>
            ))}
          </>
        ) : null}
        {waits && item.approvers.length && item.byWhen ? (
          <span className="text-ink-muted">By {item.byWhen}</span>
        ) : null}
        {item.ifNoAnswer ? (
          <span className="text-ink-muted">No answer: {item.ifNoAnswer}</span>
        ) : null}
        {item.ifRejected ? (
          <span className="text-ink-muted">Rejected: {item.ifRejected}</span>
        ) : null}
        {item.group === "off" ? (
          <span className="text-ink-muted">
            Off on the client's connection: it can't make this change.
          </span>
        ) : null}
        {item.told.length ? (
          <span className="text-ink-muted">
            Then tells {item.told.map((p) => p.name).join(", ")}
          </span>
        ) : null}
      </div>
      <Link
        to={stepLink(item.stepId)}
        className="shrink-0 text-sm font-medium leading-6 text-slate"
        data-testid={`autonomy-open-${item.stepId}`}
      >
        Open step
      </Link>
    </li>
  );
}

/** The switch's first reading, by the agent's stage. */
const NOW_WORDS: Record<string, string> = {
  bench: "Now, on the bench",
  trial: "Now, in trial",
  signoff: "Now, in sign-off",
};

const GROUPS = [
  {
    key: "waits",
    title: "Waits for a person",
    blurb: "Nothing here happens until the named person signs or does it.",
  },
  {
    key: "own",
    title: "Does on its own",
    blurb: "No one clicks. Each one is on the run's worksheet with its sources.",
  },
  {
    key: "off",
    title: "Can't run",
    blurb: "A change the client's connection doesn't allow.",
  },
] as const;

export function AutonomyBody({
  view,
  stepLink,
}: {
  view: AutonomyView;
  stepLink: (id: string) => string;
}) {
  const [reading, setReading] = useState<"now" | "live">("now");
  const r = reading === "live" && view.live ? view.live : view.now;
  const live = view.stage.id === "live";
  const moved = new Map(
    view.moves.map((m) => [
      m.stepId,
      m.to === "own"
        ? "No longer asks once live"
        : m.to === "waits"
          ? "Asks once live"
          : "Can't run once live",
    ]),
  );
  return (
    <div className="flex flex-col gap-6" data-testid="agent-autonomy">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="type-subheading text-ink" data-testid="autonomy-summary">
            {autonomySummary(r, view.never.length)}
          </p>
          <p className="text-sm text-ink-muted">
            v{view.version.number}, made from its steps, the client's connections and its stage.
          </p>
        </div>
        {view.live ? (
          <fieldset className="ds-seg" aria-label="When">
            <button
              type="button"
              aria-pressed={reading === "now"}
              data-testid="autonomy-now"
              onClick={() => setReading("now")}
            >
              {NOW_WORDS[view.stage.id] ?? "Now"}
            </button>
            <button
              type="button"
              aria-pressed={reading === "live"}
              data-testid="autonomy-live"
              onClick={() => setReading("live")}
            >
              Once live
            </button>
          </fieldset>
        ) : null}
      </div>

      {live ? null : (
        <div
          className={
            reading === "live"
              ? "flex flex-col gap-1 rounded-[var(--radius-md)] bg-slate-tint px-4 py-3.5 text-ink"
              : "flex flex-col gap-1 rounded-[var(--radius-md)] bg-signal-tint px-4 py-3.5 text-signal-ink"
          }
          data-testid="autonomy-banner"
        >
          <span className="eyebrow">{reading === "live" ? "Once live" : view.stage.words}</span>
          <span>
            {reading === "live"
              ? view.moves.length
                ? `${plural(view.moves.length, "step")} change once it's live: each is marked below. The client can tighten any of it from their connections.`
                : "Nothing changes once it's live: every step stays as it is now."
              : `Until it's live, every change to the client's tools waits for a person to sign.${view.moves.length ? ` ${plural(view.moves.length, "step")} will stop asking once it's live.` : ""}`}
          </span>
        </div>
      )}

      {GROUPS.map((g) => {
        const items = r.items.filter((i) => i.group === g.key);
        if (g.key === "off" && items.length === 0) return null;
        return (
          <section key={g.key} className="flex flex-col gap-3" data-testid={`autonomy-${g.key}`}>
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <h3 className="type-subheading text-ink">{g.title}</h3>
              <Count n={items.length} />
              <span className="text-sm text-ink-muted">{g.blurb}</span>
            </div>
            {items.length ? (
              <Card flush>
                <ul className="divide-y divide-line">
                  {items.map((i) => (
                    <Row
                      key={i.stepId}
                      item={i}
                      moved={reading === "live" ? (moved.get(i.stepId) ?? null) : null}
                      stepLink={stepLink}
                    />
                  ))}
                </ul>
              </Card>
            ) : (
              <p className="text-sm text-ink-muted">
                {g.key === "waits"
                  ? "No step waits for a person."
                  : "Every step waits for a person."}
              </p>
            )}
          </section>
        );
      })}

      <section className="flex flex-col gap-3" data-testid="autonomy-never">
        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <h3 className="type-subheading text-ink">Never</h3>
          <Count n={view.never.length} />
          <span className="text-sm text-ink-muted">Off for this agent, whatever a step says.</span>
        </div>
        <Card flush>
          <ul className="divide-y divide-line">
            {view.never.map((n) => (
              <li key={n} className="px-4 py-3.5 font-medium text-ink">
                {n}
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <p className="max-w-[760px] text-sm text-ink-muted">
        The client can tighten any of this from their connections, and it applies at once. Loosening
        a step is ours to propose, and only within what their connection allows.
      </p>
    </div>
  );
}

export function AutonomyTab({
  agentId,
  isClient,
  live,
  draft,
  stepLink,
}: {
  agentId: string;
  isClient: boolean;
  live: VersionSummary | null;
  draft: VersionSummary | null;
  stepLink: (id: string) => string;
}) {
  // The version that runs, or the draft being built: both when there are both.
  const [which, setWhich] = useState<"live" | "draft">(live ? "live" : "draft");
  const version = (which === "live" ? live : draft) ?? live ?? draft;
  const state = useApi(
    sopRoutes.opsAgentAutonomy,
    isClient && version ? { params: { id: agentId }, query: { version: version.version } } : null,
  );
  if (!isClient) {
    return (
      <EmptyState>
        A template has no client's people or connections yet. Copy it into a client to see what
        waits for a person there.
      </EmptyState>
    );
  }
  if (!version) return <EmptyState>This agent has no version yet.</EmptyState>;
  return (
    <div className="flex flex-col gap-4">
      {live && draft ? (
        <fieldset className="ds-seg self-start" aria-label="Version" data-testid="autonomy-version">
          <button type="button" aria-pressed={which === "live"} onClick={() => setWhich("live")}>
            Live v{live.version}
          </button>
          <button type="button" aria-pressed={which === "draft"} onClick={() => setWhich("draft")}>
            Draft v{draft.version}
          </button>
        </fieldset>
      ) : null}
      <Loaded state={state} skeleton={<SkeletonRows rows={8} columns={1} />}>
        {(view) => <AutonomyBody view={view} stepLink={stepLink} />}
      </Loaded>
    </div>
  );
}
