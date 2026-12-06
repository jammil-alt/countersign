// An agent's steps and their settings through the MCP server (docs/plan.md §1.34, "Builds and
// step settings"): read every step of a template or client agent, change a step's settings as a
// new draft version, and publish that draft. Each runs the back office's own agent routes as this
// operator (`invokeRoute`: roles, client scope, the bundle's schema and validation, audit), so a
// change made here is a version like one made in the builder (invariant 3), checked the same way.
//
// DECISION (owner, 2026-11-30, replacing 2026-11-24's hold): everything from here. A step's
// settings (agent_step_update), the structure (agent_edit: steps added, removed or moved,
// workflows and their triggers, the agent's own settings), and publishing, a first publish
// included. A change that turns an approval off or lets the agent act is saved as a draft like any
// other and named in the answer; it reaches the client only through agent_publish, whose two-step
// confirm shows it first (invariant 8: the operator's call, made by a person).

import { agentStepSkillPrefix } from "@countersign/agents";
import {
  type AgentBundle,
  classifyChange,
  isUuid,
  parseAddress,
  type RouteSpec,
  routes,
  steps,
} from "@countersign/core";
import { z } from "zod";
import { HttpError, invokeRoute, type RouteInput } from "../http";
import { resolveAgentAddress, resolveStepAddress } from "./address-tools";
import { agentHeader, agentRead, ownSettings } from "./agent-read";
import { CONFIRM_ARG } from "./confirm";
import type { OpsToolCtx } from "./ops-tools";
import { clip, dataResult, UNTRUSTED_CLOSE, UNTRUSTED_OPEN } from "./output";
import type { Tool } from "./protocol";
import { issueFor, useToken } from "./two-step";

const READ = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;
const WRITE = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

const Id = z.string().refine(isUuid, "not an id").describe("A Mezonas id (uuid)");
const AgentId = Id.describe("An agent's id (uuid): agents_list, client_get, or a build's draft");

function route<R extends RouteSpec>(ctx: OpsToolCtx, spec: R, raw: RouteInput = {}) {
  return invokeRoute(ctx.app, ctx.c, ctx.session, spec, raw, ctx.via ?? "mcp");
}

type Json = Record<string, unknown>;
const isObj = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);

/** A step's id, kind and the fields that hold other steps: never set as settings. */
const STRUCTURE = new Set(["id", "kind", "steps", "paths", "otherwise"]);

/** A fork path's own rule and name (`paths.0.when`): settings, not structure (R-c1b84d). */
const PATH_SETTING = /^paths\.(\d+)\.(when|name)$/;

interface Located {
  workflow: { index: number; slug: string; name: string };
  step: Json;
  pointer: (string | number)[];
}

/** Every step of every workflow in the bundle, in run order. */
/**
 * The rules and AI written in the bundle's steps, stored behind them as the agent's own step
 * skills and pinned in its skills, as the workflow builder saves them (stream F): a version whose
 * pins name older text would run that text, and one with none would run nothing.
 */
async function pinWrittenSteps(ctx: OpsToolCtx, agentId: string, bundle: Json): Promise<void> {
  const pins: string[] = [];
  for (const w of (bundle.workflows ?? []) as { workflow?: { schemaVersion?: unknown } }[]) {
    if (w.workflow?.schemaVersion !== 5) continue;
    const stored = await route(ctx, routes.opsStepSkillsStore, {
      params: { id: agentId },
      body: { workflow: w.workflow },
    });
    pins.push(...stored.skills.map((x) => x.pin));
  }
  const def = (bundle.definition ?? {}) as { skills?: { skill: string }[] };
  const own = `custom:${agentStepSkillPrefix(agentId)}`;
  const kept = (def.skills ?? []).filter((x) => !x.skill.startsWith(own));
  bundle.definition = {
    ...def,
    skills: [...kept, ...pins.map((skill) => ({ skill, settings: {} }))],
  };
}

export function stepsOf(bundle: unknown): Located[] {
  const out: Located[] = [];
  const workflows = isObj(bundle) && Array.isArray(bundle.workflows) ? bundle.workflows : [];
  workflows.forEach((w: unknown, index) => {
    if (!isObj(w) || !isObj(w.workflow)) return;
    const wf = w.workflow as { schemaVersion?: number; steps?: unknown };
    if (!Array.isArray(wf.steps)) return;
    const meta = { index, slug: String(w.slug ?? ""), name: String(w.name ?? w.slug ?? "") };
    const locs = steps.stepsWithPointers(wf as Pick<steps.Workflow, "steps">);
    for (const l of locs) out.push({ workflow: meta, step: l.step as Json, pointer: l.pointer });
  });
  return out;
}

