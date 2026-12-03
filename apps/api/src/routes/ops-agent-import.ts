// Sending up (docs/environments-plan.md §6): a send-up file brought from the other environment,
// landed here as drafts, and the drafts one import made published together.
//
// The import refuses, changing nothing, on: a file core can't read (format, schema, hashes, a
// skill it doesn't carry); anything it needs that isn't here; a definition the shared validator
// refuses with this environment's registries (invariants 4, 5); a handoff that no longer lands,
// either way (§4); a client in HIPAA mode. Every write happens in the request's one transaction,
// so a refusal thrown after skills were made rolls them back too. An agent with a counterpart here
// (by `origin`) is merged three ways into a new draft on top of its live version, which keeps
// running; a new agent comes in as a new template or client agent whose first version is the
// draft. Approvals never come in looser than here (invariant 8).
//
// DECISION (environments plan §2, E5): the import and its publish write versions and skills
// through the registry here, never through the back office's save routes, so production's
// AGENT_FLOW_LOCK (which refuses flow changes on those routes) never refuses a send-up: the
// send-up is how flow reaches production. Neither route is one the lock turns off.

import {
  type AgentRow,
  AgentsError,
  type AgentVersionRow,
  agentStepSkillPrefix,
  createClientAgent,
  createSkill,
  createSkillVersion,
  createTemplate,
  createVersion,
  getAgent,
  getVersion,
  publish,
  publishSkill,
  publishStepSkills,
  validateForPublish,
} from "@countersign/agents";
import { globalFetch, timeoutSignal } from "@countersign/connectors";
import {
  type AgentBundle,
  type AgentCopyFile,
  AgentOrigin,
  type ApprovalReset,
  bundleHash,
  type CopyAgentEntry,
  type CopyNeeds,
  type CopyRefusal,
  checkDownstream,
  checkNeeds,
  checkUpstream,
  complianceOf,
  customSkillRefs,
  hashJson,
  importNeeds,
  type MergeConflict,
  matchSkillVersions,
  mergeForImport,
  parseSkillRef,
  prepareNewAgent,
  type Resolution,
  readCopyFile,
  routes,
  SkillDefinition,
  skillIdHere,
  steps,
  uuidv7,
  withBaseSwaps,
} from "@countersign/core";
import { agent, agentVersion, skill, skillVersion, type Tx, tenant } from "@countersign/db";
import { knownModelIds, PREVIOUS_PRICES } from "@countersign/llm";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Hono } from "hono";
import { auditInTx } from "../audit";
import { liveOnPublish } from "../build/live";
import { type AppEnv, ensureClient, type HandlerCtx, HttpError, mount, notFound } from "../http";
import { assertLoopTestsPass, isLoopSkill } from "../testbench/gate";
import { versionSummary } from "./mappers";

/** This environment's name, as an exported file's `source.environment` and `origin` hold it. */
// DECISION: a local environment (development) plays production, the side a send-up lands on, so
// the import can be run and tested there; origins name only staging or production.
const thisEnvironment = (env: { ENVIRONMENT?: string | undefined }): string => {
  const name = env.ENVIRONMENT?.trim().toLowerCase() || "development";
  return name === "development" ? "production" : name;
};

/** A refusal of the import: core's, or one of the import's own (codes are strings on the wire). */
export type ImportRefusal = Omit<CopyRefusal, "code"> & { code: string };

export const refuse = (refusals: readonly ImportRefusal[]): HttpError =>
  new HttpError(
    422,
    "import_refused",
    `The import was refused, and nothing changed: ${refusals.length} ${refusals.length === 1 ? "problem" : "problems"}. ${refusals[0]?.message ?? ""}`,
    { refusals },
  );

type Ctx = HandlerCtx<typeof routes.opsAgentImport>;

/** How this agent's step skills are renamed: the exported agent's and its template's, for here. */
export const renameFor = (p: Pick<Plan, "agentId" | "entry">) => ({
  prefix: agentStepSkillPrefix(p.agentId),
  from: [p.entry.agentId, ...(p.entry.templateId ? [p.entry.templateId] : [])],
});

/** One agent of the file and where it lands here. */
interface Plan {
  entry: CopyAgentEntry;
  kind: "template" | "client";
  /** The agent here: the counterpart, or the id made for a new one. */
  agentId: string;
  tenantId: string | null;
  counterpart: AgentRow | null;
  /** The merge's base (the version pulled) and ours (the live version here). */
  base: AgentVersionRow | null;
  ours: AgentVersionRow | null;
  bundle?: AgentBundle;
  conflicts: MergeConflict[];
  approvals: ApprovalReset[];
  /** What the merged draft loosens against live, in words (core's classifyChange). */
  widenings: string[];
}

// ── Skills ──────────────────────────────────────────────────────────────────────────────────────

