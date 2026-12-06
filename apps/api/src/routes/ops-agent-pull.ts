// Pulling down (docs/environments-plan.md §5): a production export landed on staging in the
// client's stand-in, "<client>, from production": a Sandbox client made on the first pull and
// reused after. The pull writes only into the stand-in, never any other client.
//
// The agents come down as they are (mode, stage, approvals, the shape of the grants, triggers,
// people roles) with these swaps, which keep production's real things out and never travel back
// up as changes (`withBaseSwaps`): each connector binds to the stand-in's connection of that
// kind; each people role gets a persona (an example.com address, a 555-01xx number); the agents'
// own channels are the stand-in's (none set: the account's); scheduled triggers are off in place;
// intake senders and a user-id approver are made up or cleared; a browser script's typed text and
// examples become placeholders. Never comes down: records, documents, runs, memory, aliases,
// catalogs, connections, secrets, contacts, usage (the file carries none of them). Each pulled
// version is published in the stand-in (it is scratch) unless it can't be there yet (no
// connection of a kind it uses): it stays a draft, and the answer says why.

import {
  type AgentRow,
  AgentsError,
  type AgentVersionRow,
  createClientAgent,
  createVersion,
} from "@countersign/agents";
import {
  type AgentBundle,
  type AgentCopyFile,
  bundleNeeds,
  type CopyAgentEntry,
  checkNeeds,
  complianceOf,
  readCopyFile,
  rewriteSkillRefs,
  routes,
  type SkillDefinition,
  standInBundle,
  standInScript,
  uuidv7,
} from "@countersign/core";
import {
  admitTenant,
  agent,
  agentGrant,
  agentVersion,
  browserScript,
  browserScriptVersion,
  ClientLockedError,
  connection,
  contact,
  membership,
  tenant,
  testCase,
} from "@countersign/db";
import { and, asc, desc, eq, inArray, isNull, like, sql } from "drizzle-orm";
import type { Hono } from "hono";
import { auditInTx } from "../audit";
import { overLink, productionLink } from "../env-link/link";
import { environmentOf } from "../environment";
import { type AppEnv, type HandlerCtx, HttpError, mountLong } from "../http";
import { createContact } from "../messaging/contacts";
import {
  environmentHas,
  fetchFile,
  type ImportRefusal,
  landSkills,
  needsOf,
  originOf,
  ownStepSkillsFirst,
  publishLoops,
  publishOne,
  refuse,
  renameFor,
} from "./ops-agent-import";

type Ctx = HandlerCtx<typeof routes.opsAgentPull>;

/** What a pull writes in a version's change note, and what "changes since the last pull" counts from. */
const PULLED = "Pulled from ";

// DECISION: a development Worker (local, tests) plays staging for a pull; only production refuses.
const isProduction = (env: { ENVIRONMENT?: string | undefined }) =>
  environmentOf(env) === "production";

/** The persona for one role: made once in the stand-in, found again by its note. */
async function personaFor(ctx: Ctx, tenantId: string, role: string) {
  const { tx } = ctx;
  const note = `Stand-in persona for the role ${role}`;
  const [found] = await tx
    .select()
    .from(contact)
    .where(and(eq(contact.tenantId, tenantId), eq(contact.notes, note)));
  if (found) return { id: found.id, name: found.name };
  const taken = new Set(
    (await tx.select({ phone: contact.phone }).from(contact).where(eq(contact.tenantId, tenantId)))
      .map((c) => c.phone)
      .filter((p): p is string => p !== null),
  );
  // 555-01xx, as the Sandbox's own people have; the first free one from 50.
  let n = 50;
  while (taken.has(`+1512555${String(100 + n).padStart(4, "0")}`)) n++;
  if (n > 99) {
    throw new HttpError(422, "too_many_personas", "The stand-in has no 555-01xx numbers left.");
  }
  // A short hash of the exact role keeps `ap_clerk` and `ap-clerk` apart.
  let h = 0;
  for (const ch of role) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const slug = `${role.replace(/[^a-z0-9]+/g, "-")}-${h.toString(16).slice(0, 6)}`;
  const row = await createContact(
    tx,
    tenantId,
    {
      name: `Persona ${role}`,
      email: `${slug}.persona@example.com`,
      phone: `+1512555${String(100 + n).padStart(4, "0")}`,
      roles: [role],
      notes: note,
      consent: { channels: ["email", "sms"], source: "stand-in persona" },
    },
    ctx.session.user.id,
  );
  return { id: row.id, name: row.name };
}