/** The value at a pointer under `root`. */
function at(root: unknown, pointer: readonly (string | number)[]): unknown {
  let here: unknown = root;
  for (const seg of pointer) {
    if (here === null || typeof here !== "object") return undefined;
    here = (here as Record<string | number, unknown>)[seg];
  }
  return here;
}

/** The steps (and their paths) a step sits inside, outermost first: "Check amount › Over 5,000". */
function within(workflow: unknown, pointer: readonly (string | number)[]): string[] {
  const out: string[] = [];
  for (let i = 1; i < pointer.length - 1; i++) {
    if (typeof pointer[i] !== "number" || pointer[i - 1] !== "steps") continue;
    const outer = at(workflow, pointer.slice(0, i + 1));
    if (!isObj(outer)) continue;
    let label = String(outer.name || outer.id);
    const next = pointer[i + 1];
    if (next === "paths" && typeof pointer[i + 2] === "number") {
      const p = (outer.paths as Json[] | undefined)?.[pointer[i + 2] as number];
      if (p) label += ` › ${String(p.name || p.id)}`;
    } else if (next === "otherwise") {
      label += " › otherwise";
    }
    out.push(label);
  }
  return out;
}

/** A step's approval: its own `approval.required`, or a v4 check's; null when it has none. */
function approvalOf(step: Json): string | null {
  if (isObj(step.approval)) return String(step.approval.required ?? "required");
  if (isObj(step.checks) && isObj(step.checks.approval)) {
    return String(step.checks.approval.required ?? "required");
  }
  return null;
}

/**
 * What a change from `before` to `after` loosens: an approval turned off or taken away, or the
 * agent moved to act. Empty when it loosens none of these. Said in every answer and preview.
 */
export function loosening(before: unknown, after: unknown): string[] {
  const out: string[] = [];
  const modeOf = (b: unknown) => {
    const d = isObj(b) && isObj(b.definition) ? b.definition : {};
    return isObj(d.permissions) ? String(d.permissions.mode ?? "suggest_only") : "suggest_only";
  };
  if (modeOf(after) === "act" && modeOf(before) !== "act") out.push("moves the agent to act");
  const was = new Map(
    stepsOf(before).map((l) => [`${l.workflow.slug}/${String(l.step.id)}`, l.step] as const),
  );
  for (const l of stepsOf(after)) {
    const old = was.get(`${l.workflow.slug}/${String(l.step.id)}`);
    const now = approvalOf(l.step);
    const then = old ? approvalOf(old) : null;
    const name = String(l.step.name || l.step.id);
    if (now === "not_required" && then !== "not_required") {
      out.push(`turns approval off on "${name}"`);
    } else if (now === null && then !== null) {
      out.push(`takes the approval away from "${name}"`);
    }
  }
  return out;
}

/**
 * Sets one of a step's settings by its key; a fork path's rule or name by its index, which must
 * exist. The reason it can't be set, or null.
 */
export function setStepSetting(step: Json, key: string, value: unknown): string | null {
  const path = PATH_SETTING.exec(key);
  if (!path) {
    setPath(step, key, value);
    return null;
  }
  const target = Array.isArray(step.paths) ? step.paths[Number(path[1])] : undefined;
  if (!isObj(target)) return `the step has no path ${path[1]}`;
  if (value === null) return `${key} can't be removed`;
  target[path[2] as string] = value;
  return null;
}

/**
 * Sets (or, with null, removes) a field by a dotted path such as `checks.approval.required`. A
 * number after a list is its item (`workflow.triggers.0.on.from`); a list is never made an object.
 */
// DECISION (staging, 2026-12-02): `workflow.triggers.0…` turned the triggers list into an object
// `{ "0": … }`, which the step model then refused for any trigger change.
function setPath(target: Json, path: string, value: unknown): void {
  const parts = path.split(".");
  let here: Json | unknown[] = target;
  for (const part of parts.slice(0, -1)) {
    const at = here as Record<string, unknown>;
    const next = at[part];
    if (Array.isArray(next) || isObj(next)) here = next as Json | unknown[];
    else {
      const fresh: Json = {};
      at[part] = fresh;
      here = fresh;
    }
  }
  const last = parts.at(-1) as string;
  const at = here as Record<string, unknown>;
  if (value === null && Array.isArray(here)) here.splice(Number(last), 1);
  else if (value === null) delete at[last];
  else at[last] = value;
}

const Address = z
  .string()
  .trim()
  .min(3)
  .max(200)
  .describe(
    "A step's address instead of agent and step: A-<agent code>[/W<workflow>]/<step number>, as lookup and the back office show it",
  );

