// The agent registry (ARCHITECTURE §9.3, docs/plan.md §1.2 "Bundles and lineage"): templates and
// client agents share one table and one versioning path. Every edit inserts a new immutable
// `agent_version` (draft); publishing makes it live in one transaction; rollback copies an older
// version as a new one. Forking copies a template version into a client, ids and all. Operational
// fields (bindings, approver, service name, run status) live on the client agent row, with every
// change in the append-only `agent_change` log.
//
// Every function runs in the caller's transaction: back-office calls open it with withOperator()
// (templates are visible only there), so the registry never widens what a session can see.

import {
  type AgentBundle,
  AgentBundle as AgentBundleSchema,
  type AgentData,
  type AutomationDefinition, // v0.12 W2-D: the account agent's publish guard
  accountAgentProblems,
  agentDataProblems,
  bindingConnector,
  bundleHash,
  type EventTypeSpec,
  GrantLimits,
  isExternalTool,
  type OwnerArea,
  type PermissionEntity,
  type PermissionMatrix,
  parseSkillRef,
  placeLabel,
  processes,
  REVOKED_GRANT,
  type RecordType,
  type SkillDefinition,
  skillTools,
  stepPlaces,
  steps,
  type ValidationCode,
  type ValidationError,
  withoutIds,
} from "@countersign/core";
import {
  agent,
  agentChange,
  agentGrant,
  agentVersion,
  connection,
  run,
  type Tx,
  tenantPack,
} from "@countersign/db";
import { knownModelIds } from "@countersign/llm";
import { and, desc, eq, getTableColumns, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { AgentsError, notFound } from "../errors";
// v0.12 W2-B: automations
import {
  automationContext,
  automationPublishErrors,
  snapshotSharedAutomations,
} from "./automations";
import { handoffAgents, holdsHandoff } from "./handoff";
// Hand off (owner, 2026-11-11): only functions cross this cycle too.
// lineage imports this module too; only functions cross, so the cycle is safe at load time.
import { type PromotionProblem, refuseProblems, stripForPromotion } from "./lineage";
import { missingRoles } from "./people";
import {
  type SkillCatalog,
  skillContext,
  snapshotSharedSkills,
  untestedLoopReason,
} from "./skills";
import { stepSkillRef } from "./step-skills";
import type { ToolRegistry } from "./tools";

export type AgentRow = typeof agent.$inferSelect;
export type AgentVersionRow = typeof agentVersion.$inferSelect;
export type AuthorType = AgentVersionRow["authorType"];
export type AgentRunStatus = NonNullable<AgentRow["runStatus"]>;

/** What validation needs from the registries: tools, skills and (optionally) event types. */
export interface RegistryContext {
  tools: ToolRegistry;
  catalog: SkillCatalog;
  events?: Record<string, EventTypeSpec>;
  /**
   * Skill model (2026-11-10): the email and text channels a client agent's actions send on (its
   * own, else the account's: apps/api's `channelFor`), each with its connection's matrix. Absent:
   * a message action's channel isn't checked at publish, and its approval can't be loosened.
   */
  actionChannels?: (
    tx: Tx,
    tenantId: string,
    agentId: string | null,
  ) => Promise<processes.ActionBindings["channels"]>;
  /**
   * The step model (docs/step-model-plan.md §10c): the actions switched off on their connector's
   * page (apps/api's `offActionIds`). Absent: a v5 workflow's actions aren't checked for it at
   * publish (the gate still refuses them at the call).
   */
  actionsOff?: (tx: Tx) => Promise<ReadonlySet<string>>;
  /**
   * Step model §10f: every declared record type (the areas' and the shared ones). Absent: an
   * agent's record grants and data sets aren't checked at publish (the gate still holds them).
   */
  recordTypes?: readonly RecordType[];
  /**
   * Step model §7: the match profiles the areas declare (the packs' manifests). A Match step's
   * settings and what it hands on are checked against them at publish. Absent: not checked.
   */
  profiles?: readonly steps.MatchProfile[];
}

/** Parses a bundle (schema only: drafts may be saved with semantic errors, §10.2). */
export function parseBundle(input: unknown): AgentBundle {
  const parsed = AgentBundleSchema.safeParse(input);
  if (!parsed.success) {
    throw new AgentsError("invalid_bundle", parsed.error.message, parsed.error.issues);
  }
  return parsed.data;
}

/** A bundle as a new version may hold it: the same as `parseBundle` (schema only). */
export function parseVersionBundle(input: unknown): AgentBundle {
  return parseBundle(input);
}

async function lockAgent(tx: Tx, agentId: string): Promise<AgentRow> {
  const [row] = await tx.select().from(agent).where(eq(agent.id, agentId)).for("update");
  if (!row) throw notFound(`agent ${agentId}`);
  return row;
}

export async function getAgent(tx: Tx, agentId: string): Promise<AgentRow> {
  const [row] = await tx.select().from(agent).where(eq(agent.id, agentId));
  if (!row) throw notFound(`agent ${agentId}`);
  return row;
}

export async function getVersion(tx: Tx, versionId: string): Promise<AgentVersionRow> {
  const [row] = await tx.select().from(agentVersion).where(eq(agentVersion.id, versionId));
  if (!row) throw notFound(`agent version ${versionId}`);
  return row;
}

/** A client agent's (or template's) live version, or the given one of that agent. */
export async function resolveVersion(
  tx: Tx,
  input: { agentId: string; versionId?: string | null },
): Promise<AgentVersionRow> {
  const row = await getAgent(tx, input.agentId);
  const id = input.versionId ?? row.liveVersionId;
  if (!id) throw new AgentsError("no_live_version", `agent ${row.slug} has no live version`);
  const v = await getVersion(tx, id);
  if (v.agentId !== row.id) throw notFound(`version ${id} of agent ${row.slug}`);
  return v;
}

export async function listVersions(tx: Tx, agentId: string): Promise<AgentVersionRow[]> {
  return tx
    .select()
    .from(agentVersion)
    .where(eq(agentVersion.agentId, agentId))
    .orderBy(desc(agentVersion.version));
}

/** An agent's newest version (its latest draft or live one), or null when it has none. */
export async function latestVersion(tx: Tx, agentId: string): Promise<AgentVersionRow | null> {
  const [row] = await tx
    .select()
    .from(agentVersion)
    .where(eq(agentVersion.agentId, agentId))
    .orderBy(desc(agentVersion.version))
    .limit(1);
  return row ?? null;
}

/** A version row without its bundle: what a list of versions shows. */
export type AgentVersionHead = Omit<AgentVersionRow, "bundle">;

/**
 * An agent's versions, newest first, without their bundles. A page lists every version but reads
 * one or two bundles, and bundles are the large part of the row.
 */
export async function listVersionHeads(tx: Tx, agentId: string): Promise<AgentVersionHead[]> {
  const { bundle: _bundle, ...columns } = getTableColumns(agentVersion);
  return tx
    .select(columns)
    .from(agentVersion)
    .where(eq(agentVersion.agentId, agentId))
    .orderBy(desc(agentVersion.version));
}

async function insertAgentChange(
  tx: Tx,
  row: Pick<AgentRow, "id" | "tenantId">,
  actorId: string | null | undefined,
  change: Record<string, unknown>,
): Promise<void> {
  await tx
    .insert(agentChange)
    .values({ tenantId: row.tenantId, agentId: row.id, actorId: actorId ?? null, change });
}

// ── Versions ─────────────────────────────────────────────────────────────────────────────────────

export interface CreateVersionInput {
  agentId: string;
  bundle: unknown;
  /** The version it was edited from; defaults to the agent's latest version. */
  parentVersionId?: string | null;
  authorType?: AuthorType;
  authorId?: string | null;
  changeNote?: string | null;
  releaseNote?: string | null;
  /** Client versions: defaults to the parent's base template version. */
  basedOnTemplateVersionId?: string | null;
  mergedFromVersionIds?: string[] | null;
  /**
   * The parent may be older than the latest version on purpose: a rollback restores it, and an
   * update merge, a promotion, a re-link or a client's setup answer is made onto the live version.
   * Every other save from an older parent is refused (`stale_parent`).
   */
  fromOlder?: boolean;
}

/**
 * Inserts a new draft version. Refused as a no-op when its bundle hashes the same as its parent's
 * and it keeps the parent's base template version (re-basing alone is a real change: re-linking).
 * Refused as `stale_parent` when it was edited from a version that is no longer the latest (STATE-7):
 * another save came in between, and saving over it would drop that change.
 */
// DECISION (STATE-7): a stale parent is refused, not merged three ways: the editor or Builder
// reloads the latest version and the change is made again on it, so nothing is merged unseen.
export async function createVersion(tx: Tx, input: CreateVersionInput): Promise<AgentVersionRow> {
  const row = await lockAgent(tx, input.agentId);
  const bundle = parseVersionBundle(input.bundle);
  const hash = await bundleHash(bundle);
  const [parent] = input.parentVersionId
    ? await tx.select().from(agentVersion).where(eq(agentVersion.id, input.parentVersionId))
    : await tx
        .select()
        .from(agentVersion)
        .where(eq(agentVersion.agentId, row.id))
        .orderBy(desc(agentVersion.version))
        .limit(1);
  if (input.parentVersionId && (!parent || parent.agentId !== row.id)) {
    throw notFound(`version ${input.parentVersionId} of agent ${row.slug}`);
  }
  if (parent && input.parentVersionId && !input.fromOlder) {
    // The agent row is locked, so no other version is inserted between this check and the insert.
    const [latest] = await tx
      .select({ id: agentVersion.id, version: agentVersion.version })
      .from(agentVersion)
      .where(eq(agentVersion.agentId, row.id))
      .orderBy(desc(agentVersion.version))
      .limit(1);
    if (latest && latest.id !== parent.id) {
      throw new AgentsError(
        "stale_parent",
        `v${latest.version} was saved after v${parent.version}, which this was edited from. Saving it would undo that change, so it wasn't saved. Reload to start from v${latest.version} and make your change again.`,
        {
          latestVersionId: latest.id,
          latestVersion: latest.version,
          parentVersion: parent.version,
        },
      );
    }
  }
  const basedOn =
    row.kind === "client"
      ? input.basedOnTemplateVersionId !== undefined
        ? input.basedOnTemplateVersionId
        : (parent?.basedOnTemplateVersionId ?? null)
      : null;
  if (parent && parent.bundleHash === hash && parent.basedOnTemplateVersionId === basedOn) {
    throw new AgentsError("no_op", "nothing changed since the version it was edited from");
  }
  const [max] = await tx
    .select({ max: sql<number | null>`max(${agentVersion.version})` })
    .from(agentVersion)
    .where(eq(agentVersion.agentId, row.id));
  const [v] = await tx
    .insert(agentVersion)
    .values({
      tenantId: row.tenantId,
      agentId: row.id,
      version: (max?.max ?? 0) + 1,
      bundle,
      bundleHash: hash,
      status: "draft",
      changeNote: input.changeNote ?? null,
      releaseNote: row.kind === "template" ? (input.releaseNote ?? null) : null,
      authorType: input.authorType ?? "operator",
      authorId: input.authorId ?? null,
      parentVersionId: parent?.id ?? null,
      basedOnTemplateVersionId: basedOn,
      mergedFromVersionIds: input.mergedFromVersionIds ?? null,
    })
    .returning();
  if (!v) throw new Error("agent version insert returned nothing");
  return v;
}

/** The connection matrices a client agent's bindings point at, by connector id. */
export async function boundMatrices(
  tx: Tx,
  row: Pick<AgentRow, "tenantId" | "bindings">,
): Promise<Record<string, Partial<PermissionMatrix> | undefined>> {
  const out: Record<string, Partial<PermissionMatrix> | undefined> = {};
  const ids = Object.values(row.bindings);
  if (!row.tenantId || ids.length === 0) return out;
  const rows = await tx
    .select()
    .from(connection)
    .where(and(eq(connection.tenantId, row.tenantId), inArray(connection.id, ids)));
  for (const [key, id] of Object.entries(row.bindings)) {
    const c = rows.find((r) => r.id === id && r.connector === bindingConnector(key));
    if (c) out[key] = c.permissions;
  }
  return out;
}

// v0.14 W4-B (docs/plan.md §1.44 "Off at publish"): the agent's grants on its bound connections
// and each bound connector's declared entities, so publish refuses an entity turned off.
/** A client agent's grants by binding key (null: no grant row, no narrowing). */
export async function boundGrants(
  tx: Tx,
  row: Pick<AgentRow, "tenantId" | "bindings"> & { id?: string },
): Promise<Record<string, GrantLimits | null>> {
  const ids = Object.values(row.bindings);
  if (!row.tenantId || !row.id || ids.length === 0) return {};
  const rows = await tx
    .select()
    .from(agentGrant)
    .where(
      and(
        eq(agentGrant.tenantId, row.tenantId),
        eq(agentGrant.agentId, row.id),
        inArray(agentGrant.connectionId, ids),
      ),
    );
  // Built with fromEntries (binding keys are data): no assignment by key.
  return Object.fromEntries(
    Object.entries(row.bindings).map(([key, id]): [string, GrantLimits | null] => {
      const g = rows.find((r) => r.connectionId === id);
      if (!g) return [key, null];
      // As grantOf reads a row: one that no longer parses is every verb off and narrows everything.
      const parsed = GrantLimits.safeParse(g.limits);
      return [key, parsed.success ? parsed.data : REVOKED_GRANT];
    }),
  );
}

/** The declared entities of each bound connector, from the registered manifests. */
function boundEntities(
  bindings: Record<string, string>,
  tools: ToolRegistry,
): Record<string, readonly PermissionEntity[] | undefined> {
  return Object.fromEntries(
    Object.keys(bindings).map((key) => [
      key,
      tools.connectors.get(bindingConnector(key))?.manifest.permissionEntities,
    ]),
  );
}

/** Validates a version's bundle as it would be published (client agents: against their bindings). */
export async function validateForPublish(
  tx: Tx,
  // v0.12 W2-D: `slug`, for the account agent's guard (rows without one skip it).
  // v0.14 W4-B: `id`, for the agent's grants (a row without one, a draft not yet saved, has none).
  row: Pick<AgentRow, "tenantId" | "kind" | "bindings"> & { slug?: string; id?: string },
  bundle: AgentBundle,
  ctx: RegistryContext,
  // Skill model (2026-11-10): what already exists (`existingBundle`). A skill step the bundle given
  // doesn't have is new, and a new step may not use a retired kind of skill (`rules_then_ai`, agent
  // mode) or a skill that writes. `"none"`: a first version made here, every step is new. Null or
  // left out: no step is new (a stored version, checked as it is).
  options: {
    previous?: ExistingSteps | null;
    /** A version installed from code (the platform's own agents): its Loops are the platform's. */
    installed?: boolean;
  } = {},
): Promise<ValidationError[]> {
  const { skills, missing } = await skillContext(tx, {
    tenantId: row.tenantId,
    bundle,
    catalog: ctx.catalog,
  });
  // v0.12 W2-B: the automations its use steps pin, and the skills their steps name.
  const used = await automationContext(tx, {
    tenantId: row.tenantId,
    bundle,
    catalog: ctx.catalog,
  });
  const previous = options.previous;
  const existing =
    previous === "none"
      ? new Set<string>()
      : previous
        ? processes.bundleNodeIds(previous)
        : undefined;
  // Review: a step that kept its id but changed its skill is new too.
  const existingSkills =
    previous && previous !== "none" ? processes.bundleStepSkills(previous) : undefined;
  const result = processes.validateBundle(bundle, {
    ...(existing ? { existingStepIds: existing } : {}),
    ...(existingSkills ? { existingStepSkills: existingSkills } : {}),
    skills: { ...used.skills, ...skills },
    // v0.14 W4-A: a client agent's shared ids (`whatsapp.send`) are checked against the connector
    // its bindings name (Twilio or Meta).
    tools: ctx.tools.specs(row.kind === "client" ? row.bindings : undefined),
    models: knownModelIds(),
    ...(ctx.events ? { events: ctx.events } : {}),
    ...(ctx.profiles ? { profiles: ctx.profiles } : {}),
    ...(row.kind === "client"
      ? {
          publish: {
            matrices: await boundMatrices(tx, row),
            // v0.14 W4-B
            grants: await boundGrants(tx, row),
            entities: boundEntities(row.bindings, ctx.tools),
            // The step model: an action switched off on its connector is a publish issue.
            ...(ctx.actionsOff ? { actionsOff: await ctx.actionsOff(tx) } : {}),
          },
          // Email and Text actions resolve from the agent's bindings and channels.
          actions: {
            bound: Object.keys(row.bindings),
            ...(ctx.actionChannels && row.tenantId
              ? { channels: (await ctx.actionChannels(tx, row.tenantId, row.id ?? null)) ?? {} }
              : {}),
          },
        }
      : {}),
    // v0.12 W2-G: a client agent's pack panels must name packs its client has enabled.
    ...(row.kind === "client" && row.tenantId
      ? {
          packs: (
            await tx
              .select({ pack: tenantPack.pack })
              .from(tenantPack)
              .where(eq(tenantPack.tenantId, row.tenantId))
          ).map((p) => p.pack),
        }
      : {}),
    // v0.12 W2-B
    automations: used.automations,
    clientAgent: row.kind === "client",
    // Hand off (2026-11-11): a client agent's hand-off steps, against the client's other agents.
    ...(row.kind === "client" && row.tenantId && holdsHandoff(bundle)
      ? {
          handoff: {
            ...(row.slug !== undefined ? { self: row.slug } : {}),
            agents: await handoffAgents(tx, row.tenantId, ctx),
          },
        }
      : {}),
  });
  const errors = [
    ...(result.errors as ValidationError[]),
    ...automationPublishErrors(bundle, used),
  ];
  // v0.12 W2-D: the account agent (the supervisor and its forks) never reaches a client's tool:
  // no connector or external tool, no binding (docs/plan.md §1.47 "Guards").
  errors.push(
    ...accountAgentProblems({
      slug: row.slug,
      bundle,
      skills: { ...used.skills, ...skills },
      tools: ctx.tools.specs(),
      bindings: row.kind === "client" ? row.bindings : undefined,
      automations: used.automations,
    }),
  );
  if (!options.installed) {
    errors.push(...(await loopPublishErrors(tx, row, bundle, ctx, { ...used.skills, ...skills })));
  }
  // Step model §10f: the agent's grants and data sets name declared record types, and grant writes
  // only where a record type allows them.
  if (ctx.recordTypes) {
    const data = (bundle.definition as { data?: AgentData }).data;
    for (const message of agentDataProblems(data, ctx.recordTypes)) {
      errors.push({
        stepId: null,
        field: "definition.data",
        code: "record_grant_invalid",
        message,
      });
    }
  }
  // Report templates (RT1): a template's files are the platform's, so every client forked from it
  // reads the same file; a client's own file on a template would reach no one.
  if (row.kind !== "client") {
    for (const t of bundle.definition.reportTemplates ?? []) {
      if (t.asset.scope !== "client") continue;
      errors.push({
        stepId: null,
        field: `definition.reportTemplates.${t.id}`,
        code: "report_template_scope",
        message: `the report template ${t.name} is a client's file: upload it again on this template`,
      });
    }
  }
  for (const ref of missing) {
    // Workflow steps are reported by validateBundle; the agent's own skill list is checked here.
    if (!errors.some((e) => e.code === "unknown_skill" && e.message.includes(ref))) {
      errors.push({
        stepId: null,
        field: "definition.skills",
        code: "unknown_skill",
        message: `skill ${ref} not found`,
      });
    }
  }
  return errors;
}

/**
 * Step model §8: a Loop is built and tested in the lab and saved as a skill, and what publishes is
 * a Loop that passed its test set. So an agent is refused a Loop step written in the step (it may
 * be drafted), one that names a skill that isn't a Loop, and one pinned to a Loop version that was
 * never published (`custom:slug@N` still a draft). A built-in or pack Loop ships with its tests.
 */
async function loopPublishErrors(
  tx: Tx,
  row: Pick<AgentRow, "tenantId">,
  bundle: AgentBundle,
  ctx: RegistryContext,
  skills: Record<string, SkillDefinition>,
): Promise<ValidationError[]> {
  const errors: ValidationError[] = [];
  for (const w of bundle.workflows) {
    const loops: Extract<steps.Step, { kind: "loop" }>[] = [];
    steps.eachStep(w.workflow.steps, ({ step }) => {
      if (step.kind === "loop") loops.push(step);
    });
    for (const step of loops) {
      const issue = (code: ValidationCode, message: string) =>
        errors.push({ stepId: step.id, field: "skill", code, message });
      if (!step.skill) {
        issue("loop_unsaved", "Save this Loop as a skill and pass its tests before publishing.");
        continue;
      }
      const def = skills[step.skill];
      if (def && def.loop === undefined) {
        issue("loop_not_a_loop", `${step.skill} isn't a Loop: pick a saved Loop.`);
        continue;
      }
      if (ctx.catalog.get(parseSkillRef(step.skill).id)) continue;
      const untested = await untestedLoopReason(tx, { tenantId: row.tenantId, ref: step.skill });
      if (untested) issue("loop_untested", untested);
    }
  }
  return errors;
}

/**
 * Skill model (2026-11-10): what a version's steps are checked against as already there
 * (`validateForPublish`'s `previous`): a bundle (a step it lacks is new), or `"none"` (every step
 * is new).
 */
export type ExistingSteps = AgentBundle | "none";

/**
 * Skill model (2026-11-10): what already exists for a version, which says which of its steps are
 * new: the nearest published version (live or retired) it was edited from, through any drafts in
 * between; with none, the template version a client agent is based on (itself checked the same
 * way when it is a draft); else nothing (`"none"`: every step is new).
 */
// DECISION (review): only a published version counts as already there. A first version is new work
// unless it is a fork: a fork's v1 is checked against the template version it copies (published,
// so nothing in it is new), and every other v1 (a new agent the operator or the Builder wrote, a
// template made in the back office) has every step new. A draft saved on a draft is checked
// against the published version under both, so a step a draft added is still new in the next.
// Versions installed from code (a seeded or pack template's first version) say so at publish
// (`publish`'s `installed`); the seed writes its rows directly and publishes nothing.
export async function existingBundle(
  tx: Tx,
  v: Pick<AgentVersionRow, "parentVersionId" | "basedOnTemplateVersionId">,
): Promise<ExistingSteps> {
  const seen = new Set<string>();
  const read = (id: string) =>
    tx
      .select({
        bundle: agentVersion.bundle,
        status: agentVersion.status,
        parentVersionId: agentVersion.parentVersionId,
        basedOnTemplateVersionId: agentVersion.basedOnTemplateVersionId,
      })
      .from(agentVersion)
      .where(eq(agentVersion.id, id))
      .then((rows) => rows[0]);
  for (let id = v.parentVersionId; id && !seen.has(id); ) {
    seen.add(id);
    const row = await read(id);
    if (!row) break;
    if (row.status !== "draft") return parseVersionBundle(row.bundle);
    id = row.parentVersionId;
  }
  if (!v.basedOnTemplateVersionId) return "none";
  const tv = await read(v.basedOnTemplateVersionId);
  if (!tv) return "none";
  return tv.status !== "draft" ? parseVersionBundle(tv.bundle) : existingBundle(tx, tv);
}

/**
 * Publishes a version: validation must pass (§10.2), the previous live version is retired, the new
 * one goes live and becomes `live_version_id`, all in the caller's transaction. Publishing a
 * template changes no client agent (invariant 11). Client agents also snapshot the shared skills
 * they use (see snapshotSharedSkills).
 */
export async function publish(
  tx: Tx,
  input: {
    agentId: string;
    versionId: string;
    actorId?: string | null;
    ctx: RegistryContext;
    /**
     * Review: what counts as already there, in place of `existingBundle`'s. A rollback passes the
     * published version it copies: every step in it was published before, so none is new.
     */
    existingFrom?: ExistingSteps;
    /**
     * A version installed from code (a seeded or pack template's first version): its steps are
     * the platform's, not new work, so none is new.
     */
    installed?: boolean;
  },
): Promise<AgentVersionRow> {
  const row = await lockAgent(tx, input.agentId);
  const v = await getVersion(tx, input.versionId);
  if (v.agentId !== row.id) throw notFound(`version ${input.versionId} of agent ${row.slug}`);
  if (v.status === "live") throw new AgentsError("invalid_state", "that version is already live");
  if (row.status === "disabled") {
    throw new AgentsError("invalid_state", "it was discarded: restore it before publishing");
  }
  // PLATFORM_QA STATE-7: a version older than the live one would silently undo every change made
  // since it (a second tab still showing it). Going back is a rollback, which copies it as a new
  // version on top and says so.
  // DECISION: refused with `stale_parent` (409), the code a save over a newer version gets, with
  // its detail's shape: the version that is newer, and the one refused.
  if (row.liveVersionId) {
    const live = await getVersion(tx, row.liveVersionId);
    if (live.version > v.version) {
      throw new AgentsError(
        "stale_parent",
        `v${live.version} went live after v${v.version} was saved. Publishing v${v.version} would undo it, so it wasn't published. To go back to v${v.version}, roll back to it.`,
        { latestVersionId: live.id, latestVersion: live.version, version: v.version },
      );
    }
  }
  const errors = await validateForPublish(tx, row, v.bundle, input.ctx, {
    ...(input.installed ? { installed: true } : {}),
    previous: input.installed
      ? parseVersionBundle(v.bundle)
      : (input.existingFrom ?? (await existingBundle(tx, v))),
  });
  if (errors.length > 0) {
    throw new AgentsError("invalid_bundle", `v${v.version} does not validate`, errors);
  }
  if (row.kind === "client" && row.tenantId) {
    await snapshotSharedSkills(tx, {
      tenantId: row.tenantId,
      bundle: v.bundle,
      catalog: input.ctx.catalog,
    });
    // v0.12 W2-B: and the shared automations its use steps pin (with their skills).
    await snapshotSharedAutomations(tx, {
      tenantId: row.tenantId,
      bundle: v.bundle,
      catalog: input.ctx.catalog,
    });
  }
  if (row.liveVersionId) {
    await tx
      .update(agentVersion)
      .set({ status: "retired" })
      .where(eq(agentVersion.id, row.liveVersionId));
  }
  const [live] = await tx
    .update(agentVersion)
    .set({ status: "live" })
    .where(eq(agentVersion.id, v.id))
    .returning();
  if (!live) throw new Error("publish updated nothing");
  await tx
    .update(agent)
    .set({ liveVersionId: v.id, ...(await followedName(tx, row, v)) })
    .where(eq(agent.id, row.id));
  await insertAgentChange(tx, row, input.actorId, {
    kind: "publish",
    versionId: v.id,
    version: v.version,
    previousVersionId: row.liveVersionId,
  });
  return live;
}

/**
 * AP tests, 2026-12-02 ("AP invoice booking" listed as "AP intake"): the agent's listed name
 * follows its identity's name when a version that renames it is published, unless the listed
 * name was set apart from any identity (then a person chose it, and it stays).
 */
// DECISION: the name follows on publish, not on a draft: the list shows the agent as it runs.
async function followedName(tx: Tx, row: AgentRow, v: AgentVersionRow): Promise<{ name?: string }> {
  const next = parseVersionBundle(v.bundle).definition.identity.name;
  if (!next || next === row.name) return {};
  const [fromIdentity] = await tx
    .select({ id: agentVersion.id })
    .from(agentVersion)
    .where(
      and(
        eq(agentVersion.agentId, row.id),
        ne(agentVersion.id, v.id),
        sql`${agentVersion.bundle} -> 'definition' -> 'identity' ->> 'name' = ${row.name}`,
      ),
    )
    .limit(1);
  return fromIdentity ? { name: next } : {};
}

/** Rollback: the older version's bundle copied as a new version and published. */
export async function rollback(
  tx: Tx,
  input: { agentId: string; toVersionId: string; actorId?: string | null; ctx: RegistryContext },
): Promise<AgentVersionRow> {
  const row = await getAgent(tx, input.agentId);
  const target = await getVersion(tx, input.toVersionId);
  if (target.agentId !== row.id) throw notFound(`version ${input.toVersionId} of ${row.slug}`);
  const copy = await createVersion(tx, {
    agentId: row.id,
    bundle: target.bundle,
    parentVersionId: row.liveVersionId,
    fromOlder: true,
    authorType: "operator",
    authorId: input.actorId ?? null,
    changeNote: `Rollback to v${target.version}`,
    releaseNote: target.releaseNote,
    basedOnTemplateVersionId: target.basedOnTemplateVersionId,
  });
  // DECISION (review): a rollback restores a version that was published (live or retired): its
  // steps are checked as that version's, never as new against the version it replaces (a retired or
  // a writing skill in it keeps running, invariant 3). A version never published (a draft) is new
  // work: its copy is checked as any version is (`existingBundle`), against the live version.
  const published = target.status === "live" || target.status === "retired";
  return publish(tx, {
    agentId: row.id,
    versionId: copy.id,
    actorId: input.actorId ?? null,
    ctx: input.ctx,
    ...(published ? { existingFrom: parseVersionBundle(target.bundle) } : {}),
  });
}

// ── Templates and client agents ──────────────────────────────────────────────────────────────────

export interface NewAgentInput {
  /**
   * The agent's id, made by the caller (uuid v7) when something keyed by it is stored first: the
   * Builder stores a v5 draft's written steps as the agent's step skills before its first version
   * pins them (step model, build item 9). Absent: the database makes one.
   */
  id?: string;
  slug: string;
  name?: string;
  role?: string | null;
  bundle: unknown;
  authorType?: AuthorType;
  authorId?: string | null;
  changeNote?: string | null;
}

/** A template (tenant_id null; operator sessions) with its v1 draft. */
export async function createTemplate(
  tx: Tx,
  input: NewAgentInput & { releaseNote?: string | null },
): Promise<{ agent: AgentRow; version: AgentVersionRow }> {
  const bundle = parseVersionBundle(input.bundle);
  const [row] = await tx
    .insert(agent)
    .values({
      ...(input.id ? { id: input.id } : {}),
      tenantId: null,
      kind: "template",
      slug: input.slug,
      name: input.name ?? bundle.definition.identity.name,
      role: input.role ?? bundle.definition.identity.role,
    })
    .returning();
  if (!row) throw new Error("agent insert returned nothing");
  const version = await createVersion(tx, {
    agentId: row.id,
    bundle,
    authorType: input.authorType ?? "operator",
    authorId: input.authorId ?? null,
    changeNote: input.changeNote ?? "Created",
    releaseNote: input.releaseNote ?? null,
  });
  return { agent: row, version };
}

export interface ClientAgentFields {
  tenantId: string;
  slug: string;
  name?: string;
  serviceName?: string | null;
  serviceDescription?: string | null;
}

async function insertClientAgent(
  tx: Tx,
  fields: ClientAgentFields & {
    role: string | null;
    templateId: string | null;
    testCopy?: boolean;
    id?: string | undefined;
  },
  bundle: AgentBundle,
): Promise<AgentRow> {
  const [row] = await tx
    .insert(agent)
    .values({
      ...(fields.id ? { id: fields.id } : {}),
      tenantId: fields.tenantId,
      kind: "client",
      slug: fields.slug,
      name: fields.name ?? bundle.definition.identity.name,
      role: fields.role,
      templateId: fields.templateId,
      linked: fields.templateId !== null,
      serviceName: fields.serviceName ?? null,
      serviceDescription: fields.serviceDescription ?? null,
      runStatus: "draft",
      testCopy: fields.testCopy ?? false,
    })
    .returning();
  if (!row) throw new Error("agent insert returned nothing");
  return row;
}

/** A client agent written for one client from scratch (no template), with its v1 draft. */
export async function createClientAgent(
  tx: Tx,
  input: ClientAgentFields & Omit<NewAgentInput, "slug">,
): Promise<{ agent: AgentRow; version: AgentVersionRow }> {
  const bundle = parseVersionBundle(input.bundle);
  const row = await insertClientAgent(
    tx,
    { ...input, role: input.role ?? bundle.definition.identity.role, templateId: null },
    bundle,
  );
  const version = await createVersion(tx, {
    agentId: row.id,
    bundle,
    authorType: input.authorType ?? "operator",
    authorId: input.authorId ?? null,
    changeNote: input.changeNote ?? "Created",
    basedOnTemplateVersionId: null,
  });
  return { agent: row, version };
}

/**
 * Forks template version T into client C (ARCHITECTURE §9.3): a client agent whose v1 is a copy
 * of T's bundle, step and path ids kept, `based_on_template_version_id = T`. Nothing of any other
 * client comes along: a template carries no memory, records or connections.
 */
export async function fork(
  tx: Tx,
  input: ClientAgentFields & {
    templateVersionId: string;
    /** The template the caller named: the version must be one of its own (PLATFORM_QA TOOL-2). */
    templateId?: string;
    actorId?: string | null;
    /** A template's test copy (see `templateTestCopy`). */
    testCopy?: boolean;
  },
): Promise<{ agent: AgentRow; version: AgentVersionRow }> {
  const tv = await getVersion(tx, input.templateVersionId);
  if (input.templateId !== undefined && tv.agentId !== input.templateId) {
    throw notFound(`version ${input.templateVersionId} of template ${input.templateId}`);
  }
  const template = await getAgent(tx, tv.agentId);
  if (template.kind !== "template") {
    throw new AgentsError("not_a_template", `${template.slug} is not a template`);
  }
  // PLATFORM_QA TOOL-2 (invariant 11): only a published template version (live or retired) goes to
  // a client. A draft is unreviewed; only the template's own test copy runs one (test runs never
  // write).
  // DECISION: a retired version may still be forked (it was published and reviewed); a draft is
  // refused with 409 `invalid_state`, a version of another template as not found (404).
  if (tv.status === "draft" && !input.testCopy) {
    throw new AgentsError(
      "invalid_state",
      `v${tv.version} of ${template.slug} is a draft: publish it before giving it to a client`,
    );
  }
  const row = await insertClientAgent(
    tx,
    { ...input, role: template.role, templateId: template.id },
    tv.bundle,
  );
  const version = await createVersion(tx, {
    agentId: row.id,
    bundle: tv.bundle,
    authorType: "operator",
    authorId: input.actorId ?? null,
    changeNote: `Forked from ${template.slug} v${tv.version}`,
    basedOnTemplateVersionId: tv.id,
  });
  await insertAgentChange(tx, row, input.actorId, {
    kind: "fork",
    templateId: template.id,
    templateVersionId: tv.id,
  });
  return { agent: row, version };
}

/** The slug of a template's test copy. */
export const testCopySlug = (templateSlug: string): string => `${templateSlug}-test-copy`;

/**
 * The client agent a template version is test-run as, in the Sandbox client (docs/plan.md §1.5
 * "Template test runs"). The first test run forks the template into `tenantId` as its test copy
 * (`test_copy`, never activated); later ones reuse that copy, with its bindings, and give it a new
 * version holding the template version's bundle unless it already has one. Step ids are copied as
 * they are, never regenerated. The template itself never runs for a client.
 */
// DECISION: one test copy per template and client, kept and updated rather than forked afresh, so
// the Sandbox connections bound to it once stay bound for every later test run.
export async function templateTestCopy(
  tx: Tx,
  input: { tenantId: string; templateVersionId: string; actorId?: string | null },
): Promise<{ agent: AgentRow; version: AgentVersionRow }> {
  const tv = await getVersion(tx, input.templateVersionId);
  const template = await getAgent(tx, tv.agentId);
  if (template.kind !== "template") {
    throw new AgentsError("not_a_template", `${template.slug} is not a template`);
  }
  const [existing] = await tx
    .select()
    .from(agent)
    .where(
      and(
        eq(agent.tenantId, input.tenantId),
        eq(agent.templateId, template.id),
        eq(agent.testCopy, true),
      ),
    )
    .for("update");
  if (!existing) {
    return fork(tx, {
      tenantId: input.tenantId,
      slug: testCopySlug(template.slug),
      name: `${template.name} (test copy)`,
      templateVersionId: tv.id,
      actorId: input.actorId ?? null,
      testCopy: true,
    });
  }
  const [same] = await tx
    .select()
    .from(agentVersion)
    .where(
      and(
        eq(agentVersion.agentId, existing.id),
        eq(agentVersion.basedOnTemplateVersionId, tv.id),
        eq(agentVersion.bundleHash, tv.bundleHash),
      ),
    )
    .orderBy(desc(agentVersion.version))
    .limit(1);
  if (same) return { agent: existing, version: same };
  const version = await createVersion(tx, {
    agentId: existing.id,
    bundle: tv.bundle,
    authorType: "operator",
    authorId: input.actorId ?? null,
    changeNote: `Test copy of ${template.slug} v${tv.version}`,
    basedOnTemplateVersionId: tv.id,
  });
  return { agent: existing, version };
}

/**
 * Copies another client's agent into client C: its live bundle (ids kept) and template lineage,
 * but no bindings, memory or learned data (§9.3). Settings marked `clientSpecific` and literal
 * record ids are replaced by the base template's value (or dropped), as for a promotion, so the
 * source client's records never reach C (ARCHITECTURE §14). The copy is re-bound to C's
 * connections later.
 */
export async function copyClientAgent(
  tx: Tx,
  input: ClientAgentFields & {
    sourceAgentId: string;
    actorId?: string | null;
    ctx: Pick<RegistryContext, "catalog">;
  },
): Promise<{ agent: AgentRow; version: AgentVersionRow }> {
  const source = await getAgent(tx, input.sourceAgentId);
  if (source.kind !== "client") {
    throw new AgentsError("not_a_client_agent", `${source.slug} is not a client agent`);
  }
  const sv = await resolveVersion(tx, { agentId: source.id });
  const base =
    source.linked && sv.basedOnTemplateVersionId
      ? (await getVersion(tx, sv.basedOnTemplateVersionId)).bundle
      : null;
  const { skills } = await skillContext(tx, {
    tenantId: source.tenantId,
    bundle: sv.bundle,
    catalog: input.ctx.catalog,
  });
  // Review of 5.10: a path choosing by the source client's records is refused, never guessed.
  const problems: PromotionProblem[] = [];
  const bundle = stripForPromotion(sv.bundle, base, skills, problems);
  refuseProblems(problems);
  const row = await insertClientAgent(
    tx,
    { ...input, role: source.role, templateId: source.linked ? source.templateId : null },
    bundle,
  );
  const version = await createVersion(tx, {
    agentId: row.id,
    bundle,
    authorType: "operator",
    authorId: input.actorId ?? null,
    changeNote: `Copied from another client's ${source.slug} v${sv.version}`,
    basedOnTemplateVersionId: source.linked ? sv.basedOnTemplateVersionId : null,
  });
  await insertAgentChange(tx, row, input.actorId, { kind: "copy", sourceAgentId: source.id });
  return { agent: row, version };
}

// ── Operational fields ───────────────────────────────────────────────────────────────────────────

export interface OperationalPatch {
  /** connector id → connection id of this client. */
  bindings?: Record<string, string>;
  approver?: "client_admin" | "operator" | null;
  serviceName?: string | null;
  serviceDescription?: string | null;
  /** The business area whose owner oversees it (v0.19); null reads it from its bundle again. */
  area?: OwnerArea | null;
}

/** Changes operational fields of a client agent (not a new version) and logs the change. */
export async function updateOperational(
  tx: Tx,
  input: { agentId: string; actorId?: string | null; patch: OperationalPatch },
): Promise<AgentRow> {
  const row = await lockAgent(tx, input.agentId);
  if (row.kind !== "client" || !row.tenantId) {
    throw new AgentsError("not_a_client_agent", "only client agents have bindings and approvers");
  }
  const { patch } = input;
  if (patch.bindings) {
    const ids = Object.values(patch.bindings);
    const rows = ids.length
      ? await tx
          .select()
          .from(connection)
          .where(and(eq(connection.tenantId, row.tenantId), inArray(connection.id, ids)))
      : [];
    for (const [key, id] of Object.entries(patch.bindings)) {
      // DECISION: a binding key is a connector id or `<connector>:<name>` (a connector's
      // `bindingKey`, docs/plan.md §1.26); either way it binds a connection of that connector.
      const connector = bindingConnector(key);
      if (!rows.some((c) => c.id === id && c.connector === connector)) {
        throw new AgentsError(
          "invalid_state",
          `${id} is not this client's ${connector} connection`,
        );
      }
    }
  }
  const before: Record<string, unknown> = {};
  const after: Record<string, unknown> = {};
  for (const key of Object.keys(patch) as (keyof OperationalPatch)[]) {
    if (patch[key] === undefined) continue;
    before[key] = row[key];
    after[key] = patch[key];
  }
  if (Object.keys(after).length === 0) return row;
  const [updated] = await tx
    .update(agent)
    .set(after as Partial<AgentRow>)
    .where(eq(agent.id, row.id))
    .returning();
  await insertAgentChange(tx, row, input.actorId, { kind: "operational", before, after });
  if (!updated) throw new Error("agent update returned nothing");
  return updated;
}

/** Detaches a client agent from its template: it keeps its history, takes no more updates. */
export async function detach(
  tx: Tx,
  input: { agentId: string; actorId?: string | null },
): Promise<AgentRow> {
  const row = await lockAgent(tx, input.agentId);
  if (row.kind !== "client") throw new AgentsError("not_a_client_agent", "templates can't detach");
  const [updated] = await tx
    .update(agent)
    .set({ linked: false })
    .where(eq(agent.id, row.id))
    .returning();
  await insertAgentChange(tx, row, input.actorId, { kind: "detach" });
  if (!updated) throw new Error("agent update returned nothing");
  return updated;
}

/**
 * Re-links a client agent to a template version as its new base: a new draft version (same bundle,
 * new `based_on_template_version_id`), so the next update merges from that base.
 */
export async function relink(
  tx: Tx,
  input: { agentId: string; templateVersionId: string; actorId?: string | null },
): Promise<AgentVersionRow> {
  const row = await lockAgent(tx, input.agentId);
  if (row.kind !== "client") throw new AgentsError("not_a_client_agent", "templates can't link");
  const tv = await getVersion(tx, input.templateVersionId);
  const template = await getAgent(tx, tv.agentId);
  if (template.kind !== "template") throw new AgentsError("not_a_template", "not a template");
  const current = await resolveVersion(tx, { agentId: row.id });
  await tx.update(agent).set({ linked: true, templateId: template.id }).where(eq(agent.id, row.id));
  await insertAgentChange(tx, row, input.actorId, {
    kind: "relink",
    templateId: template.id,
    templateVersionId: tv.id,
  });
  return createVersion(tx, {
    agentId: row.id,
    bundle: current.bundle,
    parentVersionId: current.id,
    // Re-basing the live version, as before STATE-7.
    fromOlder: true,
    authorId: input.actorId ?? null,
    changeNote: `Re-linked to ${template.slug} v${tv.version}`,
    basedOnTemplateVersionId: tv.id,
  });
}

// ── Activation ───────────────────────────────────────────────────────────────────────────────────

/**
 * The areas of the actions a bundle's enabled v5 workflows use (agent setup AS2), for
 * `processArea`'s `actionAreas`: the step model's action catalog's owner of each action.
 */
export function bundleActionAreas(
  bundle: { workflows?: readonly unknown[] } | null | undefined,
  tools: ToolRegistry,
): string[] {
  // A stored bundle is read as it is: only entries with a v5 step list count.
  const workflows = (bundle?.workflows ?? []).flatMap((w) => {
    const entry = w as { enabled?: boolean; workflow?: { steps?: unknown; outputs?: unknown } };
    const wf = entry?.workflow;
    if (!wf || !Array.isArray(wf.steps)) return [];
    return [
      {
        enabled: entry.enabled !== false,
        workflow: { steps: wf.steps, outputs: Array.isArray(wf.outputs) ? wf.outputs : [] },
      } as { enabled: boolean; workflow: Pick<steps.Workflow, "steps" | "outputs"> },
    ];
  });
  if (workflows.length === 0) return [];
  const connectors = new Set(tools.connectors.list().map((c) => c.manifest.id));
  return steps.workflowActionAreas(workflows, (id) => tools.get(id)?.spec, connectors);
}

/**
 * The connectors a bundle needs bound: those its skills require, and the connectors of every
 * connector tool it can call (skills' tools, extra tools, a Do's action).
 */
export function requiredConnectors(
  bundle: AgentBundle,
  skills: Record<string, SkillDefinition>,
  tools: ToolRegistry,
  // v0.12 W2-B: the automations its use steps pin (their `requires.connectors` count too).
  automations: Record<string, AutomationDefinition> = {},
  // v0.14 W4-A: a client agent's bindings, so a shared id needs the connector it is bound to
  // (Twilio or Meta for `whatsapp.send`); without them, the first that supplies it.
  bindings?: Readonly<Record<string, string>>,
): string[] {
  const out = new Set<string>();
  for (const w of bundle.workflows) {
    if (!w.enabled) continue;
    // A Do pins its automation in `uses`.
    for (const ref of stepModelAutomations(w.workflow)) {
      for (const c of automations[ref]?.requires.connectors ?? []) out.add(c);
    }
  }
  const toolIds = new Set(bundle.definition.extraTools);
  const addSkill = (ref: string) => {
    const def = skills[ref] ?? skills[parseSkillRef(ref).id];
    if (!def) return;
    for (const c of def.requiresConnectors) out.add(c);
    for (const t of skillTools(def)) toolIds.add(t);
  };
  for (const s of bundle.definition.skills) addSkill(s.skill);
  for (const w of bundle.workflows) {
    if (!w.enabled) continue;
    // The step model: a Do's skill and action, a Loop's skill and reads; a merged action's tool is
    // resolved from the bindings when it runs, as an action write step's is.
    steps.eachStep(w.workflow.steps, ({ step }) => {
      if (step.kind === "loop") {
        if (step.skill) addSkill(step.skill);
        for (const t of step.reads) toolIds.add(t);
      }
      if (step.kind !== "do") return;
      if (step.uses?.type === "skill") addSkill(step.uses.skill);
      if (step.uses?.type === "action" && !steps.mergedAction(step.uses.action)) {
        toolIds.add(step.uses.action);
      }
    });
    for (const o of w.workflow.outputs) {
      if (o.action && !steps.mergedAction(o.action.action)) toolIds.add(o.action.action);
    }
  }
  for (const id of toolIds) {
    const t = tools.get(id);
    if (t?.kind === "connector") out.add(tools.connectorFor(id, bindings));
    else if (t && isExternalTool(t.spec) && t.spec.connector) out.add(t.spec.connector);
  }
  return [...out].sort();
}

/** The packs a version's skills need (`requiresPacks`), sorted. */
function packsOf(skills: Record<string, SkillDefinition>): string[] {
  return [...new Set(Object.values(skills).flatMap((s) => s.requiresPacks))].sort();
}

/**
 * The packs a bundle's skills need for one client (owner, 2026-11-24): what a fork into the
 * client switches on, and what activation checks. Skills the client can't reach count for nothing
 * here; activation reports them on their own.
 */
export async function requiredPacks(
  tx: Tx,
  input: { tenantId: string; bundle: AgentBundle; catalog: SkillCatalog },
): Promise<string[]> {
  const { skills } = await skillContext(tx, input);
  return packsOf(skills);
}

/** Why a client agent can't become active, by kind: what the agent page's setup list reads. */
export type ActivationIssueCode =
  | "not_client"
  | "test_copy"
  | "retired"
  | "discarded"
  | "no_live_version"
  | "skill_missing"
  | "automation_missing"
  | "connector_unbound"
  | "connection_unusable"
  | "pack_off"
  | "role_empty"
  | "invalid"
  | "no_test_run";

/** One reason a client agent can't become active, with the words `activationProblems` says. */
export interface ActivationIssue {
  code: ActivationIssueCode;
  message: string;
  /** The connector it is about (`connector_unbound`, `connection_unusable`). */
  connector?: string;
  /** `connection_unusable`: the connection's status. */
  status?: string;
  /** `pack_off`: the pack. */
  pack?: string;
  /** `role_empty`: the role or seat. */
  role?: string;
  /** `skill_missing`, `automation_missing`: the reference. */
  ref?: string;
  /** `invalid`: the validator's error. */
  error?: ValidationError;
  /** The version it is about (`invalid`, `no_test_run`). */
  version?: number;
}

/**
 * Why a client agent can't become active (docs/plan.md §1.2 "Client agent activation"): every
 * required connector bound to a usable connection of this client, the skills' packs enabled, a
 * live version that validates against the bindings, and a passing test run of that live version.
 */
// DECISION: "a passing test run since its last publish" is checked as a succeeded test run of the
// live version itself. A version is immutable, so a test of it before publishing (as an update
// merge requires, §10.4) proves the same thing as one after.
export async function activationProblems(
  tx: Tx,
  input: {
    agentId: string;
    ctx: RegistryContext;
    /**
     * Whether the live version needs a passing test run on the client (default yes). Only the
     * platform's own account agent, turned on by default, is activated without one.
     */
    requireTestRun?: boolean | undefined;
  },
): Promise<string[]> {
  return (await activationIssues(tx, input)).map((i) => i.message);
}

/**
 * `activationProblems` with each reason's kind (docs/agent-setup-plan.md AS1). With `versionId`,
 * the check reads that version of the agent as if it were live: the agent page's setup list
 * checks the draft it would publish, before it is published.
 */
// DECISION: with `versionId`, the agent's own state (retired, discarded, a test copy) still
// counts, but "no live version" doesn't: the version asked about is the one going live.
export async function activationIssues(
  tx: Tx,
  input: {
    agentId: string;
    ctx: RegistryContext;
    requireTestRun?: boolean | undefined;
    versionId?: string | undefined;
  },
): Promise<ActivationIssue[]> {
  const row = await getAgent(tx, input.agentId);
  const one = (code: ActivationIssueCode, message: string): ActivationIssue[] => [
    { code, message },
  ];
  if (row.kind !== "client" || !row.tenantId) return one("not_client", "only client agents run");
  if (row.testCopy) {
    return one("test_copy", "a template's test copy only test-runs: fork the template to run it");
  }
  if (row.runStatus === "retired") return one("retired", "the agent is retired");
  if (row.status === "disabled") return one("discarded", "it was discarded: restore it first");
  const versionId = input.versionId ?? row.liveVersionId;
  if (!versionId) return one("no_live_version", "it has no live version: publish one first");
  const live = await getVersion(tx, versionId);
  if (live.agentId !== row.id) throw notFound("version");
  const issues: ActivationIssue[] = [];

  const { skills, missing } = await skillContext(tx, {
    tenantId: row.tenantId,
    bundle: live.bundle,
    catalog: input.ctx.catalog,
  });
  for (const ref of missing) {
    issues.push({
      code: "skill_missing",
      message: `skill ${ref} is not available to this client`,
      ref,
    });
  }
  // v0.12 W2-B: the automations it pins, in this client (its own, or its copies of shared ones).
  const used = await automationContext(tx, {
    tenantId: row.tenantId,
    bundle: live.bundle,
    catalog: input.ctx.catalog,
  });
  for (const ref of used.missing) {
    issues.push({
      code: "automation_missing",
      message: `automation ${ref} is not available to this client`,
      ref,
    });
  }

  const connectors = requiredConnectors(
    live.bundle,
    skills,
    input.ctx.tools,
    used.automations,
    row.bindings,
  );
  const bound = Object.values(row.bindings);
  const rows = bound.length
    ? await tx
        .select()
        .from(connection)
        .where(and(eq(connection.tenantId, row.tenantId), inArray(connection.id, bound)))
    : [];
  for (const c of connectors) {
    const id = row.bindings[c];
    const conn = rows.find((r) => r.id === id && r.connector === c);
    if (!id || !conn) {
      issues.push({
        code: "connector_unbound",
        message: `connector ${c} is not bound`,
        connector: c,
      });
      continue;
    }
    const auth = input.ctx.tools.connectors.get(c)?.manifest.auth;
    const usable = conn.status === "connected" || (conn.status === "pending" && auth === "none");
    if (!usable) {
      issues.push({
        code: "connection_unusable",
        message: `the ${c} connection is ${conn.status}`,
        connector: c,
        status: conn.status,
      });
    }
  }

  const packs = packsOf(skills);
  if (packs.length > 0) {
    const enabled = await tx
      .select({ pack: tenantPack.pack })
      .from(tenantPack)
      .where(eq(tenantPack.tenantId, row.tenantId));
    for (const p of packs) {
      if (!enabled.some((e) => e.pack === p)) {
        issues.push({ code: "pack_off", message: `pack ${p} is not enabled`, pack: p });
      }
    }
  }

  // A required role or seat with nobody in it (docs/plan.md §1.25; setup-plan §4.1).
  for (const role of missingRoles(live.bundle.people ?? [], row.people)) {
    issues.push({
      code: "role_empty",
      message: `nobody is bound to the required role ${role}`,
      role,
    });
  }

  // AS1: a problem names its step by its name and place, never by id (the words people read).
  const places = stepPlaces(live.bundle);
  const many = new Set([...places.values()].map((p) => p.workflow)).size > 1;
  const names = new Map<string, string>();
  for (const [id, p] of places) {
    names.set(id, p.name || "a step with no name");
    names.set(stepSkillRef(row.id, id), p.name || "a step with no name");
  }
  for (const e of await validateForPublish(tx, row, live.bundle, input.ctx)) {
    const place = e.stepId ? places.get(e.stepId) : undefined;
    const where = place ? `, ${placeLabel(place, many)}` : e.stepId ? ", a step" : "";
    issues.push({
      code: "invalid",
      message: `v${live.version}${where}: ${withoutIds(e.message, names)}`,
      error: e,
      version: live.version,
    });
  }

  if (input.requireTestRun === false) return issues;
  const [passed] = await tx
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        eq(run.tenantId, row.tenantId),
        eq(run.agentId, row.id),
        eq(run.agentVersionId, live.id),
        eq(run.mode, "test"),
        eq(run.status, "succeeded"),
      ),
    )
    .limit(1);
  if (!passed) {
    issues.push({
      code: "no_test_run",
      message: `v${live.version} has no passing test run on this client`,
      version: live.version,
    });
  }
  return issues;
}