/** The stand-in for the source client: found by what it stands in for, else made. */
async function standInFor(ctx: Ctx, file: AgentCopyFile) {
  const { tx, session } = ctx;
  const client = file.client as NonNullable<AgentCopyFile["client"]>;
  const source = file.source.environment;
  const [found] = await tx
    .select()
    .from(tenant)
    .where(
      and(
        inArray(tenant.id, [...ctx.tenantIds]),
        sql`${tenant.settings}->'standIn'->>'clientId' = ${client.id}`,
        sql`${tenant.settings}->'standIn'->>'environment' = ${source}`,
      ),
    );
  if (found) {
    // Only a Sandbox client stands in: a row that says otherwise is never written to.
    if ((found.settings as { sandbox?: unknown }).sandbox !== true) {
      throw refuse([
        {
          code: "stand_in_not_sandbox",
          subject: found.id,
          message: `${found.name} is marked as a stand-in but isn't a Sandbox client: nothing was changed.`,
        },
      ]);
    }
    return { row: found, created: false };
  }
  const [row] = await tx
    .insert(tenant)
    .values({
      name: `${client.name}, from ${source}`,
      timezone: "UTC",
      settings: {
        sandbox: true,
        connectors_offered: [],
        // DECISION: the stand-in says which client it stands in for, so a later pull finds it.
        standIn: { environment: source, clientId: client.id, clientName: client.name },
      },
    })
    .returning();
  if (!row) throw new Error("tenant insert returned nothing");
  // As `opsCreateClient`: the operator who makes it serves it, in this transaction too.
  if (!(await admitTenant(tx, row.id))) throw new ClientLockedError([row.id]);
  await tx
    .insert(membership)
    .values({ tenantId: row.id, userId: session.user.id, role: "operator" });
  ctx.accountChanged();
  return { row, created: true };
}

/** Versions made in the stand-in since the agent's last pull: changes not sent up (§5). */
async function unsentChanges(ctx: Ctx, a: AgentRow) {
  const versions = await ctx.tx
    .select()
    .from(agentVersion)
    .where(eq(agentVersion.agentId, a.id))
    .orderBy(desc(agentVersion.version));
  const last = versions.find((v) => v.changeNote?.startsWith(PULLED));
  if (!last) return [];
  return versions
    .filter((v) => v.version > last.version)
    .map((v) => ({
      version: v.version,
      status: v.status,
      authorType: v.authorType,
      changeNote: v.changeNote,
    }));
}