/**
 * The arguments with an address read into agent, workflow and step (owner, 2026-11-30): the step's
 * own id, so a change reaches it in the latest version even if its number moved.
 */
async function withAddress(ctx: OpsToolCtx, args: unknown): Promise<Json> {
  const a = { ...(args as Json) };
  if (typeof a.address === "string") {
    const parsed = parseAddress(a.address);
    if (parsed?.kind === "step" && !parsed.step) {
      a.agent = await resolveAgentAddress(ctx, a.address);
    } else {
      const r = await resolveStepAddress(ctx, a.address);
      a.agent = r.agentId;
      a.step ??= r.stepId;
      a.workflow ??= r.workflowSlug;
    }
    delete a.address;
  }
  if (typeof a.agent !== "string") {
    throw new HttpError(422, "invalid_request", "give the agent: agent (its id) or address");
  }
  return a;
}

// ── Tools ────────────────────────────────────────────────────────────────────────────────────

const agentsList: Tool<OpsToolCtx> = {
  name: "agents_list",
  title: "List agents",
  description:
    "A client's agents (with client), or the templates (without): id, name, status, go-live stage, live version and template. Open one's steps with agent_steps.",
  input: z.strictObject({
    client: Id.optional().describe(
      "A client's id (uuid), from clients_list; leave out for templates",
    ),
  }),
  annotations: READ,
  async run(ctx, args) {
    const { client } = args as { client?: string };
    const agents = client
      ? (await route(ctx, routes.opsClientAgents, { params: { id: client } })).agents
      : (await route(ctx, routes.opsTemplates, {})).templates;
    return dataResult(
      "agents_list",
      `${agents.length} ${client ? "agent" : "template"}${agents.length === 1 ? "" : "s"}.`,
      agents.map((a) => ({
        id: a.id,
        name: a.name,
        slug: a.slug,
        kind: a.kind,
        status: a.status,
        stage: a.stage ?? null,
        liveVersionId: a.liveVersionId,
        templateId: a.templateId,
        linked: a.linked,
        testCopy: a.testCopy,
      })),
    );
  },
};

const agentSteps: Tool<OpsToolCtx> = {
  name: "agent_steps",
  title: "An agent's steps and settings",
  description:
    "Every step of an agent (a template or a client agent), workflow by workflow in run order, with each step's settings: kind, input, approval and checks, model, review, skill settings and the rest. version latest (default) reads the newest version, a draft if one is ahead of live; live reads what runs now. With step, only that step, nothing shortened. Also the workflows' triggers and what would stop the draft from publishing.",
  input: z.strictObject({
    agent: AgentId.optional(),
    address: Address.optional(),
    version: z.enum(["latest", "live"]).default("latest"),
    step: z.string().min(1).max(100).optional().describe("One step's id"),
  }),
  annotations: READ,
  async run(ctx, args) {
    const a = (await withAddress(ctx, args)) as {
      agent: string;
      version: "latest" | "live";
      step?: string;
    };
    const read = await agentRead(ctx, a.agent);
    const v = a.version === "live" ? read.live : (read.latest ?? read.live);
    if (!v) throw new HttpError(404, "not_found", `the agent has no ${a.version} version`);
    const isLive = v.id === read.agent.liveVersionId;
    const steps = stepsOf(v.bundle);
    const bundle = v.bundle as AgentBundle;
    const version = {
      id: v.id,
      version: v.version,
      status: v.status,
      live: isLive,
      changeNote: v.changeNote,
      createdAt: v.createdAt,
    };
    const draftAhead = !!read.latest && read.latest.id !== read.agent.liveVersionId;
    if (a.step) {
      const found = steps.filter((l) => l.step.id === a.step);
      if (found.length === 0) throw new HttpError(404, "not_found", "step not found");
      return dataResult("agent_steps", "The step's settings.", {
        agent: agentHeader(read.agent, ctx),
        version,
        steps: found.map((l) => ({
          workflow: l.workflow.slug,
          within: within(bundle.workflows[l.workflow.index]?.workflow, l.pointer),
          settings: ownSettings(l.step),
        })),
      });
    }
    const workflows = (bundle.workflows ?? []).map((w, index) => {
      const wf = w.workflow as unknown as Json;
      return {
        slug: w.slug,
        name: w.name,
        enabled: w.enabled,
        triggers:
          wf.triggers ?? [wf.trigger, ...((wf.moreTriggers as unknown[]) ?? [])].filter(Boolean),
        steps: steps
          .filter((l) => l.workflow.index === index)
          .map((l) => ({
            within: within(wf, l.pointer),
            settings: ownSettings(l.step, 1500),
          })),
      };
    });
    const errors = !isLive && read.latestErrors?.length ? read.latestErrors : [];
    return dataResult(
      "agent_steps",
      `${steps.length} step${steps.length === 1 ? "" : "s"} in v${v.version} (${isLive ? "live" : "a draft, not live"}).${draftAhead && isLive ? " A draft is ahead of live: version latest reads it." : ""}`,
      { agent: agentHeader(read.agent, ctx), version, draftAhead, workflows, errors },
    );
  },
};