const skillRowsBySlug = (tx: Tx, tenantId: string | null, slug: string) =>
  tx
    .select()
    .from(skill)
    .where(
      and(
        tenantId === null ? isNull(skill.tenantId) : eq(skill.tenantId, tenantId),
        eq(skill.slug, slug),
      ),
    )
    .then((rows) => rows[0]);

/**
 * Where a skill the agent names is kept here: a step's own skill in the agent's scope (the
 * client's, or shared for a template), as a run looks it up; any other in the client's own skill
 * of that slug, else the shared one.
 */
// DECISION: a `custom:` skill that is new here is made where the agent is: the client's own for
// a client agent (it reaches no other client), shared for a template. One that exists here keeps
// its scope, and a new version is made in it only when no version has the same hash.
async function skillScope(
  tx: Tx,
  id: string,
  plan: Pick<Plan, "kind" | "tenantId">,
  prefix: string,
  ownScopeOnly = false,
): Promise<{ tenantId: string | null; row: typeof skill.$inferSelect | undefined }> {
  const slug = id.slice("custom:".length);
  if (plan.kind === "template" || slug.startsWith(prefix) || ownScopeOnly) {
    return { tenantId: plan.tenantId, row: await skillRowsBySlug(tx, plan.tenantId, slug) };
  }
  const own = await skillRowsBySlug(tx, plan.tenantId, slug);
  if (own) return { tenantId: plan.tenantId, row: own };
  const shared = await skillRowsBySlug(tx, null, slug);
  return shared ? { tenantId: null, row: shared } : { tenantId: plan.tenantId, row: undefined };
}

/**
 * The file's skill versions this agent names, lined up with this environment's (by hash), the
 * missing ones made here as drafts. Returns each reference's number here, as the file names it.
 */
export async function landSkills(
  ctx: Pick<Ctx, "tx" | "session" | "services">,
  file: AgentCopyFile,
  plan: Pick<Plan, "agentId" | "entry" | "kind" | "tenantId">,
  refusals: ImportRefusal[],
  // DECISION (hard rule on staging data): a pull never reads or writes a shared (tenant-null)
  // skill: a version staging lacks lands as the stand-in's own skill of that slug.
  options: { ownScopeOnly?: boolean } = {},
): Promise<Map<string, number>> {
  const own = options.ownScopeOnly === true;
  const { tx } = ctx;
  const rename = renameFor(plan);
  const prefix = rename.prefix;
  const named = new Set(customSkillRefs(plan.entry.bundle).map((r) => parseSkillRef(r).id));
  const here: { id: string; version: number; hash: string }[] = [];
  for (const id of new Set(file.skills.map((s) => s.id).filter((id) => named.has(id)))) {
    const idHere = skillIdHere(id, rename);
    const { row } = await skillScope(tx, idHere, plan, prefix, own);
    if (!row) continue;
    const versions = await tx
      .select({ version: skillVersion.version, hash: skillVersion.definitionHash })
      .from(skillVersion)
      .where(eq(skillVersion.skillId, row.id));
    for (const v of versions) here.push({ id: idHere, version: v.version, hash: v.hash });
  }
  const matched = await matchSkillVersions({
    bundle: plan.entry.bundle,
    skills: file.skills,
    here,
    stepSkills: rename,
  });
  const { numbers, create } = matched;
  // Another agent's step skill, or two skills that would be one here: nothing is made.
  for (const r of matched.refusals) refusals.push({ ...r, agent: plan.entry.slug });
  if (matched.refusals.length > 0) return numbers;
  for (const { from, skill: s } of create) {
    const { tenantId, row } = await skillScope(tx, s.id, plan, prefix, own);
    try {
      // Two of the file's versions may land on one here (a template's step skill and the agent's
      // own, both renamed for the agent here): the second reuses the first when they are the same.
      const same = row
        ? (
            await tx
              .select({ version: skillVersion.version })
              .from(skillVersion)
              .where(
                and(
                  eq(skillVersion.skillId, row.id),
                  // As stored: the file's definition with the schema's defaults (an export carries
                  // them already; this keeps a file without them from making a copy of one here).
                  eq(
                    skillVersion.definitionHash,
                    await hashJson(SkillDefinition.parse(s.definition)),
                  ),
                ),
              )
              .orderBy(desc(skillVersion.version))
              .limit(1)
          )[0]
        : undefined;
      if (same) {
        numbers.set(from, same.version);
        continue;
      }
      const changeNote = `Imported from ${file.source.environment} (${from})`;
      const v = row
        ? await createSkillVersion(tx, {
            skillId: row.id,
            definition: s.definition,
            authorId: ctx.session.user.id,
            changeNote,
            tools: ctx.services.platform.tools,
          })
        : (
            await createSkill(tx, {
              tenantId,
              definition: s.definition,
              authorId: ctx.session.user.id,
              changeNote,
              tools: ctx.services.platform.tools,
            })
          ).version;
      numbers.set(from, v.version);
    } catch (error) {
      if (!(error instanceof AgentsError)) throw error;
      refusals.push({
        code: "invalid_skill",
        agent: plan.entry.slug,
        subject: from,
        message: `${plan.entry.name} uses the skill ${from}, which doesn't validate here: ${error.message}`,
      });
    }
  }
  return numbers;
}

