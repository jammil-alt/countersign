// Sending up (docs/environments-plan.md §6): a send-up file brought from the other environment,
// landed here as drafts, and the drafts one import made published together.
//
// The import refuses, changing nothing, on: a file core can't read (format, schema, hashes, a
// skill it doesn't carry); anything it needs that isn't here; a definition the shared validator
// refuses with this environment's registries (invariants 4, 5); a handoff that no longer lands,
// either way (§4); a client in HIPAA mode. A linked file is fetched first, outside any transaction;
// then every write happens in one transaction, so a refusal thrown after skills were made rolls
// them back too. An agent with a counterpart here (by `origin`, in the client named or among
// templates) is merged three ways into a new draft on top of its live version, which keeps
// running; a new agent comes in as a new template or client agent whose first version is the
// draft. Approvals never come in looser than here (invariant 8). The drafts go live only through
// the group publish, by the operator who imported them, on the live versions they were made on.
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
  candidatesFor,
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
import { globalFetch, readLimited, timeoutSignal } from "@countersign/connectors";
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
import { agent, agentVersion, run, skill, skillVersion, type Tx, tenant } from "@countersign/db";
import { knownModelIds, PREVIOUS_PRICES } from "@countersign/llm";
import { and, desc, eq, inArray, isNull, like, sql } from "drizzle-orm";
import type { Hono } from "hono";
import { auditInTx } from "../audit";
import { liveOnPublish } from "../build/live";
import { environmentOf } from "../environment";
import {
  type AppEnv,
  ensureClient,
  type HandlerCtx,
  HttpError,
  type LongHandlerCtx,
  mount,
  mountLong,
  notFound,
} from "../http";
import { deployedSha } from "../ready";
import { assertLoopTestsPass, isLoopSkill } from "../testbench/gate";
import { versionSummary } from "./mappers";
import { labels } from "./ops-lineage";

/** This environment's name, as an exported file's `source.environment` and `origin` hold it. */
// DECISION: for the import only, a local environment (development) plays production, the side a
// send-up lands on, so the import can be run and tested there; origins name only staging or
// production. An empty or unknown ENVIRONMENT is refused (environmentOf, 500).
const thisEnvironment = (env: { ENVIRONMENT?: string | undefined }): AgentOrigin["environment"] => {
  const name = environmentOf(env);
  return name === "development" ? "production" : name;
};

/** A refusal of the import: core's, or one of the import's own (codes are strings on the wire). */
export type ImportRefusal = Omit<CopyRefusal, "code"> & {
  code: string;
  /** The names for the screen, so it needn't show slugs and step ids (set by `refuse`). */
  agentName?: string;
  workflowName?: string;
  stepName?: string;
};

/** The agents a refusal can point at, as the file or the drafts have them. */
interface Named {
  slug: string;
  name: string;
  bundle: AgentBundle;
}

export const refuse = (
  refusals: readonly ImportRefusal[],
  agents: readonly Named[] = [],
): HttpError => {
  const named = refusals.map((r): ImportRefusal => {
    const a = agents.find((x) => x.slug === r.agent);
    if (!a) return r;
    const names = labels(a.bundle);
    const workflowName = r.workflow ? names[`workflow:${r.workflow}`] : undefined;
    const stepName = r.at ? names[`step:${r.at}`] : undefined;
    return {
      ...r,
      agentName: a.name,
      ...(workflowName ? { workflowName } : {}),
      ...(stepName && stepName !== `step:${r.at}` ? { stepName } : {}),
    };
  });
  return new HttpError(
    422,
    "import_refused",
    `The import was refused, and nothing changed: ${refusals.length} ${refusals.length === 1 ? "problem" : "problems"}. ${refusals[0]?.message ?? ""}`,
    { refusals: named },
  );
};

/**
 * The one extra refusal when the file came from another commit than this Worker runs: the missing
 * pieces are likely code the other side has and this one doesn't yet.
 * DECISION: no GitHub call; the compare link lists the PRs between the two commits (deploy lanes
 * plan §1). Both commits must be known and differ; otherwise there is nothing to add.
 */