const agentStepUpdate: Tool<OpsToolCtx> = {
  name: "agent_step_update",
  title: "Change a step's settings",
  description:
    "Change one step's settings and save it as a new draft version of the agent (the live version keeps running until agent_publish). set maps fields to new values: top level (input, model, review, settings, name, purpose) or dotted (checks.approval.approver, checks.approval.mode; a fork path's rule or name as paths.0.when, paths.0.name); null removes one. Read the step with agent_steps first: an object given whole replaces it. The step's id and kind stay; the steps inside it change with agent_edit. Answers what would stop the draft from publishing and what it loosens against live (an approval turned off, say).",
  input: z.strictObject({
    agent: AgentId.optional(),
    address: Address.optional(),
    step: z.string().min(1).max(100).optional().describe("The step's id"),
    workflow: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe("The workflow's slug, if the step id is in more than one"),
    set: z.record(z.string().min(1).max(200), z.unknown()),
    note: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .optional()
      .describe("The change note (default: what changed)"),
  }),
  annotations: WRITE,
  async run(ctx, args) {
    const a = (await withAddress(ctx, args)) as {
      agent: string;
      step: string;
      workflow?: string;
      set: Record<string, unknown>;
      note?: string;
    };
    if (!a.step) throw new HttpError(422, "invalid_request", "give the step: address, or step");
    ctx.audit.target = { agent: a.agent, step: a.step };
    const keys = Object.keys(a.set);
    if (keys.length === 0) throw new HttpError(422, "invalid_request", "nothing to set");
    const structural = keys.filter(
      (k) => STRUCTURE.has(k.split(".")[0] as string) && !PATH_SETTING.test(k),
    );
    if (structural.length > 0) {
      throw new HttpError(
        422,
        "use_agent_edit",
        `${structural.join(", ")} can't be set here: a step's id and kind stay, and the steps inside it change with agent_edit (add, move, remove); a fork path's rule and name are set as paths.0.when and paths.0.name`,
      );
    }
    const read = await agentRead(ctx, a.agent);
    const base = read.latest ?? read.live;
    if (!base) throw new HttpError(404, "not_found", "the agent has no version yet");
    const bundle = structuredClone(base.bundle) as Json;
    const found = stepsOf(bundle).filter(
      (l) => l.step.id === a.step && (!a.workflow || l.workflow.slug === a.workflow),
    );
    if (found.length === 0) throw new HttpError(404, "not_found", "step not found");
    if (found.length > 1) {
      throw new HttpError(
        422,
        "ambiguous_step",
        `the step is in ${found.map((l) => l.workflow.slug).join(", ")}: give workflow`,
      );
    }
    const [loc] = found as [Located];
    for (const [k, v] of Object.entries(a.set)) {
      const refused = setStepSetting(loc.step, k, v);
      if (refused) throw new HttpError(422, "invalid_request", refused);
    }
    const name = String(loc.step.name || loc.step.id);
    const out = await saveDraft(
      ctx,
      a.agent,
      read,
      base,
      bundle,
      a.note ?? `Changed "${name}": ${keys.join(", ")} (through Claude)`,
    );
    ctx.audit.target = { agent: a.agent, step: a.step, version: out.version.id };
    return dataResult("agent_step_update", out.summary, {
      ...out.data,
      step: { workflow: loc.workflow.slug, settings: ownSettings(loc.step) },
    });
  },
};

/**
 * Saves an edited bundle as the agent's next draft version, with the rules and AI written in its
 * steps stored and pinned, and says what would stop it publishing and what it loosens.
 */