// ── The import ──────────────────────────────────────────────────────────────────────────────────

const newestVersion = (tx: Tx, agentId: string, authorType?: "import") =>
  tx
    .select()
    .from(agentVersion)
    .where(
      authorType
        ? and(eq(agentVersion.agentId, agentId), eq(agentVersion.authorType, authorType))
        : eq(agentVersion.agentId, agentId),
    )
    .orderBy(desc(agentVersion.version))
    .limit(1)
    .then((rows) => rows[0] ?? null);

/**
 * The agent here a file's agent is the same agent as, with the merge's base; null for a new one.
 * Either its origin is here (it was pulled from that agent, at that version), or an agent here
 * came from it (an earlier import: `agent.origin` names it). The base is the later of the version
 * it was pulled at and the version the last import made.
 */
// DECISION (E3b review): after an import, the agent here records where its latest import came
// from in `origin` (that agent and version there), new or merged. So a second send-up of an agent
// built on staging merges into the first one's copy, on the version that import made, rather than
// landing beside it; and a pull after an import (newer, so a later base) still wins. Looked for in
// the client named (or among templates) only, so the same agent may be sent to two clients.
async function counterpartOf(
  ctx: Ctx,
  file: AgentCopyFile,
  entry: CopyAgentEntry,
  here: string,
  refusals: ImportRefusal[],
): Promise<{ row: AgentRow; base: AgentVersionRow } | null | "refused"> {
  const { tx } = ctx;
  const origin = entry.origin;
  let row: AgentRow | undefined;
  let pulled: AgentVersionRow | null = null;
  if (origin && origin.environment === here) {
    [row] = await tx.select().from(agent).where(eq(agent.id, origin.agentId));
    if (!row || (row.tenantId !== null && !ctx.tenantIds.includes(row.tenantId))) {
      refusals.push({
        code: "origin_missing",
        agent: entry.slug,
        subject: origin.agentId,
        message: `${entry.name} came from an agent here that we can't find (${origin.agentId}).`,
      });
      return "refused";
    }
    [pulled = null] = await tx
      .select()
      .from(agentVersion)
      .where(and(eq(agentVersion.id, origin.versionId), eq(agentVersion.agentId, row.id)));
    if (!pulled) {
      refusals.push({
        code: "origin_missing",
        agent: entry.slug,
        subject: origin.versionId,
        message: `${entry.name} was pulled at a version of ${row.name} that isn't here (${origin.versionId}).`,
      });
      return "refused";
    }
  }
  if (!row) {
    const scope =
      entry.kind === "template"
        ? isNull(agent.tenantId)
        : ctx.body.clientId
          ? eq(agent.tenantId, ctx.body.clientId)
          : undefined;
    if (entry.kind === "client" && !scope) return null;
    [row] = await tx
      .select()
      .from(agent)
      .where(
        and(
          scope,
          sql`${agent.origin}->>'environment' = ${file.source.environment}`,
          sql`${agent.origin}->>'agentId' = ${entry.agentId}`,
        ),
      )
      .limit(1);
    if (!row) return null;
  }
  const copied =
    row.origin?.environment === file.source.environment && row.origin.agentId === entry.agentId
      ? await newestVersion(tx, row.id, "import")
      : null;
  const base = [pulled, copied]
    .filter((v): v is AgentVersionRow => v !== null)
    .sort((a, b) => b.version - a.version)[0];
  if (!base) return null;
  return { row, base };
}

