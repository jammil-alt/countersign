// The area owner calls another of the client's processes (ARCHITECTURE §10.26 "Other agents and
// owners", build stage 4). Through the hand-off path: the called process is another client agent
// of the same client (invariant 1) whose workflow's hand-off trigger accepts the calling agent
// (workflows' `acceptsOwnerCall`), at most three hand-offs deep, never a process already in the
// chain that led to this run. It runs as its own run, on its own live version, under its own
// plan, grants, mode and approvals: this run lends it no access. When it ends, the run that
// called it is told (`tellOwnerCaller`), and reads how it went (`outcome`): its status and, when
// it succeeded, what its End passed on (its `run.succeeded` event's output and sources).

import { AgentsError } from "@countersign/agents";
import {
  type AgentBundle,
  isPlainObject,
  MAX_HANDOFF_DEPTH,
  OWNER_CALLABLE_MAX,
  type OwnerCallable,
  type OwnerCallOutcome,
  ownerCallEventType,
  ownerCallProcessId,
  RUN_SUCCEEDED_EVENT,
  readOwnerCall,
  triggerOutputFields,
} from "@countersign/core";
import { agent, agentVersion, type Db, event, run, type Tx, withTenant } from "@countersign/db";
import {
  acceptsOwnerCall,
  type OwnerCallPort,
  type OwnerCallRefusal,
  ownerCallRunRequest,
  type RunInfo,
  type RunRequest,
} from "@countersign/workflows";
import { and, desc, eq, ne } from "drizzle-orm";
import { createRunRow } from "../runs/dispatch";
import type { RunInstances, RunParams } from "../runs/instances";

/** A run's hand-off depth: how many hand-offs (or calls) from the first run of its chain. */
function depthOf(trigger: RunParams["trigger"]): number {
  return trigger.type === "handoff" ? trigger.depth : 0;
}

/**
 * The processes in the chain that led to this run, this one first: each run's agent and
 * workflow, following each hand-off's `fromRunId` back (at most `MAX_HANDOFF_DEPTH` runs up).
 * A process in it can't be called again (§10.26 "No circles").
 */
export async function callChain(
  tx: Tx,
  tenantId: string,
  runId: string,
): Promise<{ agentId: string; workflowSlug: string }[]> {
  const chain: { agentId: string; workflowSlug: string }[] = [];
  let next: string | null = runId;
  for (let i = 0; next && i <= MAX_HANDOFF_DEPTH; i++) {
    const [row] = await tx
      .select({ agentId: run.agentId, workflowSlug: run.workflowSlug, trigger: run.trigger })
      .from(run)
      .where(and(eq(run.id, next), eq(run.tenantId, tenantId)));
    if (!row) break;
    chain.push({ agentId: row.agentId, workflowSlug: row.workflowSlug });
    const t = isPlainObject(row.trigger) ? row.trigger : {};
    next = t.type === "handoff" && typeof t.fromRunId === "string" ? t.fromRunId : null;
  }
  return chain;
}

/** The calling agent's slug, in the client's scope. */
async function slugOf(tx: Tx, run0: RunInfo): Promise<string | null> {
  const [row] = await tx
    .select({ slug: agent.slug })
    .from(agent)
    .where(and(eq(agent.id, run0.agentId), eq(agent.tenantId, run0.tenantId)));
  return row?.slug ?? null;
}

/** What an agent is for, in its operator's words: its role and mission. */
function purposeOf(bundle: AgentBundle): string {
  const id = bundle.definition.identity;
  return `${id.role}. ${id.mission}`.slice(0, 600);
}

/** A v5 workflow's declared outputs, each with what it is. */
function outputsOf(workflow: unknown): string[] {
  const outputs =
    isPlainObject(workflow) && Array.isArray(workflow.outputs) ? workflow.outputs : [];
  return outputs.slice(0, 20).flatMap((o) => {
    if (!isPlainObject(o) || typeof o.name !== "string") return [];
    return [typeof o.about === "string" && o.about ? `${o.name}: ${o.about}` : o.name];
  });
}