async function saveDraft(
  ctx: OpsToolCtx,
  agentId: string,
  read: Awaited<ReturnType<typeof agentRead>>,
  base: { id: string; bundle: unknown },
  bundle: Json,
  note: string,
) {
  await pinWrittenSteps(ctx, agentId, bundle);
  const saved = await route(ctx, routes.opsSaveVersion, {
    params: { id: agentId },
    body: { bundle, parentVersionId: base.id, changeNote: note.slice(0, 500) },
  });
  const loosens = loosening(read.live?.bundle ?? base.bundle, bundle);
  const vsLive = read.live ? classifyChange(read.live.bundle, bundle) : null;
  const summary = [
    `Saved v${saved.version.version}, a draft: the live version keeps running until it is published.`,
    saved.errors.length > 0
      ? `${saved.errors.length} problem${saved.errors.length === 1 ? "" : "s"} would stop it from publishing (below).`
      : "It would publish: agent_publish previews it.",
    loosens.length > 0 ? `Against live, it ${loosens.join("; ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return {
    version: saved.version,
    summary,
    data: { version: saved.version, errors: saved.errors, loosens, againstLive: vsLive },
  };
}

/** Where a step goes: after or before a step, or inside one (in a path, or its otherwise). */
const Place = z
  .strictObject({
    after: z.string().min(1).max(100).optional(),
    before: z.string().min(1).max(100).optional(),
    into: z.string().min(1).max(100).optional().describe("A fork, for each or repeat step's id"),
    path: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe("With into on a fork: the path's id, or otherwise"),
  })
  .describe("Leave out to put it last in the workflow, before its closing End");

const EditOp = z.discriminatedUnion("op", [
  z.strictObject({
    op: z.literal("set"),
    step: z.string().min(1).max(100),
    set: z.record(z.string().min(1).max(200), z.unknown()),
  }),
  z.strictObject({
    op: z.literal("add"),
    step: z.record(z.string(), z.unknown()).describe("The whole step; id is made if left out"),
    at: Place.optional(),
  }),
  z.strictObject({ op: z.literal("remove"), step: z.string().min(1).max(100) }),
  z.strictObject({ op: z.literal("move"), step: z.string().min(1).max(100), at: Place.optional() }),
  z.strictObject({
    op: z.literal("set_workflow"),
    set: z
      .record(z.string().min(1).max(200), z.unknown())
      .describe("Fields of the workflow entry: name, enabled, workflow.triggers and the rest"),
  }),
  z.strictObject({
    op: z.literal("add_workflow"),
    entry: z
      .record(z.string(), z.unknown())
      .describe("A whole workflow entry: slug, name, enabled, workflow (schemaVersion 5)"),
  }),
  z.strictObject({ op: z.literal("remove_workflow") }),
  z.strictObject({
    op: z.literal("set_agent"),
    set: z
      .record(z.string().min(1).max(200), z.unknown())
      .describe("The bundle's own fields, dotted: definition.permissions.mode and the rest"),
  }),
]);
type EditOp = z.infer<typeof EditOp>;

/** The list a step sits in, inside one workflow, and its index there. */
function listOf(wf: Json, stepId: string): { list: Json[]; index: number } | null {
  const hit = steps
    .stepsWithPointers(wf as Pick<steps.Workflow, "steps">)
    .find((l) => (l.step as { id: string }).id === stepId);
  if (!hit) return null;
  return {
    list: at(wf, hit.pointer.slice(0, -1)) as Json[],
    index: hit.pointer.at(-1) as number,
  };
}

/** Puts a step at a place in the workflow. */
function place(wf: Json, step: Json, where: z.infer<typeof Place> = {}): void {
  const anchor = where.after ?? where.before;
  if (anchor) {
    const found = listOf(wf, anchor);
    if (!found) throw new HttpError(404, "not_found", `no step "${anchor}" in the workflow`);
    found.list.splice(found.index + (where.after ? 1 : 0), 0, step);
    return;
  }
  if (where.into) {
    const found = listOf(wf, where.into);
    const outer = found?.list[found.index];
    if (!outer) throw new HttpError(404, "not_found", `no step "${where.into}" in the workflow`);
    let list: unknown;
    if (where.path === "otherwise") list = (outer.otherwise as Json | undefined)?.steps;
    else if (where.path) {
      list = (outer.paths as Json[] | undefined)?.find((p) => p.id === where.path)?.steps;
    } else list = outer.steps;
    if (!Array.isArray(list)) {
      throw new HttpError(
        422,
        "no_steps_inside",
        `"${where.into}" has no ${where.path ? `path "${where.path}"` : "steps inside"} to put a step in`,
      );
    }
    list.push(step);
    return;
  }
  // Last: before the workflow's closing End, if it has one.
  const top = wf.steps as Json[];
  top.splice(top.at(-1)?.kind === "end" ? top.length - 1 : top.length, 0, step);
}

/**
 * Where a step holds steps but its list is missing: a fork's paths and otherwise, a for each's or a
 * repeat's steps. Every op walks the workflow, so a step added without them broke the next op with
 * a TypeError (Sentry MEZONAS-API-1A); it is refused when added instead.
 */
function missingList(step: Json, where = String(step.name || step.id)): string | null {
  const inner = (list: unknown, at: string): string | null => {
    if (!Array.isArray(list)) return `${at} has no steps list`;
    for (const s of list) {
      const missing = isObj(s) ? missingList(s, `${at} > ${String(s.name || s.id)}`) : null;
      if (missing) return missing;
    }
    return null;
  };
  if (step.kind === "fork") {
    if (!Array.isArray(step.paths)) return `${where} has no paths list`;
    for (const p of step.paths) {
      const missing = inner(
        isObj(p) ? p.steps : undefined,
        `${where}'s path ${String((p as Json)?.id)}`,
      );
      if (missing) return missing;
    }
    return inner(isObj(step.otherwise) ? step.otherwise.steps : undefined, `${where}'s otherwise`);
  }
  if (step.kind === "for_each" || step.kind === "repeat") return inner(step.steps, where);
  return null;
}