/** Where each agent of the file lands: its counterpart here (by origin), or a new agent. */
async function planLandings(
  ctx: Ctx,
  file: AgentCopyFile,
  refusals: ImportRefusal[],
): Promise<{ plans: Plan[]; clientId: string | null }> {
  const { tx } = ctx;
  const here = thisEnvironment(ctx.services.env);
  const plans: Plan[] = [];
  const clients = new Set<string>();
  for (const entry of file.agents) {
    const base = { entry, conflicts: [], approvals: [], widenings: [] };
    const found = await counterpartOf(ctx, file, entry, here, refusals);
    if (found === "refused") continue;
    if (found) {
      const { row, base: from } = found;
      if (row.slug !== entry.slug) {
        refusals.push({
          code: "origin_slug",
          agent: entry.slug,
          message: `${entry.name} is ${entry.slug} in the file but ${row.slug} here: handoffs find agents by slug, so it can't change on the way.`,
        });
        continue;
      }
      if (row.kind !== entry.kind) {
        refusals.push({
          code: "origin_kind",
          agent: entry.slug,
          message: `${entry.name} is a ${entry.kind} in the file but a ${row.kind} here.`,
        });
        continue;
      }
      // DECISION: ours is the live version; an agent never published here merges onto its newest.
      const ours = row.liveVersionId
        ? await getVersion(tx, row.liveVersionId)
        : await newestVersion(tx, row.id);
      if (row.tenantId) clients.add(row.tenantId);
      plans.push({
        ...base,
        kind: row.kind,
        agentId: row.id,
        tenantId: row.tenantId,
        counterpart: row,
        base: from,
        ours,
      });
      continue;
    }
    plans.push({
      ...base,
      kind: entry.kind,
      agentId: uuidv7(),
      tenantId: null,
      counterpart: null,
      base: null,
      ours: null,
    });
  }
  // DECISION: one import lands its client agents in one client: handoffs find agents by slug
  // within a client. A counterpart's client is where it lands; `clientId`, when given, must agree.
  const wanted = ctx.body.clientId;
  if (wanted) clients.add(wanted);
  if (clients.size > 1) {
    refusals.push({
      code: "several_clients",
      message:
        "The file's agents belong to more than one client here; send each client's agents on their own.",
    });
  }
  const clientId = [...clients][0] ?? null;
  for (const p of plans) {
    if (p.kind !== "client" || p.counterpart) continue;
    if (!clientId) {
      refusals.push({
        code: "client_required",
        agent: p.entry.slug,
        message: `${p.entry.name} is a client agent new here: say which client it goes to.`,
      });
      continue;
    }
    p.tenantId = clientId;
  }
  if (clientId) {
    ensureClient(ctx, clientId);
    const [t] = await tx
      .select({ settings: tenant.settings })
      .from(tenant)
      .where(eq(tenant.id, clientId));
    if (!t) throw notFound("client");
    if (complianceOf(t.settings as Record<string, unknown>).hipaa) {
      refusals.push({
        code: "hipaa",
        subject: clientId,
        message: "This client is in HIPAA mode: agents aren't copied into it.",
      });
    }
  }
  // A new agent whose slug is taken here (in its client, or among templates) would collide.
  for (const p of plans) {
    if (p.counterpart || (p.kind === "client" && !p.tenantId)) continue;
    const [taken] = await tx
      .select({ id: agent.id })
      .from(agent)
      .where(
        and(
          p.tenantId === null ? isNull(agent.tenantId) : eq(agent.tenantId, p.tenantId),
          eq(agent.slug, p.entry.slug),
        ),
      );
    if (!taken) continue;
    refusals.push({
      code: "slug_taken",
      agent: p.entry.slug,
      message: `An agent called ${p.entry.slug} is already here and didn't come from this one.`,
    });
  }
  return { plans, clientId };
}

/** The most a fetched file may hold. */
const FILE_MAX_BYTES = 8 * 1024 * 1024;
/** How long a file link may take. */
const FETCH_TIMEOUT_MS = 15_000;

/** The Mezonas environments a file is fetched from: the other one, and this one (tests on staging). */
const FILE_ORIGINS = ["https://staging.mezonas.com", "https://app.mezonas.com"];

/**
 * The file: given in the body (the web's upload), or fetched from `url` (the MCP tool, so the file
 * never passes through the model).
 */
// DECISION (E3b review): a `url` is fetched only from a Mezonas environment (staging, production,
// or this one's APP_ORIGIN), with no redirects and at most 8 MB, inside the request: the file is a
// few hundred KB and the export's signed link answers at once.
async function fileFrom(ctx: Ctx): Promise<unknown> {
  const { file, url } = ctx.body;
  if ((file === undefined) === (url === undefined)) {
    throw new HttpError(
      422,
      "invalid_body",
      "send the file, or the url to fetch it from (one of them)",
    );
  }
  if (url === undefined) return file;
  return fetchFile(ctx.services, url);
}