async function pull(ctx: Ctx, file: AgentCopyFile, productionAgentId?: string) {
  const { tx, services, session, body } = ctx;
  const source = file.source.environment;
  // DECISION: a pull takes production's agents; staging's only on a Worker that isn't production,
  // so staging-to-staging works for tests.
  if (source !== "production" && source !== "staging") {
    throw refuse([
      {
        code: "unknown_source",
        subject: source,
        message: `We pull agents from production, not ${source}.`,
      },
    ]);
  }
  const refusals: ImportRefusal[] = [];
  const client = file.client;
  if (!client) {
    refusals.push({
      code: "no_client",
      message: "The file doesn't say which client its agents are for: export it again.",
    });
  } else if (client.hipaa === true) {
    refusals.push({
      code: "hipaa",
      subject: client.id,
      message: "That client is in HIPAA mode: its agents aren't pulled.",
    });
  }
  for (const e of file.agents) {
    if (e.kind !== "client") {
      refusals.push({
        code: "template_not_pulled",
        agent: e.slug,
        message: `${e.name} is a template: a pull takes a client's agents.`,
      });
    }
  }
  refusals.push(...checkNeeds(needsOf(ctx, file), environmentHas(ctx)));
  if (refusals.length > 0) throw refuse(refusals);

  const { row: standIn, created } = await standInFor(ctx, file);
  // The stand-in is ours and a Sandbox: never a client in HIPAA mode (it is made so, kept so).
  if (complianceOf(standIn.settings as Record<string, unknown>).hipaa) {
    throw refuse([
      { code: "hipaa", subject: standIn.id, message: "The stand-in is in HIPAA mode." },
    ]);
  }
  const tenantId = standIn.id;

  // A slug the stand-in already uses for an agent that wasn't pulled from this one.
  for (const e of file.agents) {
    const [same] = await tx
      .select({ id: agent.id, origin: agent.origin })
      .from(agent)
      .where(and(eq(agent.tenantId, tenantId), eq(agent.slug, e.slug)));
    if (same && same.origin?.agentId !== e.agentId) {
      throw refuse([
        {
          code: "slug_taken",
          agent: e.slug,
          message: `${e.name}: the stand-in already has an agent called ${e.slug} that didn't come from it.`,
        },
      ]);
    }
  }

  // The stand-in's copies of these agents, found by what they were pulled from.
  const existing = new Map<string, AgentRow>();
  for (const e of file.agents) {
    const [a] = await tx
      .select()
      .from(agent)
      .where(
        and(
          eq(agent.tenantId, tenantId),
          sql`${agent.origin}->>'environment' = ${source}`,
          sql`${agent.origin}->>'agentId' = ${e.agentId}`,
        ),
      );
    if (a) existing.set(e.agentId, a);
  }
  if (!body.force) {
    const changed = [];
    for (const a of existing.values()) {
      const versions = await unsentChanges(ctx, a);
      if (versions.length > 0)
        changed.push({ agentId: a.id, slug: a.slug, name: a.name, versions });
    }
    if (changed.length > 0) {
      throw new HttpError(
        409,
        "unsent_changes",
        `${changed.map((c) => c.name).join(", ")} ${changed.length === 1 ? "has" : "have"} changes in the stand-in since the last pull. Send them up first, or pull again with force to replace them.`,
        { agents: changed },
      );
    }
  }

  // The stand-in's connections, by connector (the oldest, a connected one first).
  const conns = await tx
    .select()
    .from(connection)
    .where(eq(connection.tenantId, tenantId))
    .orderBy(asc(connection.createdAt), asc(connection.id));
  const connOf = new Map<string, (typeof conns)[number]>();
  for (const c of conns) {
    const was = connOf.get(c.connector);
    if (!was || (was.status !== "connected" && c.status === "connected"))
      connOf.set(c.connector, c);
  }
  const { platform } = services;
  const specs = Object.fromEntries(platform.tools.list().map((t) => [t.spec.id, t.spec]));
  const known = new Set(platform.connectors.list().map((c) => c.manifest.id));
  const skillDefs: Record<string, SkillDefinition> = Object.fromEntries(
    file.skills.map((s) => [`${s.id}@${s.version}`, s.definition]),
  );
  // Production's approval matrix for each connector, onto the stand-in's connection of that kind.
  // Delete stays off whatever a file says (invariant 8).
  const notes: string[] = [];
  const noConnection = new Set<string>();
  for (const [connector, matrix] of Object.entries(client?.matrix ?? {})) {
    const c = connOf.get(connector);
    if (!c) {
      noConnection.add(connector);
      continue;
    }
    await tx
      .update(connection)
      .set({ permissions: { ...c.permissions, ...matrix, delete: "off" } })
      .where(and(eq(connection.id, c.id), eq(connection.tenantId, tenantId)));
  }

  const missing = new Set<string>();
  const personas = new Map<string, { role: string; contactId: string; name: string }>();
  const swaps = { schedulesOff: 0, emailIntake: 0, approver: 0, browserScripts: 0 };
  const landed: {
    entry: CopyAgentEntry;
    row: AgentRow;
    version: AgentVersionRow | null;
    how: "new" | "replaced" | "unchanged";
  }[] = [];
  const mapped = new Map<string, string>();
  for (const e of file.agents) mapped.set(e.agentId, existing.get(e.agentId)?.id ?? uuidv7());

  for (const e of file.agents) {
    const agentId = mapped.get(e.agentId) as string;
    const old = existing.get(e.agentId);
    const plan = {
      entry: { ...e, bundle: ownStepSkillsFirst(e.bundle, e.agentId, e.templateId) },
      kind: "client" as const,
      agentId,
      tenantId,
    };
    const sk: ImportRefusal[] = [];
    const numbers = await landSkills(ctx, file, plan, sk, { ownScopeOnly: true });
    if (sk.length > 0) throw refuse(sk);
    const renamed = rewriteSkillRefs(plan.entry.bundle, numbers, renameFor(plan));
    if (renamed.unmapped.length > 0) {
      throw refuse(
        renamed.unmapped.map((ref) => ({
          code: "skill_missing_from_file",
          agent: e.slug,
          subject: ref,
          message: `${e.name} uses the skill ${ref}, which couldn't be matched here.`,
        })),
      );
    }
    const swapped = standInBundle(renamed.bundle);
    swaps.schedulesOff += swapped.swaps.schedulesOff;
    if (swapped.swaps.emailIntake) swaps.emailIntake++;
    if (swapped.swaps.approver) swaps.approver++;
    const bundle: AgentBundle = swapped.bundle;
    const changeNote = `${PULLED}${source} (agent ${e.agentId}, version ${e.versionId})`;

    let row: AgentRow;
    let version: AgentVersionRow | null;
    let how: "new" | "replaced" | "unchanged" = "replaced";
    if (old) {
      row = old;
      try {
        version = await createVersion(tx, {
          agentId: old.id,
          bundle,
          authorType: "import",
          authorId: session.user.id,
          changeNote,
        });
      } catch (error) {
        if (!(error instanceof AgentsError) || error.code !== "no_op") throw error;
        how = "unchanged";
        version = null;
      }
    } else {
      const made = await createClientAgent(tx, {
        id: agentId,
        tenantId,
        slug: e.slug,
        name: e.name,
        bundle,
        authorType: "import",
        authorId: session.user.id,
        changeNote,
      });
      row = made.agent;
      version = made.version;
      how = "new";
    }

    // What the agent has outside its versions: its stage as production had it (D4), the area, the
    // stand-in's own bindings, a persona for each role, its channels the account's (none set).
    const needs = bundleNeeds(bundle, { tools: specs, connectors: known, skills: skillDefs });
    const bindings: Record<string, string> = {};
    for (const connector of needs.connectors) {
      const c = connOf.get(connector);
      if (c) bindings[connector] = c.id;
      else missing.add(connector);
    }
    const people: AgentRow["people"] = {};
    for (const r of bundle.people ?? []) {
      const p = await personaFor(ctx, tenantId, r.role);
      personas.set(r.role, { role: r.role, contactId: p.id, name: p.name });
      people[r.role] = { contactIds: [p.id] };
    }
    await tx
      .update(agent)
      .set({
        origin: originOf(file, e),
        bindings,
        people,
        channels: {},
        approver: null,
        ...(e.setup
          ? { stage: e.setup.stage, area: (e.setup.area ?? null) as AgentRow["area"] }
          : {}),
      })
      .where(and(eq(agent.id, row.id), eq(agent.tenantId, tenantId)));
    for (const [connector, limits] of Object.entries(e.setup?.grants ?? {})) {
      const connectionId = bindings[connector];
      if (!connectionId) continue;
      await tx
        .insert(agentGrant)
        .values({ tenantId, agentId: row.id, connectionId, limits, updatedBy: session.user.id })
        .onConflictDoUpdate({
          target: [agentGrant.agentId, agentGrant.connectionId],
          set: { limits, updatedBy: session.user.id },
        });
    }
    landed.push({ entry: e, row, version, how });
  }

  // Browser scripts, with their typed text and examples made placeholders, where the stand-in has
  // a browser login of the script's site.
  const skippedScripts: string[] = [];
  for (const s of file.browserScripts) {
    const login = conns.find(
      (c) => c.connector === "browser" && (c.config as { site?: unknown } | null)?.site === s.site,
    );
    if (!login) {
      skippedScripts.push(`${s.site}/${s.slug}`);
      continue;
    }
    const definition = standInScript(s.definition);
    const [have] = await tx
      .select()
      .from(browserScript)
      .where(
        and(
          eq(browserScript.tenantId, tenantId),
          eq(browserScript.site, s.site),
          eq(browserScript.slug, s.slug),
        ),
      );
    const script =
      have ??
      (
        await tx
          .insert(browserScript)
          .values({
            tenantId,
            connectionId: login.id,
            site: s.site,
            slug: s.slug,
            name: definition.name,
            recording: {},
            createdBy: session.user.id,
            createdSide: "operator",
          })
          .returning()
      )[0];
    if (!script) throw new Error("script insert returned nothing");
    const [max] = await tx
      .select({ n: sql<number | null>`max(${browserScriptVersion.version})` })
      .from(browserScriptVersion)
      .where(eq(browserScriptVersion.scriptId, script.id));
    const next = (max?.n ?? 0) + 1;
    await tx.insert(browserScriptVersion).values({
      tenantId,
      scriptId: script.id,
      version: next,
      definition,
      recordedBy: session.user.id,
      recordedSide: "operator",
    });
    await tx
      .update(browserScript)
      .set({ publishedVersion: next, publishedBy: session.user.id, publishedAt: new Date() })
      .where(and(eq(browserScript.id, script.id), eq(browserScript.tenantId, tenantId)));
    swaps.browserScripts++;
  }

  // The cases runs made, against the pulled agents; the stand-in's earlier ones are archived.
  let cases = 0;
  for (const l of landed) {
    await tx
      .update(testCase)
      .set({ archivedAt: new Date() })
      .where(
        and(
          eq(testCase.tenantId, tenantId),
          eq(testCase.targetKind, "agent"),
          eq(testCase.targetId, l.row.id),
          like(testCase.sourceRef, "pulled:%"),
          isNull(testCase.archivedAt),
        ),
      );
  }
  for (const t of file.testCases ?? []) {
    const target = mapped.get(t.agentId);
    if (!target) continue;
    await tx.insert(testCase).values({
      tenantId,
      targetKind: "agent",
      targetId: target,
      name: t.name,
      input: t.input ?? null,
      fixtures: t.fixtures,
      expected: t.expected ?? null,
      matcher: t.matcher,
      required: t.required,
      source: "run",
      sourceRef: `pulled:${t.sourceRef ?? ""}`,
      createdBy: session.user.id,
    });
    cases++;
  }

  // Publish what was pulled (the stand-in is scratch). What can't go live yet, for want of a
  // connection of a kind it uses, stays a draft with the reason.
  const why = new Map<string, string>();
  const live = new Set<string>();
  let left = landed.filter((l) => l.version);
  for (const l of left) {
    try {
      await publishLoops(tx, l.row, (l.version as AgentVersionRow).bundle);
    } catch (error) {
      if (!(error instanceof HttpError)) throw error;
      why.set(l.row.id, error.message);
      left = left.filter((x) => x !== l);
    }
  }
  while (left.length > 0) {
    const next: typeof left = [];
    for (const l of left) {
      const fresh = (
        await tx
          .select()
          .from(agent)
          .where(and(eq(agent.id, l.row.id), eq(agent.tenantId, tenantId)))
      )[0] as AgentRow;
      try {
        await publishOne(ctx, fresh, l.version as AgentVersionRow);
        live.add(l.row.id);
        why.delete(l.row.id);
      } catch (error) {
        if (!(error instanceof AgentsError) || error.code !== "invalid_bundle") throw error;
        const errors = (error.details ?? []) as { message?: string }[];
        why.set(
          l.row.id,
          errors
            .map((x) => x.message)
            .filter(Boolean)
            .slice(0, 3)
            .join("; ") || error.message,
        );
        next.push(l);
      }
    }
    if (next.length === left.length) break;
    left = next;
  }

  await auditInTx(tx, null, {
    tenantId,
    actorKind: "user",
    actorUserId: session.user.id,
    action: "agent.pull",
    outcome: "ok",
    target: {
      source,
      // Pulled over the production link, not from a file.
      ...(productionAgentId ? { link: "production", productionAgent: productionAgentId } : {}),
      client: (client as NonNullable<typeof client>).id,
      standIn: tenantId,
      created: String(created),
      swaps: JSON.stringify(swaps),
      missingConnections: [...missing].sort().join(","),
      ...Object.fromEntries(
        landed.map((l) => [
          `agent:${l.row.slug}`,
          `${l.how} ${l.row.id} ${l.version ? `v${l.version.version} ${l.version.bundleHash}` : "-"} from ${l.entry.agentId} ${l.entry.versionId} ${l.entry.bundleHash}`,
        ]),
      ),
    },
  });
  return {
    client: { id: tenantId, name: standIn.name, created },
    agents: landed.map((l) => ({
      slug: l.row.slug,
      name: l.row.name,
      agentId: l.row.id,
      versionId: l.version?.id ?? l.row.liveVersionId ?? null,
      version: l.version?.version ?? null,
      landed: l.how,
      stage: l.entry.setup?.stage ?? null,
      published: live.has(l.row.id) || (l.how === "unchanged" && l.row.liveVersionId !== null),
      notPublished: why.get(l.row.id) ?? null,
    })),
    missingConnections: [...missing].sort(),
    personas: [...personas.values()],
    swaps,
    testCases: cases,
    skippedBrowserScripts: skippedScripts,
    notes: [
      ...notes,
      ...(noConnection.size > 0
        ? [
            `No connection of these kinds in the stand-in yet, so their approval matrix and grants weren't copied: ${[...noConnection].sort().join(", ")}. Connect them there, then pull again.`,
          ]
        : []),
    ],
  };
}