function applyOp(bundle: Json, slug: string | undefined, op: EditOp): string {
  const entries = (bundle.workflows ?? []) as Json[];
  if (op.op === "set_agent") {
    const keys = Object.keys(op.set);
    if (keys.some((k) => k === "workflows" || k.startsWith("workflows."))) {
      throw new HttpError(422, "use_workflow_ops", "workflows change with the workflow ops");
    }
    for (const [k, v] of Object.entries(op.set)) setPath(bundle, k, v);
    return `set ${keys.join(", ")}`;
  }
  if (op.op === "add_workflow") {
    const s = String(op.entry.slug ?? "");
    if (entries.some((w) => w.slug === s)) {
      throw new HttpError(409, "duplicate_workflow", `a workflow "${s}" is there already`);
    }
    entries.push(structuredClone(op.entry));
    bundle.workflows = entries;
    return `added workflow ${s}`;
  }
  if (!slug && entries.length !== 1) {
    throw new HttpError(
      422,
      "which_workflow",
      "the agent has more than one workflow: give workflow",
    );
  }
  const entry = slug ? entries.find((w) => w.slug === slug) : entries[0];
  if (!entry) throw new HttpError(404, "not_found", `no workflow "${slug}"`);
  const wf = entry.workflow as Json;
  switch (op.op) {
    case "remove_workflow":
      bundle.workflows = entries.filter((w) => w !== entry);
      return `removed workflow ${String(entry.slug)}`;
    case "set_workflow": {
      if (Object.keys(op.set).some((k) => k === "slug" || k === "workflow.steps")) {
        throw new HttpError(
          422,
          "use_step_ops",
          "a workflow's slug stays; its steps change with step ops",
        );
      }
      for (const [k, v] of Object.entries(op.set)) setPath(entry, k, v);
      return `set ${Object.keys(op.set).join(", ")} on ${String(entry.slug)}`;
    }
    case "set": {
      const found = listOf(wf, op.step);
      const step = found?.list[found.index];
      if (!step) throw new HttpError(404, "not_found", `no step "${op.step}"`);
      const structural = Object.keys(op.set).filter(
        (k) => STRUCTURE.has(k.split(".")[0] as string) && !PATH_SETTING.test(k),
      );
      if (structural.length > 0) {
        throw new HttpError(
          422,
          "use_step_ops",
          `${structural.join(", ")}: a step's id and kind stay, and the steps inside it change with add, move and remove`,
        );
      }
      for (const [k, v] of Object.entries(op.set)) {
        const refused = setStepSetting(step, k, v);
        if (refused) throw new HttpError(422, "invalid_request", refused);
      }
      return `set ${Object.keys(op.set).join(", ")} on ${String(step.name || step.id)}`;
    }
    case "add": {
      const step: Json = { ...structuredClone(op.step), id: op.step.id ?? crypto.randomUUID() };
      const missing = missingList(step);
      if (missing) {
        throw new HttpError(422, "invalid_request", `${missing}: give it one, even if empty ([])`);
      }
      if (listOf(wf, String(step.id))) {
        throw new HttpError(409, "duplicate_id", `a step "${String(step.id)}" is there already`);
      }
      place(wf, step, op.at);
      return `added ${String(step.name || step.id)} (${String(step.id)})`;
    }
    case "remove": {
      const found = listOf(wf, op.step);
      if (!found) throw new HttpError(404, "not_found", `no step "${op.step}"`);
      const [gone] = found.list.splice(found.index, 1) as [Json];
      return `removed ${String(gone.name || gone.id)}`;
    }
    case "move": {
      const found = listOf(wf, op.step);
      if (!found) throw new HttpError(404, "not_found", `no step "${op.step}"`);
      const [step] = found.list.splice(found.index, 1) as [Json];
      if (op.at?.into && listOf({ steps: [step] }, op.at.into)) {
        throw new HttpError(422, "into_itself", "a step can't be moved inside itself");
      }
      place(wf, step, op.at);
      return `moved ${String(step.name || step.id)}`;
    }
  }
}