/** The file at a Mezonas link (see `fileFrom`); the pull fetches the same way. */
export async function fetchFile(services: Ctx["services"], url: string): Promise<unknown> {
  const fail = (code: string, message: string) => refuse([{ code, subject: url, message }]);
  const env = services.env;
  const allowed = new Set([
    ...FILE_ORIGINS,
    ...(env.APP_ORIGIN ? [new URL(env.APP_ORIGIN).origin] : []),
  ]);
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.origin !== env.APP_ORIGIN) {
    throw fail("url_not_allowed", "The file's link isn't a Mezonas link.");
  }
  if (!allowed.has(parsed.origin))
    throw fail("url_not_allowed", "The file's link isn't a Mezonas link.");
  const fetch = services.deps.fetch?.(env) ?? globalFetch();
  let res: Awaited<ReturnType<typeof fetch>>;
  try {
    // Workers reject `redirect: "error"`: ask for the redirect and refuse it below.
    res = await fetch(url, { redirect: "manual", signal: timeoutSignal(FETCH_TIMEOUT_MS) });
  } catch {
    throw fail("fetch_failed", "We couldn't fetch the file from its link.");
  }
  if (res.status >= 300 && res.status < 400) {
    throw fail("url_not_allowed", "The file's link redirects, and we don't follow redirects.");
  }
  if (!res.ok) {
    throw fail(
      "fetch_failed",
      `The file's link answered ${res.status}: it may have expired (export it again).`,
    );
  }
  const declared = Number(res.headers.get("content-length") ?? "");
  if (Number.isFinite(declared) && declared > FILE_MAX_BYTES) {
    throw fail("file_too_large", "The file is larger than 8 MB.");
  }
  // Read in chunks where the body streams, so the cap holds in bytes without reading it all.
  let text: string;
  try {
    const reader = res.body?.getReader();
    if (reader) {
      const chunks: Uint8Array[] = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value?.byteLength ?? 0;
        if (size > FILE_MAX_BYTES) {
          await reader.cancel();
          throw fail("file_too_large", "The file is larger than 8 MB.");
        }
        if (value) chunks.push(value);
      }
      const bytes = new Uint8Array(size);
      let at = 0;
      for (const c of chunks) {
        bytes.set(c, at);
        at += c.byteLength;
      }
      text = new TextDecoder().decode(bytes);
    } else {
      text = await res.text();
      if (new TextEncoder().encode(text).byteLength > FILE_MAX_BYTES) {
        throw fail("file_too_large", "The file is larger than 8 MB.");
      }
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw fail("fetch_failed", "We couldn't read the file from its link.");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw fail("invalid_file", "The file at that link isn't JSON.");
  }
}

/** The pinned `custom:` references of `bundle` that are Loop versions still drafts here. */
export async function draftLoopRefs(tx: Tx, p: Plan, bundle: AgentBundle): Promise<string[]> {
  const out: string[] = [];
  for (const ref of customSkillRefs(bundle)) {
    const { id, version } = parseSkillRef(ref);
    if (version === null) continue;
    const slug = id.slice("custom:".length);
    const s =
      (p.tenantId ? await skillRowsBySlug(tx, p.tenantId, slug) : undefined) ??
      (await skillRowsBySlug(tx, null, slug));
    if (!s) continue;
    const [v] = await tx
      .select({ status: skillVersion.status, definition: skillVersion.definition })
      .from(skillVersion)
      .where(and(eq(skillVersion.skillId, s.id), eq(skillVersion.version, version)));
    if (v?.status === "draft" && isLoopSkill(v.definition)) out.push(ref);
  }
  return out;
}

/** What this environment has, for `checkNeeds`. */
export function environmentHas(ctx: Pick<Ctx, "services">) {
  const { platform } = ctx.services;
  return {
    tools: new Set(platform.tools.list().map((t) => t.spec.id)),
    skills: new Set(platform.catalog.list().map((s) => s.id)),
    connectors: new Set(platform.connectors.list().map((c) => c.manifest.id)),
    packs: new Set(platform.packs.map((p) => p.manifest.id)),
    // A model retired from the pickers still runs here (it is priced), so it is here.
    models: new Set([...knownModelIds(), ...Object.keys(PREVIOUS_PRICES)]),
    // DECISION: the Worker doesn't know which commits its release holds, so the release isn't
    // checked on its own; everything the release would bring (tools, skills, connectors, packs,
    // models, step kinds) is.
  };
}

/** The file's needs, recomputed from its bundles and skills here (no hash covers `needs`). */
export function needsOf(ctx: Pick<Ctx, "services">, file: AgentCopyFile): CopyNeeds {
  const { platform } = ctx.services;
  const tools = Object.fromEntries(platform.tools.list().map((t) => [t.spec.id, t.spec]));
  const connectors = new Set(platform.connectors.list().map((c) => c.manifest.id));
  return importNeeds(file, { tools, connectors });
}