async function setRunStatus(
  tx: Tx,
  row: AgentRow,
  runStatus: AgentRunStatus,
  actorId: string | null | undefined,
): Promise<AgentRow> {
  const [updated] = await tx
    .update(agent)
    .set({ runStatus })
    .where(eq(agent.id, row.id))
    .returning();
  await insertAgentChange(tx, row, actorId, {
    kind: "run_status",
    before: row.runStatus,
    after: runStatus,
  });
  if (!updated) throw new Error("agent update returned nothing");
  return updated;
}

/** Activates a client agent, or refuses with every reason it can't run yet. */
export async function activate(
  tx: Tx,
  input: {
    agentId: string;
    actorId?: string | null;
    ctx: RegistryContext;
    /** See `activationProblems`. */
    requireTestRun?: boolean;
  },
): Promise<AgentRow> {
  const row = await lockAgent(tx, input.agentId);
  const problems = await activationProblems(tx, {
    agentId: row.id,
    ctx: input.ctx,
    requireTestRun: input.requireTestRun,
  });
  if (problems.length > 0) {
    throw new AgentsError("activation_refused", problems.join("; "), problems);
  }
  if (row.runStatus === "active") return row;
  return setRunStatus(tx, row, "active", input.actorId);
}

/** Pausing stops new runs; runs already going finish. */
export async function pause(
  tx: Tx,
  input: { agentId: string; actorId?: string | null },
): Promise<AgentRow> {
  const row = await lockAgent(tx, input.agentId);
  if (row.runStatus !== "active") {
    throw new AgentsError(
      "invalid_state",
      `only an active agent can pause (it is ${row.runStatus})`,
    );
  }
  return setRunStatus(tx, row, "paused", input.actorId);
}