const agentEdit: Tool<OpsToolCtx> = {
  name: "agent_edit",
  title: "Edit an agent",
  description:
    "Change an agent (a template or a client agent) and save it as one new draft version: ops run in order on the latest version. set changes a step's settings (as agent_step_update); add puts a whole step at a place (after or before a step, into a fork's path or otherwise, or into a for each or repeat; last in the workflow if no place), with its id kept or made; remove and move take a step's id; set_workflow changes the workflow entry (name, enabled, workflow.triggers); add_workflow and remove_workflow add or take away a whole workflow; set_agent changes the bundle's own fields (definition.permissions.mode and the rest). workflow names the workflow by slug when the agent has more than one. Read the agent with agent_steps first, and keep step ids: merges depend on them. Answers what would stop the draft publishing and what it loosens against live; agent_publish makes it live.",
  input: z.strictObject({
    agent: AgentId.optional(),
    address: Address.optional().describe(
      "Instead of agent: an agent's or a step's address (its workflow is taken from it)",
    ),
    workflow: z.string().min(1).max(100).optional().describe("The workflow's slug"),
    ops: z.array(EditOp).min(1).max(50),
    note: z.string().trim().min(1).max(500).optional().describe("The change note"),
  }),
  annotations: WRITE,
  async run(ctx, args) {
    const a = (await withAddress(ctx, args)) as {
      agent: string;
      workflow?: string;
      ops: EditOp[];
      note?: string;
    };
    ctx.audit.target = { agent: a.agent };
    const read = await agentRead(ctx, a.agent);
    const base = read.latest ?? read.live;
    if (!base) throw new HttpError(404, "not_found", "the agent has no version yet");
    const bundle = structuredClone(base.bundle) as Json;
    const done = a.ops.map((op) => applyOp(bundle, a.workflow, op));
    const out = await saveDraft(
      ctx,
      a.agent,
      read,
      base,
      bundle,
      a.note ?? `${done.join("; ")} (through Claude)`,
    );
    ctx.audit.target = { agent: a.agent, version: out.version.id };
    return dataResult("agent_edit", `${done.join("; ")}. ${out.summary}`, out.data);
  },
};

const agentPublish: Tool<OpsToolCtx> = {
  name: "agent_publish",
  title: "Publish an agent's draft",
  description:
    "Publish the agent's latest draft version, so it runs from now on in place of the live one, or, for an agent never published, as its first live version. The draft must validate. Publishing a template changes no client agent. Two steps: call it without confirm_token to see the change (and anything it loosens: an approval turned off, the agent let act) and get a token; then call it again with the same agent and that confirm_token.",
  input: z.strictObject({
    agent: AgentId,
    [CONFIRM_ARG]: z
      .string()
      .min(1)
      .max(4000)
      .optional()
      .describe("From the first call's answer; leave out to preview"),
  }),
  annotations: { ...WRITE, destructiveHint: true },
  async run(ctx, args) {
    const a = args as { agent: string; [CONFIRM_ARG]?: string };
    ctx.audit.target = { agent: a.agent };
    const read = await agentRead(ctx, a.agent);
    const { live, latest } = read;
    if (!latest || latest.id === live?.id) {
      throw new HttpError(409, "nothing_to_publish", "no draft is ahead of the live version");
    }
    ctx.audit.target = { agent: a.agent, version: latest.id };
    if (read.latestErrors?.length) {
      throw new HttpError(
        422,
        "invalid_bundle",
        `v${latest.version} doesn't validate: ${read.latestErrors.length} problem${read.latestErrors.length === 1 ? "" : "s"}; agent_steps lists them`,
        read.latestErrors,
      );
    }
    // The token is bound to the draft it previewed: a newer draft saved since needs a new preview.
    const bound = { agent: a.agent, version: latest.id };
    const token = a[CONFIRM_ARG];
    if (!token) {
      const loosens = loosening(live?.bundle ?? null, latest.bundle);
      const diff = live
        ? await route(ctx, routes.opsVersionDiff, {
            params: { id: a.agent, vid: latest.id },
            query: { against: live.id },
          })
        : null;
      const change = live ? classifyChange(live.bundle, latest.bundle) : null;
      const issued = await issueFor(ctx, "agent_publish", bound);
      const who =
        read.agent.kind === "template"
          ? "It is a template: no client agent changes until one takes the update."
          : "It runs for the client from the next run.";
      return dataResult(
        "agent_publish",
        [
          live
            ? `Preview, nothing changed yet. This will publish v${latest.version} of "${read.agent.name}" in place of v${live.version}, as you, in Mezonas ${ctx.config.environment}. ${who}`
            : `Preview, nothing changed yet. This is "${read.agent.name}"'s first publish: v${latest.version} becomes its live version, as you, in Mezonas ${ctx.config.environment}. ${who}`,
          loosens.length > 0
            ? `It loosens: it ${loosens.join("; ")}. Confirm only if that is meant.`
            : "",
          change?.class === "never"
            ? `Our check reads it as a change that loosens or may loosen something: ${change.reasons.join("; ")}. Look before you confirm.`
            : change
              ? "Our check reads it as a change that loosens nothing."
              : "",
          issued.offer,
        ]
          .filter(Boolean)
          .join("\n"),
        {
          agent: agentHeader(read.agent, ctx),
          from: live ? { id: live.id, version: live.version } : null,
          to: { id: latest.id, version: latest.version, changeNote: latest.changeNote },
          loosens,
          check: change,
          changes: diff ? clip(diff.changes, 12_000) : null,
        },
      );
    }
    await useToken(ctx, "agent_publish", bound, token);
    const out = await route(ctx, routes.opsPublish, { params: { id: a.agent, vid: latest.id } });
    ctx.audit.outcome = "done";
    return dataResult("agent_publish", `Published v${out.version.version}.`, {
      version: out.version,
    });
  },
};