async function importFile(ctx: Ctx) {
  const { tx, services, session } = ctx;
  const read = await readCopyFile(await fileFrom(ctx));
  if (!read.file) throw refuse(read.refusals);
  const file = read.file;

  const refusals: ImportRefusal[] = [];
  if (!AgentOrigin.shape.environment.safeParse(file.source.environment).success) {
    throw refuse([
      {
        code: "unknown_source",
        subject: file.source.environment,
        message: `This file came from ${file.source.environment}; we take agents from staging or production.`,
      },
    ]);
  }
  const { plans, clientId } = await planLandings(ctx, file, refusals);
  for (const p of plans)
    p.entry = {
      ...p.entry,
      bundle: ownStepSkillsFirst(p.entry.bundle, p.entry.agentId, p.entry.templateId),
    };
  refusals.push(...checkNeeds(needsOf(ctx, file), environmentHas(ctx)));
  if (refusals.length > 0) throw refuse(refusals);

  // Skills first: the bundles are renumbered with this environment's versions.
  const conflicted: Plan[] = [];
  for (const p of plans) {
    const numbers = await landSkills(ctx, file, p, refusals);
    const rename = renameFor(p);
    if (p.counterpart && p.base && p.ours) {
      const merged = mergeForImport({
        base: p.base.bundle,
        draft: withBaseSwaps(p.entry.bundle, p.base.bundle),
        live: p.ours.bundle,
        skillNumbers: numbers,
        stepSkills: rename,
        resolutions: (ctx.body.resolutions?.[p.entry.slug] ?? []) as Resolution[],
      });
      p.bundle = merged.bundle;
      p.conflicts = merged.conflicts;
      p.approvals = merged.approvals;
      p.widenings = merged.widenings;
      if (merged.unmappedSkills.length > 0) unmapped(p, merged.unmappedSkills, refusals);
      if (!merged.clean) conflicted.push(p);
    } else {
      const fresh = prepareNewAgent(p.entry.bundle, numbers, rename);
      p.bundle = fresh.bundle;
      p.approvals = fresh.approvals;
      if (fresh.unmappedSkills.length > 0) unmapped(p, fresh.unmappedSkills, refusals);
    }
  }
  if (refusals.length > 0) throw refuse(refusals);
  if (conflicted.length > 0) {
    throw new HttpError(
      409,
      "import_conflicts",
      `The same setting was changed here and in the file for ${conflicted.map((p) => p.entry.name).join(", ")}: choose which to keep, then import again with the resolutions. Nothing changed.`,
      { agents: plans.map((p) => landing(p, "merged", null)).filter((l) => l.conflicts.length) },
    );
  }

  // The shared validator, with this environment's registries (invariants 4, 5), on each bundle as
  // it will be saved: what would stop its publish here, bindings and connections aside.
  for (const p of plans) {
    const bundle = p.bundle as AgentBundle;
    const errors = await validateForPublish(
      tx,
      {
        tenantId: p.tenantId,
        kind: p.kind,
        // DECISION: checked as if unbound. Connections, grants and channels are set in each
        // environment after the import (operational, never in a version), and publish checks
        // them; the import refuses only what the definition itself gets wrong.
        bindings: {},
        slug: p.entry.slug,
      },
      bundle,
      services.platform.ctx,
      { previous: p.ours ? p.ours.bundle : "none" },
    );
    // A Loop version the import made is a draft here, which a run (and so the validator) can't
    // reach until its test set passes: the group publish holds it to that (publishLoops).
    const draftLoops = await draftLoopRefs(tx, p, bundle);
    const loopPending = (e: { code: string; message: string }) =>
      e.code === "unknown_skill" && draftLoops.some((ref) => e.message.includes(ref));
    for (const e of errors.filter((e) => !OPERATIONAL.has(e.code) && !loopPending(e))) {
      refusals.push({
        code: "invalid_bundle",
        agent: p.entry.slug,
        ...(e.workflow ? { workflow: e.workflow } : {}),
        ...(e.stepId ? { at: e.stepId } : {}),
        subject: e.code,
        message: `${p.entry.name}: ${e.message}`,
      });
    }
  }
  // Handoffs both ways (§4), among the client's agents at their live versions. Templates hand off
  // to no client's agents, so they have none to check.
  if (clientId) {
    const incoming = plans
      .filter((p) => p.kind === "client")
      .map((p) => ({ slug: p.entry.slug, name: p.entry.name, bundle: p.bundle as AgentBundle }));
    const rows = await tx
      .select({ slug: agent.slug, name: agent.name, bundle: agentVersion.bundle })
      .from(agent)
      .leftJoin(agentVersion, eq(agentVersion.id, agent.liveVersionId))
      .where(
        and(eq(agent.tenantId, clientId), eq(agent.kind, "client"), eq(agent.testCopy, false)),
      );
    const hereAgents = rows.map((r) => ({ slug: r.slug, name: r.name, bundle: r.bundle ?? null }));
    refusals.push(...checkDownstream({ incoming, here: hereAgents }));
    refusals.push(...checkUpstream({ incoming, here: hereAgents }));
  }
  if (refusals.length > 0) throw refuse(refusals);

  // Land each agent: a draft on its counterpart, or a new agent whose first version is the draft.
  const out = [];
  for (const p of plans) {
    const bundle = p.bundle as AgentBundle;
    const changeNote = `Imported from ${file.source.environment} (agent ${p.entry.agentId}, version ${p.entry.versionId})`;
    if (p.counterpart && p.ours) {
      if ((await bundleHash(bundle)) === p.ours.bundleHash) {
        out.push(landing(p, "unchanged", null));
        continue;
      }
      // DECISION: the draft is made on the live version even when a newer draft is there; that
      // draft stays as it is, and publishing this one goes past it.
      const v = await createVersion(tx, {
        agentId: p.counterpart.id,
        bundle,
        parentVersionId: p.ours.id,
        fromOlder: true,
        authorType: "import",
        authorId: session.user.id,
        changeNote,
      });
      await tx
        .update(agent)
        .set({ origin: originOf(file, p.entry) })
        .where(eq(agent.id, p.counterpart.id));
      out.push(landing(p, "merged", v));
      continue;
    }
    const fields = {
      id: p.agentId,
      slug: p.entry.slug,
      name: p.entry.name,
      bundle,
      authorType: "import" as const,
      authorId: session.user.id,
      changeNote,
    };
    const created =
      p.kind === "template"
        ? await createTemplate(tx, fields)
        : await createClientAgent(tx, { ...fields, tenantId: p.tenantId as string });
    await tx
      .update(agent)
      .set({ origin: originOf(file, p.entry) })
      .where(eq(agent.id, created.agent.id));
    out.push(landing(p, "new", created.version));
  }
  // Invariant 14: who brought which agents, at which versions and hashes, from where.
  await auditInTx(tx, null, {
    tenantId: clientId,
    actorKind: "user",
    actorUserId: session.user.id,
    action: "agent.import",
    outcome: "ok",
    target: {
      // The importing operator is the row's actor; the exporter's id is the other side's.
      source: file.source.environment,
      ...Object.fromEntries(
        out.map((l, i) => {
          const e = file.agents[i] as CopyAgentEntry;
          return [
            `agent:${l.slug}`,
            `${l.landed} ${l.agentId} ${l.version ? `v${l.version.version} ${l.version.id} ${l.version.bundleHash}` : "-"} from ${e.agentId} ${e.versionId} ${e.bundleHash}`,
          ];
        }),
      ),
    },
  });
  return { clientId, agents: out };
}