/** Production's export of one of its client agents, over the production link. */
async function linkedExport(env: Ctx["services"]["env"], session: Ctx["session"], agentId: string) {
  const { link, key } = productionLink(env, session);
  return overLink(() => link.export({ key, operatorEmail: session.user.email, agentId }));
}

export function opsAgentPullRoutes(app: Hono<AppEnv>): void {
  // The link is fetched and the file read before any transaction opens (a slow link must not
  // hold the request's one connection); the writes then run in one short transaction.
  mountLong(app, routes.opsAgentPull, async (ctx) => {
    if (isProduction(ctx.services.env)) {
      throw new HttpError(
        422,
        "pull_on_production",
        "Agents are pulled down to staging; production is where they are built from.",
      );
    }
    const { file: given, url, productionAgentId } = ctx.body;
    const sources = [given, url, productionAgentId].filter((x) => x !== undefined).length;
    if (sources !== 1) {
      throw new HttpError(
        422,
        "invalid_body",
        "send the file, the url to fetch it from, or a production agent's id (one of them)",
      );
    }
    // The production link (docs/environment-link-plan.md): production's own export of that
    // agent, as this operator there; it changes nothing in production but its audit rows.
    const raw =
      productionAgentId !== undefined
        ? await linkedExport(ctx.services.env, ctx.session, productionAgentId)
        : url !== undefined
          ? await fetchFile(ctx.services, url)
          : given;
    const read = await readCopyFile(raw);
    if (!read.file) throw refuse(read.refusals);
    const file = read.file;
    return ctx.inTx((scoped) =>
      pull(
        { ...ctx, tx: scoped.tx, tenantIds: scoped.tenantIds } as unknown as Ctx,
        file,
        productionAgentId,
      ),
    );
  });
}