export async function retire(
  tx: Tx,
  input: { agentId: string; actorId?: string | null },
): Promise<AgentRow> {
  const row = await lockAgent(tx, input.agentId);
  if (row.kind !== "client") throw new AgentsError("not_a_client_agent", "templates don't run");
  return setRunStatus(tx, row, "retired", input.actorId);
}

/** Templates, newest first (operator sessions). */
/** Templates; discarded drafts only when asked for. */
export async function listTemplates(
  tx: Tx,
  options: { discarded?: boolean; published?: boolean } = {},
): Promise<AgentRow[]> {
  return tx
    .select()
    .from(agent)
    .where(
      and(
        isNull(agent.tenantId),
        eq(agent.kind, "template"),
        options.discarded ? undefined : eq(agent.status, "active"),
        options.published ? isNotNull(agent.liveVersionId) : undefined,
      ),
    )
    .orderBy(agent.slug);
}

/**
 * The templates the back office counts as templates (Agent lab's list, Billing's prices): active
 * and published. A draft never published (a test such as "Staging check") is a draft, not one.
 */
// DECISION: one definition for every count of templates, so Billing and Agent lab agree.
export function publishedTemplates(tx: Tx): Promise<AgentRow[]> {
  return listTemplates(tx, { published: true });
}

/** A client's agents; discarded drafts only when asked for. */
export async function listClientAgents(
  tx: Tx,
  tenantId: string,
  options: { discarded?: boolean } = {},
): Promise<AgentRow[]> {
  return tx
    .select()
    .from(agent)
    .where(
      and(
        eq(agent.tenantId, tenantId),
        eq(agent.kind, "client"),
        options.discarded ? undefined : eq(agent.status, "active"),
      ),
    )
    .orderBy(agent.slug);
}