/**
 * The processes this run's owner may call: every enabled workflow of another started client
 * agent of this client, on its live version, whose hand-off trigger accepts this run's agent and
 * workflow, none already in the chain, while the chain can go one deeper. Empty in a run already
 * at the hand-off depth.
 */
export async function ownerCallables(
  tx: Tx,
  run0: RunInfo,
  trigger: RunParams["trigger"],
): Promise<OwnerCallable[]> {
  if (depthOf(trigger) + 1 > MAX_HANDOFF_DEPTH) return [];
  const slug = await slugOf(tx, run0);
  if (!slug) return [];
  const caller = { agentSlug: slug, workflowSlug: run0.workflowSlug };
  const chain = await callChain(tx, run0.tenantId, run0.id);
  const rows = await tx
    .select({ a: agent, bundle: agentVersion.bundle })
    .from(agent)
    .innerJoin(
      agentVersion,
      and(eq(agentVersion.id, agent.liveVersionId), eq(agentVersion.tenantId, agent.tenantId)),
    )
    .where(
      and(
        eq(agent.tenantId, run0.tenantId),
        eq(agent.kind, "client"),
        eq(agent.status, "active"),
        eq(agent.runStatus, "active"),
        ne(agent.id, run0.agentId),
      ),
    )
    .orderBy(agent.slug);
  const out: OwnerCallable[] = [];
  for (const { a, bundle } of rows) {
    for (const wf of bundle.workflows) {
      if (!acceptsOwnerCall(wf, caller)) continue;
      if (chain.some((c) => c.agentId === a.id && c.workflowSlug === wf.slug)) continue;
      out.push({
        id: ownerCallProcessId(a.slug, wf.slug),
        agentId: a.id,
        agentSlug: a.slug,
        agentName: a.serviceName ?? a.name,
        workflowSlug: wf.slug,
        workflowName: wf.name,
        purpose: purposeOf(bundle),
        reads: triggerOutputFields(wf.workflow),
        outputs: outputsOf(wf.workflow),
      });
      if (out.length >= OWNER_CALLABLE_MAX) return out;
    }
  }
  return out;
}

function refusalWords(refused: OwnerCallRefusal, name: string): string {
  switch (refused) {
    case "same_agent":
      return "a call goes to another of the client's agents";
    case "too_deep":
      return `calls and hand-offs go at most ${MAX_HANDOFF_DEPTH} deep, so this one didn't start`;
    case "unknown_agent":
      return `no agent "${name}" in this client`;
    case "not_started":
      return `${name} isn't started, so the call didn't start`;
    case "not_callable":
      return `that process of ${name}'s doesn't accept calls from this agent`;
    case "circle":
      return "that process is already in the chain that led to this run, so it can't be called again";
  }
}

/**
 * The executor's OwnerCallPort for one run. A test run never reaches it: the executor records
 * what it would have called and starts nothing.
 */
