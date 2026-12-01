// Finding a step from what someone brings (owner, 2026-11-30): a step's address
// (`A-9b1c3e/5A1`, core process/address.ts), or a run's step (`R-1a2b3c/5A1`) from an
// error, a question or a client's feedback. `lookup` resolves either through the back office's own
// routes as this operator, and answers where it is (client, agent, version, workflow, step), what
// the step is set to do, what happened in a run, and its address in the latest version, which is
// what agent_step_update and agent_edit take to change it.

import {
  type AgentBundle,
  clientCode,
  codeMatches,
  formatAddress,
  formatRunStep,
  numberOf,
  type ParsedAddress,
  parseAddress,
  type RouteSpec,
  routes,
  shortRunId,
  stepAt,
} from "@countersign/core";
import { agent, withTenants } from "@countersign/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { HttpError, invokeRoute, type RouteInput } from "../http";
import { agentHeader, agentRead, ownSettings } from "./agent-read";
import type { OpsToolCtx } from "./ops-tools";
import { clip, dataResult } from "./output";
import type { Tool } from "./protocol";

function route<R extends RouteSpec>(ctx: OpsToolCtx, spec: R, raw: RouteInput = {}) {
  return invokeRoute(ctx.app, ctx.c, ctx.session, spec, raw, ctx.via ?? "mcp");
}

type Json = Record<string, unknown>;
type StepParsed = Extract<ParsedAddress, { kind: "step" }>;

function ambiguous(what: string, list: { id: string; name: string }[]): HttpError {
  return new HttpError(
    409,
    "ambiguous",
    `that code matches more than one ${what}: ${list.map((x) => `${x.name} (${x.id})`).join(", ")}`,
  );
}

/** The one client, and its agent, a step address's codes name; refused when not exactly one. */
/**
 * The one agent an address's code names: a client's agent among the clients this operator serves,
 * or a template. An agent's id is unique and it belongs to one client, so the code alone says
 * which client (owner, 2026-11-30); a `C-` code, where given, must agree.
 */
async function agentOf(ctx: OpsToolCtx, a: StepParsed): Promise<string> {
  const served = ctx.session.servedTenantIds;
  const db = ctx.c.get("req").services().db;
  const clients = served.length
    ? await withTenants(db, served, (tx) =>
        tx
          .select({ id: agent.id, name: agent.name, tenantId: agent.tenantId })
          .from(agent)
          .where(
            and(
              inArray(agent.tenantId, served),
              eq(agent.testCopy, false),
              sql`right(replace(${agent.id}::text, '-', ''), 6) = ${a.agent}`,
            ),
          ),
      )
    : [];
  const { templates } = await route(ctx, routes.opsTemplates, {});
  const hits = [
    ...clients.filter((x) => !a.client || (x.tenantId && codeMatches(a.client, x.tenantId))),
    ...(a.client ? [] : templates.filter((x) => codeMatches(a.agent, x.id))),
  ];
  if (hits.length === 0)
    throw new HttpError(404, "not_found", "no agent you can reach has that code");
  if (hits.length > 1) throw ambiguous("agent", hits);
  return (hits[0] as { id: string }).id;
}

/** The workflow a step address means: its `W` number, or the agent's only workflow. */
function workflowOf(bundle: AgentBundle, n: number | null) {
  const list = bundle.workflows ?? [];
  if (n !== null) {
    const w = list[n - 1];
    if (!w) throw new HttpError(404, "not_found", `the agent has no workflow ${n}`);
    return { index: n - 1, entry: w };
  }
  if (list.length !== 1) {
    throw new HttpError(
      422,
      "which_workflow",
      `the agent has ${list.length} workflows: add W and its number (${list.map((w, i) => `W${i + 1} ${w.name}`).join(", ")})`,
    );
  }
  return { index: 0, entry: list[0] as AgentBundle["workflows"][number] };
}

export interface ResolvedStep {
  agentId: string;
  workflowSlug: string;
  stepId: string;
}

/**
 * A step address as the agent tools take it: the agent, the workflow's slug and the step's id,
 * read in the version it names (the latest when none). The step's id never changes, so an edit
 * reaches the same step in the latest version even if its number moved.
 */
export async function resolveStepAddress(ctx: OpsToolCtx, text: string): Promise<ResolvedStep> {
  const a = parseAddress(text);
  if (a?.kind !== "step" || !a.step) {
    throw new HttpError(
      422,
      "invalid_address",
      "not a step's address: A-<agent code>[/W<workflow>]/<step number>, e.g. A-9b1c3e/5A1",
    );
  }
  const found = await stepIn(ctx, a);
  return { agentId: found.agentId, workflowSlug: found.workflowSlug, stepId: found.stepId };
}