/**
 * The bundle with only its own step skills where it pins both its own and its template's for one
 * step (a fork pins the template's, and the agent's own replace them as it is edited). A run takes
 * the agent's own first; renamed for the agent here, both would name one skill.
 */
// DECISION: the template's step skill is dropped where the agent has its own for that step, as a
// run here would never reach it; one for a step the agent never rewrote is kept, renamed for the
// agent here (core's skillIdHere), as the agent here has no template of that id to find it under.
export function ownStepSkillsFirst(
  bundle: AgentBundle,
  agentId: string,
  templateId: string | null,
): AgentBundle {
  if (!templateId) return bundle;
  const own = `custom:${agentStepSkillPrefix(agentId)}`;
  const theirs = `custom:${agentStepSkillPrefix(templateId)}`;
  const ownSteps = new Set(
    bundle.definition.skills
      .map((s) => parseSkillRef(s.skill).id)
      .filter((id) => id.startsWith(own))
      .map((id) => id.slice(own.length)),
  );
  const out = structuredClone(bundle);
  out.definition.skills = out.definition.skills.filter((s) => {
    const id = parseSkillRef(s.skill).id;
    return !(id.startsWith(theirs) && ownSteps.has(id.slice(theirs.length)));
  });
  return out;
}

/**
 * Publish checks that depend on how the agent is set up here (its connections, grants and
 * channels), not on its definition: the import leaves them to the publish.
 */
export const OPERATIONAL = new Set<string>([
  "connection_missing",
  "action_no_connection",
  "verb_off",
  "entity_off",
  "approval_required_by_connection",
  "kpi_pack_missing",
  // A Loop that came with the import is a draft here until its test set passes: the group
  // publish holds it to that (publishLoops).
  "loop_untested",
  // Whether a handoff lands is checked against the import as a whole (checkDownstream and
  // checkUpstream): the validator sees only the client's live agents, not the rest of the group.
  "handoff_unknown_agent",
  "handoff_no_live",
  "handoff_unknown_workflow",
  "handoff_unknown_step",
]);

/** Where an agent here came from: the file's agent at the version exported. */
export const originOf = (file: AgentCopyFile, e: CopyAgentEntry): AgentOrigin => ({
  environment: file.source.environment as AgentOrigin["environment"],
  agentId: e.agentId,
  versionId: e.versionId,
});

function unmapped(p: Plan, refs: readonly string[], refusals: ImportRefusal[]) {
  for (const ref of refs) {
    refusals.push({
      code: "skill_missing_from_file",
      agent: p.entry.slug,
      subject: ref,
      message: `${p.entry.name} uses the skill ${ref}, which couldn't be matched here.`,
    });
  }
}

function landing(p: Plan, landed: "merged" | "new" | "unchanged", v: AgentVersionRow | null) {
  return {
    slug: p.entry.slug,
    name: p.entry.name,
    kind: p.kind,
    landed: p.counterpart ? (landed === "new" ? "merged" : landed) : ("new" as const),
    agentId: p.counterpart ? p.counterpart.id : v ? v.agentId : null,
    version: v ? versionSummary(v) : null,
    liveVersionId: p.ours?.id ?? null,
    conflicts: p.conflicts,
    approvals: p.approvals,
    widenings: p.widenings,
  } as const;
}

// ── Publishing a group together ─────────────────────────────────────────────────────────────────