// ── Discarding drafts ────────────────────────────────────────────────────────────────────────────

/**
 * Discards an agent that was never published (a Builder draft the operator doesn't want, or any
 * other unpublished draft): it leaves the lists and can't be activated or routed, its versions
 * stay (invariant 3), and `restoreAgent` brings it back.
 */
// DECISION: discarding sets `agent.status = 'disabled'` (the routers already skip disabled agents)
// instead of deleting: versions are immutable and never deleted, so the agent row stays too. Only
// agents with no live version can be discarded; a published client agent is retired instead, and
// a published template stays (clients' agents may be based on it). The slug stays taken.
export async function discardDraft(
  tx: Tx,
  input: { agentId: string; actorId?: string | null },
): Promise<AgentRow> {
  const row = await lockAgent(tx, input.agentId);
  if (row.status === "disabled") throw new AgentsError("invalid_state", "it is already discarded");
  if (row.liveVersionId) {
    throw new AgentsError(
      "invalid_state",
      row.kind === "client"
        ? "it has been published: retire it instead"
        : "it has been published, so it stays",
    );
  }
  if (row.testCopy) throw new AgentsError("invalid_state", "a test copy is not a draft");
  const [updated] = await tx
    .update(agent)
    .set({ status: "disabled" })
    .where(eq(agent.id, row.id))
    .returning();
  if (!updated) throw new Error("discard updated nothing");
  await insertAgentChange(tx, row, input.actorId, { kind: "discard" });
  return updated;
}

/** Brings a discarded draft back. */
export async function restoreAgent(
  tx: Tx,
  input: { agentId: string; actorId?: string | null },
): Promise<AgentRow> {
  const row = await lockAgent(tx, input.agentId);
  if (row.status !== "disabled") throw new AgentsError("invalid_state", "it is not discarded");
  const [updated] = await tx
    .update(agent)
    .set({ status: "active" })
    .where(eq(agent.id, row.id))
    .returning();
  if (!updated) throw new Error("restore updated nothing");
  await insertAgentChange(tx, row, input.actorId, { kind: "restore" });
  return updated;
}

/** The step model: the automations a v5 workflow's Do steps use, by their pinned refs. */
function stepModelAutomations(workflow: steps.Workflow): string[] {
  const out: string[] = [];
  steps.eachStep(workflow.steps, ({ step }) => {
    if (step.kind === "do" && step.uses?.type === "automation") out.push(step.uses.automation);
  });
  return out;
}