export function deployFirstRefusal(
  fileCommit: string | undefined,
  hereCommit: string | null,
): ImportRefusal | null {
  if (!fileCommit || !hereCommit || fileCommit === hereCommit) return null;
  const x = hereCommit.slice(0, 7);
  const y = fileCommit.slice(0, 7);
  return {
    code: "deploy_first",
    message: `This environment runs ${x}, the file came from ${y}. Deploy this environment first, then bring the agent in again. What changed between them: https://github.com/jammil-alt/countersign/compare/${x}...${y}`,
  };
}

/** The import's handler context, inside the one transaction its writes happen in. */
type Ctx = LongHandlerCtx<typeof routes.opsAgentImport> & { tx: Tx };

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

type SkillRow = typeof skill.$inferSelect;
type SkillVersionRow = typeof skillVersion.$inferSelect;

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

/** Where a skill's slug is kept here, for an agent of `tenantId`, as a run looks it up. */
interface SkillPlace {
  /** The first row a run looks in (the client's own, its copy of the shared one, the shared one). */
  home: SkillRow | null;
  /** Each version number a pinned reference reaches here, from the first row that has it. */
  versions: Map<number, { row: SkillRow; v: SkillVersionRow }>;
}

/**
 * The rows a pinned `custom:slug@N` reaches for an agent of `tenantId`, in run order: the
 * registry's own lookup (candidatesFor), so a number given here is the version a run finds.
 */
async function skillPlace(
  tx: Tx,
  tenantId: string | null,
  slug: string,
  ownScopeOnly = false,
): Promise<SkillPlace> {
  const place: SkillPlace = { home: null, versions: new Map() };
  // A pull looks only at the stand-in's own skill of the slug, never a shared one.
  const candidates: readonly (readonly [string | null, string, ...unknown[]])[] = ownScopeOnly
    ? [[tenantId, slug]]
    : candidatesFor(tenantId, slug);
  for (const [t, s] of candidates) {
    const row = await skillRowsBySlug(tx, t, s);
    if (!row) continue;
    place.home ??= row;
    if (row.status !== "active") continue;
    const versions = await tx.select().from(skillVersion).where(eq(skillVersion.skillId, row.id));
    for (const v of versions)
      if (!place.versions.has(v.version)) place.versions.set(v.version, { row, v });
  }
  return place;
}

const slugOf = (id: string) => id.slice("custom:".length);

/**
 * The file's skill versions this agent names, lined up with this environment's (by hash, in the
 * order a run looks them up), the missing ones made here as drafts. Returns each reference's
 * number here, as the file names it.
 */