/** The agent (or template) an address's codes name, without a step. */
export async function resolveAgentAddress(ctx: OpsToolCtx, text: string): Promise<string> {
  const a = parseAddress(text);
  if (a?.kind !== "step") {
    throw new HttpError(422, "invalid_address", "not an agent's address: A-<agent code>");
  }
  return agentOf(ctx, a);
}

async function versionOf(ctx: OpsToolCtx, agentId: string, n: number | null) {
  const read = await agentRead(ctx, agentId);
  // Owner, 2026-11-30: an address without a version means what is live there (its latest version
  // for an agent never published).
  if (n === null) {
    const v = read.live ?? read.latest;
    if (!v) throw new HttpError(404, "not_found", "the agent has no version yet");
    return { read, version: v };
  }
  const listed = read.versions.find((v) => v.version === n);
  if (!listed) throw new HttpError(404, "not_found", `the agent has no version ${n}`);
  const { version } = await route(ctx, routes.opsAgentVersion, {
    params: { id: agentId, vid: listed.id },
  });
  return { read, version };
}

async function stepIn(ctx: OpsToolCtx, a: StepParsed) {
  const agentId = await agentOf(ctx, a);
  const { read, version } = await versionOf(ctx, agentId, a.version);
  const bundle = version.bundle as AgentBundle;
  const wf = workflowOf(bundle, a.workflow);
  const stepId = a.step ? stepAt(wf.entry.workflow, a.step) : null;
  if (a.step && !stepId) {
    throw new HttpError(404, "not_found", `v${version.version} has no step ${a.step}`);
  }
  return {
    agentId,
    read,
    version,
    bundle,
    workflowIndex: wf.index,
    workflowSlug: wf.entry.slug,
    stepId: stepId ?? "",
  };
}

function findStep(workflow: unknown, id: string): Json | null {
  let hit: Json | null = null;
  const walk = (list: unknown) => {
    if (!Array.isArray(list) || hit) return;
    for (const s of list as Json[]) {
      if (s?.id === id) {
        hit = s;
        return;
      }
      walk(s?.steps);
      for (const p of (s?.paths as Json[] | undefined) ?? []) walk(p.steps);
      walk((s?.otherwise as Json | undefined)?.steps);
    }
  };
  walk((workflow as Json | null)?.steps);
  return hit;
}

/**
 * Where the step (by its id, which never changes) is now: its address in what is live, and its
 * number in a draft ahead of live; null where it isn't.
 */
function whereNow(
  read: Awaited<ReturnType<typeof agentRead>>,
  workflowSlug: string,
  stepId: string,
): { address: string | null; draftNumber: string | null } {
  const at = (v: { bundle: unknown } | null) => {
    const list = ((v?.bundle as AgentBundle | undefined)?.workflows ??
      []) as AgentBundle["workflows"];
    const i = list.findIndex((w) => w.slug === workflowSlug);
    const number =
      i >= 0 ? numberOf((list[i] as { workflow: unknown }).workflow as Json, stepId) : null;
    return { number, i, many: list.length > 1 };
  };
  const now = at(read.live ?? read.latest);
  const draftAhead = !!read.latest && read.latest.id !== read.agent.liveVersionId;
  return {
    address: now.number
      ? formatAddress({
          agentId: read.agent.id,
          ...(now.many ? { workflow: now.i + 1 } : {}),
          step: now.number,
        })
      : null,
    draftNumber: draftAhead && read.live ? at(read.latest).number : null,
  };
}

async function lookStep(ctx: OpsToolCtx, a: StepParsed) {
  const found = await stepIn(ctx, a);
  const wf = (found.bundle.workflows ?? [])[found.workflowIndex];
  const step = found.stepId ? findStep(wf?.workflow, found.stepId) : null;
  const live = found.version.id === found.read.agent.liveVersionId;
  const now = step ? whereNow(found.read, found.workflowSlug, found.stepId) : null;
  // A draft ahead of live where this step has another number: said, so an edit isn't misread.
  const moved =
    now?.draftNumber && a.step && now.draftNumber.replace(/\s+/g, "") !== a.step
      ? `In the draft ahead of live this step is ${now.draftNumber}.`
      : "";
  return {
    summary: [
      step
        ? `Step ${a.step} of "${found.read.agent.name}" (v${found.version.version}${live ? ", live" : ""}): ${String(step.name ?? step.id)}.`
        : `"${found.read.agent.name}" (v${found.version.version}${live ? ", live" : ""}).`,
      moved,
    ]
      .filter(Boolean)
      .join(" "),
    data: {
      address: now?.address ?? null,
      agent: agentHeader(found.read.agent, ctx),
      version: { id: found.version.id, version: found.version.version, live },
      workflow: wf ? { slug: wf.slug, name: wf.name } : null,
      ...(step
        ? {
            step: { id: found.stepId, number: a.step, settings: ownSettings(step) },
            draftNumber: now?.draftNumber ?? null,
          }
        : {}),
    },
  };
}