const agentExport: Tool<OpsToolCtx> = {
  name: "agent_export",
  title: "Export an agent and its group",
  description:
    "Writes the send-up file (docs/environments-plan.md §6) for an agent and every agent connected to it by handoffs, and keeps it in storage. The answer is its id, hash, a download link good for 15 minutes and a summary of the agents in it (bundles with hashes, origin, the skills and browser scripts they use, what they need). Give the link to agent_import in the other environment. A client that can't reach the link asks with inline true: the answer then also carries the whole file as JSON, to save, and to give to agent_import or agent_pull as file. By default each agent is sent at its live version; drafts true sends every agent of the group at its newest version, a draft ahead of live included (each entry's versionId says which). Platform agents are left out; a template's test copy isn't sent; a client in HIPAA mode is refused. version sends another version of the chosen agent; only (agent ids) sends just those agents of the group. The summary warns when a field has a secret-looking name.",
  input: z.strictObject({
    agent: AgentId,
    version: Id.optional().describe("A version id of the chosen agent, instead of its live one"),
    drafts: z
      .boolean()
      .optional()
      .describe("Send every agent at its newest version, drafts included"),
    only: z
      .array(Id)
      .max(50)
      .optional()
      .describe("Agent ids of the group to send; the rest stay out"),
    inline: z
      .boolean()
      .optional()
      .describe("Also answer with the whole file as JSON (the link stays)"),
  }),
  annotations: READ,
  async run(ctx, args) {
    const a = args as {
      agent: string;
      version?: string;
      drafts?: boolean;
      only?: string[];
      inline?: boolean;
    };
    const answer = await route(ctx, routes.opsAgentExport, {
      params: { id: a.agent },
      query: {
        ...(a.version ? { version: a.version } : {}),
        ...(a.drafts ? { drafts: "1" } : {}),
        ...(a.only?.length ? { only: a.only.join(",") } : {}),
        ...(a.inline ? { with: "file" } : {}),
      },
    });
    const { file, ...out } = answer as Record<string, unknown>;
    const agents = (out.agents ?? []) as { slug: string }[];
    const warnings = (out.warnings ?? []) as string[];
    return dataResult(
      "agent_export",
      `${agents.length} agent${agents.length === 1 ? "" : "s"} in the file: ${agents.map((x) => x.slug).join(", ")}. Give downloadUrl to agent_import in the other environment; it works for 15 minutes.${warnings.length ? ` Warning: ${warnings.join(", ")} have secret-looking names; the file carries them as they are.` : ""}`,
      out,
      // The file whole and as it is (scrubbing would break its hashes), in its own fenced block.
      file === undefined
        ? []
        : [
            {
              type: "text",
              text: `The send-up file, to save as it is:\n${UNTRUSTED_OPEN} source="mezonas:agent_export_file">\n${JSON.stringify(file).replace(/</g, "\\u003c").replace(/>/g, "\\u003e")}\n${UNTRUSTED_CLOSE}`,
            },
          ],
    );
  },
};

export const AGENT_TOOLS: readonly Tool<OpsToolCtx>[] = [
  agentsList,
  agentSteps,
  agentStepUpdate,
  agentEdit,
  agentPublish,
  agentExport,
];