export function ownerCallPort(
  deps: { db: Db; instances?: RunInstances | undefined },
  params: Pick<RunParams, "trigger">,
): OwnerCallPort {
  const { db } = deps;
  const depth = depthOf(params.trigger);
  type Decided = { ok: false; reason: string } | { ok: true; request: RunRequest; exists: boolean };
  return {
    async start(req) {
      const instances = deps.instances;
      if (!instances) return { ok: false, reason: "calls can't start runs here" };
      if (req.run.mode !== "live") return { ok: false, reason: "a test run starts nothing" };
      const [agentSlug, workflowSlug] = req.process.split("/");
      if (!agentSlug || !workflowSlug) return { ok: false, reason: "no such process" };
      const decided = await withTenant(db, req.run.tenantId, async (tx): Promise<Decided> => {
        const self = await slugOf(tx, req.run);
        const [row] = await tx
          .select({ a: agent, bundle: agentVersion.bundle })
          .from(agent)
          .leftJoin(
            agentVersion,
            and(
              eq(agentVersion.id, agent.liveVersionId),
              eq(agentVersion.tenantId, agent.tenantId),
            ),
          )
          .where(
            and(
              eq(agent.tenantId, req.run.tenantId),
              eq(agent.kind, "client"),
              eq(agent.slug, agentSlug),
            ),
          );
        const name = row ? (row.a.serviceName ?? row.a.name) : agentSlug;
        const r = await ownerCallRunRequest(
          {
            tenantId: req.run.tenantId,
            from: {
              runId: req.run.id,
              agentId: req.run.agentId,
              agentSlug: self ?? "",
              workflowSlug: req.run.workflowSlug,
              nodeId: req.nodeId,
              depth,
            },
            chain: await callChain(tx, req.run.tenantId, req.run.id),
            to: { workflow: workflowSlug },
            input: req.input,
          },
          row
            ? {
                id: row.a.id,
                slug: row.a.slug,
                tenantId: row.a.tenantId,
                kind: row.a.kind,
                status: row.a.status,
                runStatus: row.a.runStatus,
                liveVersionId: row.a.liveVersionId,
                liveBundle: row.bundle ?? null,
              }
            : null,
        );
        if ("refused" in r) return { ok: false, reason: refusalWords(r.refused, name) };
        // The id derives from this run and the call's durable name: a try of the same durable
        // step finds the run it already made.
        const [existing] = await tx
          .select({ id: run.id })
          .from(run)
          .where(and(eq(run.id, r.run.runId), eq(run.tenantId, req.run.tenantId)));
        if (existing) return { ok: true, request: r.run, exists: true };
        try {
          await createRunRow(tx, r.run);
        } catch (error) {
          // Paused between the check and the row: not started.
          if (error instanceof AgentsError && error.code === "invalid_state") {
            return { ok: false, reason: refusalWords("not_started", name) };
          }
          throw error;
        }
        return { ok: true, request: r.run, exists: false };
      });
      if (!decided.ok) return decided;
      // After the row commits, as a dispatched run starts; the id is fixed, so a repeat is
      // `exists` (and the reconciler starts a row whose start was lost).
      await instances.start(decided.request);
      return { ok: true, runId: decided.request.runId };
    },

    outcome: (req) =>
      withTenant(db, req.run.tenantId, async (tx): Promise<OwnerCallOutcome> => {
        const [r] = await tx
          .select({ status: run.status, error: run.error, trigger: run.trigger })
          .from(run)
          .where(and(eq(run.id, req.calledRunId), eq(run.tenantId, req.run.tenantId)));
        if (!r) return { status: "not_started", reason: "the called run wasn't found" };
        // Only a run this one called: never another run's state, whatever id it is given.
        if (readOwnerCall(r.trigger)?.runId !== req.run.id) {
          return { status: "not_started", reason: "that run wasn't called by this one" };
        }
        if (r.status !== "succeeded" && r.status !== "failed" && r.status !== "cancelled") {
          return { status: "running" };
        }
        if (r.status !== "succeeded") {
          const why = isPlainObject(r.error) ? r.error.reason : undefined;
          return {
            status: r.status,
            ...(typeof why === "string" && why ? { reason: why.slice(0, 1000) } : {}),
          };
        }
        // What its End passed on, as its `run.succeeded` event carries it.
        const [ended] = await tx
          .select({ payload: event.payload })
          .from(event)
          .where(
            and(
              eq(event.tenantId, req.run.tenantId),
              eq(event.type, RUN_SUCCEEDED_EVENT),
              eq(event.subjectId, req.calledRunId),
            ),
          )
          .orderBy(desc(event.createdAt))
          .limit(1);
        const p = isPlainObject(ended?.payload) ? ended.payload : {};
        const sources = Array.isArray(p.sources)
          ? p.sources.filter((s): s is string => typeof s === "string").slice(0, 100)
          : [];
        return {
          status: "succeeded",
          output: p.output ?? null,
          ...(sources.length > 0 ? { sources } : {}),
        };
      }),
  };
}

/**
 * A run the owner's call started has ended: the run that called it is told (best effort; it
 * looks again between rounds whatever happens here).
 */
export async function tellOwnerCaller(
  instances: RunInstances | undefined,
  trigger: unknown,
  runId: string,
  status: string,
): Promise<void> {
  const of = readOwnerCall(trigger);
  if (!of || !instances) return;
  await instances
    .sendEvent(of.runId, { type: ownerCallEventType(runId), payload: { status } })
    .catch(() => undefined);
}