// DECISION (review S5): a version the file has and this environment doesn't is made where a run
// would find it: in the client's own skill of that slug for a client agent (made when there is
// none), among shared skills for a template. When a run would find a shared skill first (the
// client's copy of it, or the shared one itself), a client agent's import never adds a version to
// it, as that would change it for every agent using it: it is refused, and the shared skill goes
// up with its template.
// DECISION (coordinator, review of S5): this is stricter than environments plan §6, which lets an
// agent's skills travel with it: a client agent whose shared skill was edited on staging is
// refused (shared_skill_differs) and the skill goes up through its template first.
export async function landSkills(
  ctx: Pick<Ctx, "tx" | "session" | "services">,
  file: AgentCopyFile,
  plan: Pick<Plan, "agentId" | "entry" | "kind" | "tenantId">,
  refusals: ImportRefusal[],
  // DECISION (hard rule on staging data): a pull never reads or writes a shared (tenant-null)
  // skill: a version staging lacks lands as the stand-in's own skill of that slug.
  options: { ownScopeOnly?: boolean } = {},
): Promise<Map<string, number>> {
  const { tx } = ctx;
  const own = options.ownScopeOnly === true;
  const rename = renameFor(plan);
  const named = new Set(customSkillRefs(plan.entry.bundle).map((r) => parseSkillRef(r).id));
  const places = new Map<string, SkillPlace>();
  const placeOf = async (idHere: string) => {
    let place = places.get(idHere);
    if (!place) {
      place = await skillPlace(tx, plan.tenantId, slugOf(idHere), own);
      places.set(idHere, place);
    }
    return place;
  };
  const here: { id: string; version: number; hash: string }[] = [];
  for (const id of new Set(file.skills.map((s) => s.id).filter((id) => named.has(id)))) {
    const idHere = skillIdHere(id, rename);
    if (places.has(idHere)) continue;
    const place = await placeOf(idHere);
    for (const [version, { v }] of place.versions) {
      here.push({ id: idHere, version, hash: v.definitionHash });
    }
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
    const place = await placeOf(s.id);
    // Two of the file's versions may land on one here (a template's step skill and the agent's
    // own, both renamed for the agent here): the second reuses the first when they are the same.
    // As stored: the file's definition with the schema's defaults.
    const hash = await hashJson(SkillDefinition.parse(s.definition));
    const same = [...place.versions]
      .filter(([, x]) => x.v.definitionHash === hash)
      .sort(([a], [b]) => b - a)[0];
    if (same) {
      numbers.set(from, same[0]);
      continue;
    }
    const home = place.home;
    if (home && (home.tenantId !== plan.tenantId || home.slug !== slugOf(s.id))) {
      refusals.push({
        code: "shared_skill_differs",
        agent: plan.entry.slug,
        subject: from,
        message: `${plan.entry.name} uses the shared skill ${from}, and this shared skill differs here: send it up through its template.`,
      });
      continue;
    }
    if (home && home.status !== "active") {
      refusals.push({
        code: "skill_archived",
        agent: plan.entry.slug,
        subject: from,
        message: `${plan.entry.name} uses the skill ${from}, which is archived here.`,
      });
      continue;
    }
    try {
      const changeNote = `Imported from ${file.source.environment} (${from})`;
      const made = home
        ? {
            skill: home,
            version: await createSkillVersion(tx, {
              skillId: home.id,
              definition: s.definition,
              authorId: ctx.session.user.id,
              changeNote,
              tools: ctx.services.platform.tools,
            }),
          }
        : await createSkill(tx, {
            tenantId: plan.tenantId,
            definition: s.definition,
            authorId: ctx.session.user.id,
            changeNote,
            tools: ctx.services.platform.tools,
          });
      place.home = made.skill;
      place.versions.set(made.version.version, { row: made.skill, v: made.version });
      numbers.set(from, made.version.version);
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

/** The skill row and version a pinned `custom:slug@N` reaches for an agent of `tenantId`. */
async function pinnedSkill(tx: Tx, tenantId: string | null, ref: string) {
  const { id, version } = parseSkillRef(ref);
  if (!id.startsWith("custom:") || version === null) return null;
  return (await skillPlace(tx, tenantId, slugOf(id))).versions.get(version) ?? null;
}

// ── The import ──────────────────────────────────────────────────────────────────────────────────

const newestVersion = (tx: Tx, agentId: string) =>
  tx
    .select()
    .from(agentVersion)
    .where(eq(agentVersion.agentId, agentId))
    .orderBy(desc(agentVersion.version))
    .limit(1)
    .then((rows) => rows[0] ?? null);

/** How an import's version names the agent it came from, in its change note. */
const importNote = (source: string, e: Pick<CopyAgentEntry, "agentId" | "versionId">) =>
  `Imported from ${source} (agent ${e.agentId}, version ${e.versionId})`;

/**
 * The newest version an import of `sourceAgentId` made on this agent; with `everLive`, of those
 * live or retired.
 */
// DECISION (review S1): an import's version names the agent it came from only in its change note
// (importNote, written by the import itself), so the base is looked for by that note's prefix:
// another staging agent's import onto the same agent is never taken as the base.
const newestImport = (
  tx: Tx,
  agentId: string,
  source: { environment: string; agentId: string },
  everLive: boolean,
) =>
  tx
    .select()
    .from(agentVersion)
    .where(
      and(
        eq(agentVersion.agentId, agentId),
        eq(agentVersion.authorType, "import"),
        // importNote's words up to the version (an environment's name and a uuid: no wildcards).
        like(
          agentVersion.changeNote,
          `Imported from ${source.environment} (agent ${source.agentId}, version %`,
        ),
        everLive ? inArray(agentVersion.status, ["live", "retired"]) : undefined,
      ),
    )
    .orderBy(desc(agentVersion.version))
    .limit(1)
    .then((rows) => rows[0] ?? null);

/**
 * The agent here a file's agent is the same agent as, with the merge's base; null for a new one.
 * Either the file's agent was pulled from an agent here (forward: its `origin` names it), or an
 * agent here came from it (reverse: an earlier import, whose `agent.origin` names the file's agent).
 */
// DECISION (review B1): the forward lookup is taken only on production, for a file from staging
// whose agent was pulled from production: the one case where its `origin` names an agent here.
// Everything else is looked up the reverse way, among templates or in the client named only, so an
// import never merges into (or refreshes the origin of) an agent in another client, and a staging
// agent's own file brought back to staging lands as a copy, never on the agent it came from.
async function counterpartOf(
  ctx: Ctx,
  file: AgentCopyFile,
  entry: CopyAgentEntry,
  here: AgentOrigin["environment"],
  refusals: ImportRefusal[],
): Promise<{ row: AgentRow; base: AgentVersionRow } | null | "refused"> {
  const { tx } = ctx;
  const origin = entry.origin;
  const clientId = ctx.body.clientId;
  let row: AgentRow | undefined;
  let pulled: AgentVersionRow | null = null;
  if (
    here === "production" &&
    file.source.environment === "staging" &&
    origin?.environment === "production"
  ) {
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
    if (row.tenantId !== null && row.tenantId !== clientId) {
      refusals.push({
        code: "origin_other_client",
        agent: entry.slug,
        subject: origin.agentId,
        message: `${entry.name} came from ${row.name}, an agent of another client here: import it into that client.`,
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
    if (entry.kind === "client" && !clientId) return null;
    [row] = await tx
      .select()
      .from(agent)
      .where(
        and(
          entry.kind === "template"
            ? isNull(agent.tenantId)
            : eq(agent.tenantId, clientId as string),
          sql`${agent.origin}->>'environment' = ${file.source.environment}`,
          sql`${agent.origin}->>'agentId' = ${entry.agentId}`,
        ),
      )
      .limit(1);
    if (!row) return null;
  }
  // DECISION (review S1): the base is the newest version an import of this agent made here that
  // was ever live (live or retired), or the version it was pulled at, whichever is later: a pull
  // taken after that import is newer, and the file is built on it. An import never published
  // here (its draft, or a new agent's first version) is the base only when there is nothing else.
  const fromHere =
    row.origin?.environment === file.source.environment && row.origin.agentId === entry.agentId;
  const source = { environment: file.source.environment, agentId: entry.agentId };
  const imported = fromHere ? await newestImport(tx, row.id, source, true) : null;
  const base =
    [pulled, imported]
      .filter((v): v is AgentVersionRow => v !== null)
      .sort((a, b) => b.version - a.version)[0] ??
    (fromHere ? await newestImport(tx, row.id, source, false) : null);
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
  // DECISION (review B1): every client agent of the file lands in the client the import names,
  // new or merged, and one import names one client (handoffs find agents by slug within a
  // client). Its counterparts are looked for there only.
  const clientId = ctx.body.clientId ?? null;
  if (clientId) ensureClient(ctx, clientId);
  for (const entry of file.agents) {
    if (entry.kind === "client" && !clientId) {
      refusals.push({
        code: "client_required",
        agent: entry.slug,
        message: `${entry.name} is a client agent: say which client it goes to.`,
      });
      continue;
    }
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
      tenantId: entry.kind === "client" ? clientId : null,
      counterpart: null,
      base: null,
      ours: null,
    });
  }
  if (clientId) {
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

/** The Mezonas environments a file is fetched from: the other one, and this one (tests on staging). */
const FILE_ORIGINS = ["https://staging.mezonas.com", "https://app.mezonas.com"];

/** How long the file's link has to answer. */
const FETCH_TIMEOUT_MS = 10_000;

/**
 * The file: given in the body (the web's upload), or fetched from `url` (the MCP tool, so the file
 * never passes through the model). Read before the import's transaction opens.
 */
// DECISION (E3b review, review B2 and S6): a `url` is fetched only from a Mezonas environment
// (staging, production, or this one's APP_ORIGIN), outside the import's transaction, within 10
// seconds, with no redirect followed (a 3xx is refused: workerd has no redirect "error") and at
// most 8 MB, counted in bytes as they arrive. The export's signed link answers at once.
async function fileFrom(ctx: LongHandlerCtx<typeof routes.opsAgentImport>): Promise<unknown> {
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
    res = await fetch(url, { redirect: "manual", signal: timeoutSignal(FETCH_TIMEOUT_MS) });
  } catch {
    throw fail("fetch_failed", "We couldn't fetch the file from its link.");
  }
  const type = (res as { type?: string }).type;
  if ((res.status >= 300 && res.status < 400) || type === "opaqueredirect") {
    await res.body?.cancel?.().catch(() => {});
    throw fail(
      "fetch_failed",
      "The file's link sent us somewhere else: use the export's own link.",
    );
  }
  if (!res.ok) {
    await res.body?.cancel?.().catch(() => {});
    throw fail(
      "fetch_failed",
      `The file's link answered ${res.status}: it may have expired (export it again).`,
    );
  }
  let bytes: Uint8Array | null;
  try {
    bytes = await readLimited(res, FILE_MAX_BYTES);
  } catch {
    throw fail("fetch_failed", "We couldn't read the file from its link.");
  }
  if (!bytes) throw fail("file_too_large", "The file is larger than 8 MB.");
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw fail("invalid_file", "The file at that link isn't JSON.");
  }
}

/** A client's agents (test copies aside) at their live versions, for the handoff checks. */
async function liveAgentsOf(tx: Tx, clientId: string) {
  const rows = await tx
    .select({ slug: agent.slug, name: agent.name, bundle: agentVersion.bundle })
    .from(agent)
    .leftJoin(agentVersion, eq(agentVersion.id, agent.liveVersionId))
    .where(and(eq(agent.tenantId, clientId), eq(agent.kind, "client"), eq(agent.testCopy, false)));
  return rows.map((r) => ({ slug: r.slug, name: r.name, bundle: r.bundle ?? null }));
}

/** The pinned `custom:` references of `bundle` that are Loop versions still drafts here. */
export async function draftLoopRefs(tx: Tx, p: Plan, bundle: AgentBundle): Promise<string[]> {
  const out: string[] = [];
  for (const ref of customSkillRefs(bundle)) {
    const found = await pinnedSkill(tx, p.tenantId, ref);
    if (found?.v.status === "draft" && isLoopSkill(found.v.definition)) out.push(ref);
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

/**
 * The import: the file read first (a link fetched outside any transaction), then every check and
 * write in one transaction, so a refusal thrown after skills were made rolls them back too.
 */
async function importRoute(ctx: LongHandlerCtx<typeof routes.opsAgentImport>) {
  thisEnvironment(ctx.services.env);
  const raw = await fileFrom(ctx);
  return ctx.inTx((scoped) => importFile({ ...ctx, ...scoped }, raw));
}

async function importFile(ctx: Ctx, raw: unknown) {
  const { tx, services, session } = ctx;
  const read = await readCopyFile(raw);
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
  const needsRefusals = checkNeeds(needsOf(ctx, file), environmentHas(ctx));
  refusals.push(...needsRefusals);
  if (needsRefusals.length > 0) {
    const deploy = deployFirstRefusal(file.sourceCommit, deployedSha(services.env.DEPLOYED_SHA));
    if (deploy) refusals.push(deploy);
  }
  if (refusals.length > 0) throw refuse(refusals, file.agents);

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
  if (refusals.length > 0) throw refuse(refusals, file.agents);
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
    const hereAgents = await liveAgentsOf(tx, clientId);
    refusals.push(...checkDownstream({ incoming, here: hereAgents }));
    refusals.push(...checkUpstream({ incoming, here: hereAgents }));
  }
  if (refusals.length > 0) throw refuse(refusals, file.agents);

  // Land each agent: a draft on its counterpart, or a new agent whose first version is the draft.
  const out = [];
  for (const p of plans) {
    const bundle = p.bundle as AgentBundle;
    const changeNote = importNote(file.source.environment, p.entry);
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
    // Names for the steps and workflows its conflicts and approvals point at (the merge view's).
    labels: labels(...(p.ours ? [p.ours.bundle] : []), p.entry.bundle),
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
      const found = await pinnedSkill(tx, row.tenantId, ref);
      if (found?.v.status !== "draft" || !isLoopSkill(found.v.definition)) continue;
      // Review S5: a client agent's import never makes a shared skill's version live.
      if (row.tenantId !== null && found.row.tenantId !== row.tenantId) {
        throw new HttpError(
          409,
          "shared_skill_differs",
          `${row.name} uses ${ref}, a shared skill's draft here: send it up through its template.`,
        );
      }
      await assertLoopTestsPass(tx, found.row, found.v.id);
      await publishSkill(tx, { skillId: found.row.id, versionId: found.v.id });
    }
  }
}

/**
 * Deploy lanes §3: an import's draft of an agent at the live stage publishes only once a test run
 * of that draft passed here. Bench, trial and sign-off agents publish as before: the bench writes
 * nothing, and trial and sign-off have every write signed.
 */
// DECISION: the signal is a `run` of this agent at this draft version, mode `test`, status
// `succeeded`, in the agent's client, and not a run of a range of steps: what Try it and the
// agent page's test run record. Runs are this environment's rows, and a run of the draft can only
// start after the import made it, so "here, after the import" needs nothing more. A client
// agent's test set isn't run here (`opsRunTests` refuses an agent's cases), so there is no suite
// run of it to read.
async function assertTriedHere(tx: Tx, row: AgentRow, v: AgentVersionRow): Promise<void> {
  if (row.stage !== "live" || row.tenantId === null) return;
  const [passed] = await tx
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        eq(run.tenantId, row.tenantId),
        eq(run.agentId, row.id),
        eq(run.agentVersionId, v.id),
        eq(run.mode, "test"),
        eq(run.status, "succeeded"),
        sql`${run.trigger} -> 'range' is null`,
      ),
    )
    .limit(1);
  if (passed) return;
  throw new HttpError(
    409,
    "untested_live_agent",
    `${row.name} is live here: try v${v.version}, the imported draft, here first, and publish it once a test run of it passes`,
    { agentId: row.id, versionId: v.id },
  );
}

/**
 * Handoffs both ways (§4), for each client the drafts belong to: the drafts against that client's
 * agents as they are live now, which may have changed since the import.
 */
export async function handoffRefusals(
  tx: Tx,
  pending: readonly { row: AgentRow; v: AgentVersionRow }[],
): Promise<CopyRefusal[]> {
  const out: CopyRefusal[] = [];
  const clients = new Set(pending.map((p) => p.row.tenantId).filter((t) => t !== null));
  for (const clientId of clients) {
    const mine = pending.filter((p) => p.row.tenantId === clientId && p.row.kind === "client");
    const incoming = mine.map((p) => ({ slug: p.row.slug, name: p.row.name, bundle: p.v.bundle }));
    const hereAgents = await liveAgentsOf(tx, clientId);
    out.push(...checkDownstream({ incoming, here: hereAgents }));
    out.push(...checkUpstream({ incoming, here: hereAgents }));
  }
  return out;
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
    // DECISION (review S4): the operator who imported publishes the group; another operator
    // imports it again (the import is cheap and shows what it changes).
    if (v.authorId !== session.user.id) {
      throw new HttpError(
        403,
        "not_your_import",
        `v${v.version} of ${row.name} was imported by someone else: import it again to publish it`,
      );
    }
    // Review S2: a merged draft was made on the live version; if another went live since, what
    // it merged is stale. A new agent's first version has no parent, and nothing live yet.
    // DECISION: a draft merged onto an agent never published here (no live version) still
    // publishes, as there is nothing live it could have missed.
    if (row.liveVersionId !== null && row.liveVersionId !== v.parentVersionId) {
      throw new HttpError(
        409,
        "reimport",
        `${row.name} has had another version go live since v${v.version} was imported: import it again`,
      );
    }
    await assertTriedHere(tx, row, v);
    pending.push({ row, v });
  }
  const refusals = await handoffRefusals(tx, pending);
  if (refusals.length > 0) {
    throw refuse(
      refusals,
      pending.map((p) => ({ slug: p.row.slug, name: p.row.name, bundle: p.v.bundle })),
    );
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
  const clientOf = new Map(pending.map((p) => [p.row.id, p.row.tenantId]));
  await auditInTx(tx, null, {
    tenantId: pending.find((p) => p.row.tenantId)?.row.tenantId ?? null,
    actorKind: "user",
    actorUserId: session.user.id,
    action: "agent.import.publish",
    outcome: "ok",
    target: Object.fromEntries(
      done.map((v) => [
        `agent:${v.agentId}`,
        `v${v.version} ${v.id} ${v.bundleHash} client ${clientOf.get(v.agentId) ?? "template"}`,
      ]),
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
  mountLong(app, routes.opsAgentImport, importRoute);
  mount(app, routes.opsAgentImportPublish, publishGroup);
}