type PublishCtx = HandlerCtx<typeof routes.opsAgentImportPublish>;
/** What one agent's publish needs of the request. */
export type PublishOneCtx = Pick<PublishCtx, "tx" | "session" | "services">;

/**
 * Step model §8, invariant 9: a Loop the drafts pin that is still a draft here (it came with the
 * import) publishes only once its test set has passed on that version here; then it goes live
 * with the agents.
 */
// DECISION: the test set isn't run inside the publish (a suite run is model calls, started in the
// background). The publish refuses until the latest full run of the Loop's set on that version
// here passed, as the Loop designer's own publish does, and names the Loop to test.
export async function publishLoops(tx: Tx, row: AgentRow, bundle: AgentBundle): Promise<void> {
  for (const w of bundle.workflows) {
    const refs: string[] = [];
    steps.eachStep(w.workflow.steps, ({ step }) => {
      if (step.kind === "loop" && step.skill) refs.push(step.skill);
    });
    for (const ref of refs) {
      const { id, version } = parseSkillRef(ref);
      if (!id.startsWith("custom:") || version === null) continue;
      const slug = id.slice("custom:".length);
      const s =
        (row.tenantId ? await skillRowsBySlug(tx, row.tenantId, slug) : undefined) ??
        (await skillRowsBySlug(tx, null, slug));
      if (!s) continue;
      const [v] = await tx
        .select()
        .from(skillVersion)
        .where(and(eq(skillVersion.skillId, s.id), eq(skillVersion.version, version)));
      if (v?.status !== "draft" || !isLoopSkill(v.definition)) continue;
      await assertLoopTestsPass(tx, s, v.id);
      await publishSkill(tx, { skillId: s.id, versionId: v.id });
    }
  }
}

async function publishGroup(ctx: PublishCtx) {
  const { tx, session } = ctx;
  const pending: { row: AgentRow; v: AgentVersionRow }[] = [];
  const seen = new Set<string>();
  for (const { agentId, versionId } of ctx.body.versions) {
    if (seen.has(agentId)) {
      throw new HttpError(422, "duplicate_agent", "each agent is published once");
    }
    seen.add(agentId);
    const row = await getAgent(tx, agentId);
    if (row.tenantId !== null && !ctx.tenantIds.includes(row.tenantId)) throw notFound("agent");
    const v = await getVersion(tx, versionId);
    if (v.agentId !== row.id) throw notFound("version");
    if (v.status !== "draft" || v.authorType !== "import") {
      throw new HttpError(
        409,
        "not_an_import_draft",
        `v${v.version} of ${row.name} isn't a draft an import made`,
      );
    }
    pending.push({ row, v });
  }
  for (const { row, v } of pending) await publishLoops(tx, row, v.bundle);
  // Agents sent together are published together (§4): one transaction, each its own new version.
  // A draft that hands off to a step only its partner's draft has validates once that partner is
  // live, so what doesn't validate yet is tried again after the rest, until a pass publishes none.
  // DECISION: passes rather than an order worked out from the handoffs: the same publish checks
  // decide, and two agents that each need the other's new step still publish when either can go
  // first.
  const done: AgentVersionRow[] = [];
  let left = pending;
  while (left.length > 0) {
    const next: typeof pending = [];
    let last: unknown = null;
    for (const item of left) {
      try {
        done.push(await publishOne(ctx, item.row, item.v));
      } catch (error) {
        if (!(error instanceof AgentsError) || error.code !== "invalid_bundle") throw error;
        last = error;
        next.push(item);
      }
    }
    if (next.length === left.length) throw last;
    left = next;
  }
  await auditInTx(tx, null, {
    tenantId: pending.find((p) => p.row.tenantId)?.row.tenantId ?? null,
    actorKind: "user",
    actorUserId: session.user.id,
    action: "agent.import.publish",
    outcome: "ok",
    target: Object.fromEntries(
      done.map((v) => [`agent:${v.agentId}`, `v${v.version} ${v.id} ${v.bundleHash}`]),
    ),
  });
  return { versions: done.map(versionSummary) };
}

/** The back office's publish (`opsPublish`) for one agent: its step skills, the version, its build. */
export async function publishOne(ctx: PublishOneCtx, row: AgentRow, v: AgentVersionRow) {
  const { tx } = ctx;
  await publishStepSkills(tx, {
    agentId: row.id,
    tenantId: row.tenantId,
    skills: v.bundle.definition.skills,
  });
  const live = await publish(tx, {
    agentId: row.id,
    versionId: v.id,
    actorId: ctx.session.user.id,
    ctx: ctx.services.platform.ctx,
  });
  await liveOnPublish(tx, {
    agentId: row.id,
    versionId: live.id,
    version: live.version,
    userId: ctx.session.user.id,
  });
  return live;
}

export function opsAgentImportRoutes(app: Hono<AppEnv>): void {
  mount(app, routes.opsAgentImport, importFile);
  mount(app, routes.opsAgentImportPublish, publishGroup);
}