async function lookRun(ctx: OpsToolCtx, a: Extract<ParsedAddress, { kind: "run" }>) {
  const { runs } = await route(ctx, routes.opsRuns, { query: { text: `R-${a.run}` } });
  const hits = runs.filter((r) => codeMatches(a.run, r.id));
  if (hits.length === 0) throw new HttpError(404, "not_found", "no run you can see has that id");
  if (hits.length > 1) {
    throw ambiguous(
      "run",
      hits.map((r) => ({ id: r.id, name: r.workflowSlug })),
    );
  }
  const r = await route(ctx, routes.opsRun, { params: { id: (hits[0] as { id: string }).id } });
  const definition = r.workflow?.definition as Json | undefined;
  const stepId = a.step && definition ? stepAt(definition, a.step) : null;
  if (a.step && !stepId) {
    throw new HttpError(404, "not_found", `the run's version has no step ${a.step}`);
  }
  const attempts = stepId ? r.steps.filter((s) => s.nodeId === stepId) : r.steps;
  const stepRunIds = new Set(attempts.map((s) => s.id));
  const actions = r.actions.filter((x) => x.stepRunId && stepRunIds.has(x.stepRunId));
  const actionIds = new Set(actions.map((x) => x.id));
  const agentId = r.agent?.id ?? r.run.agentId;
  const read = agentId ? await agentRead(ctx, agentId) : null;
  const ref = a.step ? formatRunStep(shortRunId(r.run.id), a.step) : shortRunId(r.run.id);
  const definitionStep = stepId && definition ? findStep(definition, stepId) : null;
  return {
    summary: `Run ${shortRunId(r.run.id)} ${r.run.status}${a.step ? `, step ${a.step}: ${attempts.map((s) => s.status).join(", ") || "never reached"}` : ""}.`,
    data: {
      reference: ref,
      run: {
        id: r.run.id,
        status: r.run.status,
        mode: r.run.mode,
        error: r.run.error,
        createdAt: r.run.createdAt,
        finishedAt: r.run.finishedAt,
        trigger: clip(r.run.trigger, 2000),
      },
      client: { id: r.run.tenantId, code: clientCode(r.run.tenantId) },
      agent: read ? agentHeader(read.agent, ctx) : r.agent,
      version: r.version,
      workflow: r.workflow ? { slug: r.workflow.slug, name: r.workflow.name } : null,
      ...(definitionStep
        ? {
            step: {
              id: stepId,
              number: a.step,
              // As it was in the version that ran.
              settings: ownSettings(definitionStep),
              // The same step (by its id) in what is live now: what an edit changes.
              ...(read && r.workflow && stepId ? whereNow(read, r.workflow.slug, stepId) : {}),
            },
          }
        : {}),
      // What happened: each attempt with its input, output and outcome.
      attempts: attempts.map((s) => clip(s, 8000)),
      toolCalls: r.toolCalls
        .filter((t) => !stepId || (t.stepRunId && stepRunIds.has(t.stepRunId)))
        .map((t) => clip(t, 3000)),
      changes: (stepId ? actions : r.actions).map((x) => clip(x, 4000)),
      waitingOn: r.inbox
        .filter(
          (i) =>
            !stepId || (i.subjectId && (stepRunIds.has(i.subjectId) || actionIds.has(i.subjectId))),
        )
        .map((i) => ({
          id: i.id,
          kind: i.kind,
          title: i.title,
          status: i.status,
          assigneeRole: i.assigneeRole,
        })),
    },
  };
}

const lookup: Tool<OpsToolCtx> = {
  name: "lookup",
  title: "Look up a step or a run's step",
  description:
    "Find what someone brought: a step's address (A-9b1c3e/5A1, with /W2 for an agent's 2nd workflow; the agent's code alone says which client, or that it is a template; it means what is live there) or a run's step (R-1a2b3c/5A1, or R-1a2b3c alone; the run pins the version it ran). Answers the client, agent, version and workflow, the step's settings, and for a run what happened at that step: each attempt's input, output and outcome, its tool calls, the changes it proposed with their before state, and what it waits on. address is the step in what is live now (draftNumber where a draft ahead of live numbers it differently): give it to agent_step_update or agent_edit to change the step.",
  input: z.strictObject({
    ref: z.string().trim().min(3).max(200).describe("A step's address or a run's step reference"),
  }),
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
  async run(ctx, args) {
    const { ref } = args as { ref: string };
    const a = parseAddress(ref);
    if (!a) {
      throw new HttpError(
        422,
        "invalid_address",
        "not an address: a step's (A-9b1c3e/5A1) or a run's step (R-1a2b3c/5A1)",
      );
    }
    const out = a.kind === "run" ? await lookRun(ctx, a) : await lookStep(ctx, a);
    return dataResult("lookup", out.summary, out.data);
  },
};

export const ADDRESS_TOOLS: readonly Tool<OpsToolCtx>[] = [lookup];
