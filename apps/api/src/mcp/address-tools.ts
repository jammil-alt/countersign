// Finding a step from what someone brings (owner, 2026-11-30): a step's address
// (`C-4f2a91/A-9b1c3e/v7/5A1`, core process/address.ts), or a run's step (`R-1a2b3c/5A1`) from an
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
async function agentOf(ctx: OpsToolCtx, a: StepParsed): Promise<string> {
  if (a.client) {
    const clients = ctx.session.memberships.filter(
      (m) =>
        ctx.session.servedTenantIds.includes(m.tenantId) &&
        codeMatches(a.client as string, m.tenantId),
    );
    if (clients.length === 0)
      throw new HttpError(404, "not_found", "no client you serve has that code");
    if (clients.length > 1) {
      throw ambiguous(
        "client",
        clients.map((c) => ({ id: c.tenantId, name: c.tenantName ?? c.tenantId })),
      );
    }
    const client = clients[0]?.tenantId as string;
    const { agents } = await route(ctx, routes.opsClientAgents, { params: { id: client } });
    return one("agent of that client", agents, a.agent);
  }
  const { templates } = await route(ctx, routes.opsTemplates, {});
  return one("template", templates, a.agent);
}

function one(what: string, list: readonly { id: string; name: string }[], code: string): string {
  const hits = list.filter((x) => codeMatches(code, x.id));
  if (hits.length === 0) throw new HttpError(404, "not_found", `no ${what} has that code`);
  if (hits.length > 1) throw ambiguous(what, hits);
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
      "not a step's address: C-<client code>/A-<agent code>[/v<version>][/W<workflow>]/<step number>, e.g. C-4f2a91/A-9b1c3e/5A1",
    );
  }
  const found = await stepIn(ctx, a);
  return { agentId: found.agentId, workflowSlug: found.workflowSlug, stepId: found.stepId };
}

/** The agent (or template) an address's codes name, without a step. */
export async function resolveAgentAddress(ctx: OpsToolCtx, text: string): Promise<string> {
  const a = parseAddress(text);
  if (a?.kind !== "step") {
    throw new HttpError(
      422,
      "invalid_address",
      "not an agent's address: C-<client code>/A-<agent code>",
    );
  }
  return agentOf(ctx, a);
}

async function versionOf(ctx: OpsToolCtx, agentId: string, n: number | null) {
  const read = await agentRead(ctx, agentId);
  if (n === null) {
    const v = read.latest ?? read.live;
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

/** Where the step is in the agent's latest version, as an address; null when it is gone. */
function latestAddress(
  read: Awaited<ReturnType<typeof agentRead>>,
  workflowSlug: string,
  stepId: string,
): string | null {
  const latest = read.latest ?? read.live;
  if (!latest) return null;
  const list = (latest.bundle as AgentBundle).workflows ?? [];
  const i = list.findIndex((w) => w.slug === workflowSlug);
  const number =
    i >= 0 ? numberOf((list[i] as { workflow: unknown }).workflow as Json, stepId) : null;
  if (!number) return null;
  return formatAddress({
    clientId: read.agent.tenantId,
    agentId: read.agent.id,
    ...(list.length > 1 ? { workflow: i + 1 } : {}),
    step: number,
  });
}

/** `W` and the workflow's position, when the agent has more than one workflow. */
function workflowPart(
  read: Awaited<ReturnType<typeof agentRead>> | null,
  slug: string | undefined,
): { workflow?: number } {
  const list = ((read?.latest ?? read?.live)?.bundle as AgentBundle | undefined)?.workflows ?? [];
  const i = list.findIndex((w) => w.slug === slug);
  return list.length > 1 && i >= 0 ? { workflow: i + 1 } : {};
}

async function lookStep(ctx: OpsToolCtx, a: StepParsed) {
  const found = await stepIn(ctx, a);
  const wf = (found.bundle.workflows ?? [])[found.workflowIndex];
  const step = found.stepId ? findStep(wf?.workflow, found.stepId) : null;
  const many = (found.bundle.workflows ?? []).length > 1;
  const here = formatAddress({
    clientId: found.read.agent.tenantId,
    agentId: found.agentId,
    version: found.version.version,
    ...(many ? { workflow: found.workflowIndex + 1 } : {}),
    ...(a.step ? { step: a.step } : {}),
  });
  return {
    summary: step
      ? `Step ${a.step} of "${found.read.agent.name}" v${found.version.version}: ${String(step.name ?? step.id)}.`
      : `"${found.read.agent.name}" v${found.version.version}.`,
    data: {
      address: here,
      agent: agentHeader(found.read.agent, ctx),
      version: {
        id: found.version.id,
        version: found.version.version,
        live: found.version.id === found.read.agent.liveVersionId,
      },
      workflow: wf ? { slug: wf.slug, name: wf.name } : null,
      ...(step
        ? {
            step: { id: found.stepId, number: a.step, settings: ownSettings(step) },
            // What agent_step_update and agent_edit take: the step in the latest version.
            latestAddress: latestAddress(found.read, found.workflowSlug, found.stepId),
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
              address:
                agentId && r.version !== null
                  ? formatAddress({
                      clientId: r.run.tenantId,
                      agentId,
                      version: r.version,
                      ...workflowPart(read, r.workflow?.slug),
                      step: a.step as string,
                    })
                  : null,
              latestAddress:
                read && r.workflow && stepId ? latestAddress(read, r.workflow.slug, stepId) : null,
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
    "Find what someone brought: a step's address (C-4f2a91/A-9b1c3e/5A1, with /v7 for a version and /W2 for an agent's 2nd workflow; A-…/… for a template) or a run's step (R-1a2b3c/5A1, or R-1a2b3c alone). Answers the client, agent, version and workflow, the step's settings, and for a run what happened at that step: each attempt's input, output and outcome, its tool calls, the changes it proposed with their before state, and what it waits on. latestAddress is the step in the agent's latest version: give it to agent_step_update or agent_edit to change the step.",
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
        "not an address: a step's (C-4f2a91/A-9b1c3e/5A1) or a run's step (R-1a2b3c/5A1)",
      );
    }
    const out = a.kind === "run" ? await lookRun(ctx, a) : await lookStep(ctx, a);
    return dataResult("lookup", out.summary, out.data);
  },
};

export const ADDRESS_TOOLS: readonly Tool<OpsToolCtx>[] = [lookup];
