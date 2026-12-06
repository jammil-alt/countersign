// Environments, sending up (docs/environments-plan.md §4 and §6): the file an operator takes from
// this environment to the other. One agent chosen, its whole handoff group written as the core's
// `AgentCopyFile`, read back with `readCopyFile` before it is answered, so what leaves is what an
// import accepts. Operator only; the request's audit row is joined by one naming every agent,
// version and hash that left (invariant 14); a client in HIPAA mode is refused.

import {
  getVersion,
  latestVersion,
  listClientAgents,
  listTemplates,
  parseVersionBundle,
  resolveCustomSkill,
  untestedLoopReason,
} from "@countersign/agents";
import {
  AGENT_COPY_FORMAT,
  type AgentBundle,
  agentLinks,
  type BundleNeeds,
  bundleBrowserScripts,
  bundleHash,
  bundleNeeds,
  type CopyAgent,
  type CopyAgentEntry,
  type CopyBrowserScriptVersion,
  type CopySkillVersion,
  combineNeeds,
  complianceOf,
  customSkillRefs,
  handoffGroup,
  hashJson,
  isPlatformAgent,
  parseSkillRef,
  readCopyFile,
  routes,
  type SkillDefinition,
  uuidv7,
} from "@countersign/core";
import {
  agentGrant,
  browserScript,
  browserScriptVersion,
  connection,
  type Tx,
  tenant,
  testCase,
} from "@countersign/db";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import type { Hono } from "hono";
import { auditInTx } from "../audit";
import { environmentOf } from "../environment";
import { type AppEnv, auditActor, HttpError, mount, notFound } from "../http";
import { scrubSecrets } from "../mcp/output";
import { deployedSha } from "../ready";
import { signerFor } from "../storage";
import { agentInScope } from "./ops-lineage";

/**
 * Where this Worker runs, as `AgentOrigin.environment` names it.
 * DECISION: a local or test Worker (development) exports as staging, the side a send-up starts
 * from; an empty or unknown ENVIRONMENT is refused (environmentOf, 500).
 */
export const thisEnvironment = (env: {
  ENVIRONMENT?: string | undefined;
}): "staging" | "production" => (environmentOf(env) === "production" ? "production" : "staging");

export function opsAgentExportRoutes(app: Hono<AppEnv>): void {
  mount(app, routes.opsAgentExport, async (ctx) => {
    const { tx, services, session } = ctx;
    const chosen = await agentInScope(ctx, ctx.params.id);
    if (chosen.testCopy) {
      throw new HttpError(
        422,
        "test_copy",
        "A template's test copy isn't sent; send the template.",
      );
    }

    // HIPAA mode: a client's agents don't leave through a connector or a file (§6).
    let clientName: string | null = null;
    if (chosen.tenantId) {
      const [t] = await tx.select().from(tenant).where(eq(tenant.id, chosen.tenantId));
      clientName = t?.name ?? null;
      if (t && complianceOf(t.settings).hipaa) {
        throw new HttpError(
          409,
          "hipaa",
          "This client is in HIPAA mode: its agents can't be exported.",
        );
      }
    }

    // The chosen agent's group, over that client's agents (or the template set), each at its
    // live version, else its newest; the chosen one at the version asked for.
    const rows = chosen.tenantId
      ? await listClientAgents(tx, chosen.tenantId)
      : await listTemplates(tx);
    // DECISION: a template's test copy is made and kept by its own template here; it is no part of
    // a group.
    const all = (rows.some((r) => r.id === chosen.id) ? rows : [chosen, ...rows]).filter(
      (r) => !r.testCopy,
    );
    const versionOf = new Map<string, Awaited<ReturnType<typeof getVersion>>>();
    const members: CopyAgent[] = [];
    for (const r of all) {
      // DECISION: live by default; `drafts=1` reads every member at its newest version, a draft
      // ahead of live included (each entry's `versionId` says which).
      const versionId =
        r.id === chosen.id && ctx.query.version
          ? ctx.query.version
          : ctx.query.drafts
            ? null
            : r.liveVersionId;
      let v = versionId ? await getVersion(tx, versionId) : null;
      if (v && v.agentId !== r.id) throw notFound("version");
      if (!v) {
        v = await latestVersion(tx, r.id);
      }
      if (v) versionOf.set(r.id, v);
      members.push({
        id: r.id,
        slug: r.slug,
        bundle: v ? parseVersionBundle(v.bundle) : null,
      });
    }
    const self = members.find((m) => m.id === chosen.id);
    if (!self?.bundle) throw new HttpError(422, "no_version", "This agent has no version to send.");
    if (isPlatformAgent(self.bundle)) {
      throw new HttpError(
        422,
        "platform_agent",
        "A platform agent exists in both environments; it isn't sent.",
      );
    }
    let group = handoffGroup(chosen.id, members);
    if (ctx.query.only) {
      const wanted = new Set(
        ctx.query.only
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      );
      const inGroup = new Set(group.map((g) => g.id));
      for (const id of wanted) {
        if (!inGroup.has(id)) {
          throw new HttpError(
            422,
            "not_in_group",
            `Agent ${id} isn't in this agent's handoff group.`,
          );
        }
      }
      group = group.filter((g) => wanted.has(g.id));
      if (group.length === 0) throw new HttpError(422, "nothing_to_send", "No agent to send.");
    }

    // A hand-off to a workflow that is switched off would stop the run there: refused here.
    for (const g of group) {
      for (const link of g.bundle ? agentLinks(g.bundle) : []) {
        if (link.kind !== "handoff_step" && link.kind !== "handoff_output") continue;
        const target = members.find((m) => m.slug === link.agent)?.bundle;
        const wf = target?.workflows.find((w) => w.slug === link.toWorkflow);
        if (wf && !wf.enabled) {
          throw new HttpError(
            422,
            "handoff_target_disabled",
            `${g.slug} hands off to ${link.agent}'s workflow ${link.toWorkflow}, which is switched off.`,
          );
        }
      }
    }

    const environment = thisEnvironment(services.env);
    const agentEntries: CopyAgentEntry[] = [];
    const skills = new Map<string, CopySkillVersion>();
    const scripts = new Map<string, CopyBrowserScriptVersion>();
    const needs: BundleNeeds[] = [];
    const tools = services.platform.tools.specs();
    const connectors = new Set(services.platform.connectors.list().map((c) => c.manifest.id));
    const skillDefs: Record<string, SkillDefinition> = {};

    for (const g of group) {
      const row = all.find((r) => r.id === g.id);
      const v = versionOf.get(g.id);
      if (!row || !v || !g.bundle) continue;
      const bundle: AgentBundle = g.bundle;
      agentEntries.push({
        agentId: row.id,
        slug: row.slug,
        name: row.name,
        kind: row.kind === "template" ? "template" : "client",
        templateId: row.templateId ?? null,
        versionId: v.id,
        // As the version stores it: the hash is over exactly this.
        bundle: v.bundle as AgentBundle,
        bundleHash: await bundleHash(v.bundle),
        origin: (row.origin as CopyAgentEntry["origin"]) ?? {
          environment,
          agentId: row.id,
          versionId: v.id,
        },
        // What a pull gives its stand-in (§5): the stage, the area and the shape of the grants.
        ...(row.tenantId
          ? {
              setup: {
                stage: row.stage ?? null,
                area: row.area ?? null,
                grants: await grantShapes(tx, row.tenantId, row.id),
              },
            }
          : {}),
      });

      for (const ref of customSkillRefs(bundle)) {
        const { id } = parseSkillRef(ref);
        const resolved = await resolveCustomSkill(tx, { tenantId: row.tenantId, ref });
        if (!resolved?.version) {
          const untested = await untestedLoopReason(tx, { tenantId: row.tenantId, ref });
          throw new HttpError(
            422,
            "skill_missing",
            untested ?? `${row.name} uses ${ref}, which isn't here.`,
          );
        }
        skillDefs[ref] = resolved.definition;
        const key = `${id}@${resolved.version}`;
        if (!skills.has(key)) {
          skills.set(key, {
            id: id as CopySkillVersion["id"],
            version: resolved.version,
            definition: resolved.definition,
            hash: await hashJson(resolved.definition),
          });
        }
      }

      if (row.tenantId) {
        for (const { site, script } of bundleBrowserScripts(bundle)) {
          const [s] = await tx
            .select()
            .from(browserScript)
            .where(
              and(
                eq(browserScript.tenantId, row.tenantId),
                eq(browserScript.site, site),
                eq(browserScript.slug, script),
              ),
            );
          if (!s?.publishedVersion) continue;
          const [sv] = await tx
            .select()
            .from(browserScriptVersion)
            .where(
              and(
                eq(browserScriptVersion.scriptId, s.id),
                eq(browserScriptVersion.version, s.publishedVersion),
              ),
            );
          const key = `${site}/${script}@${s.publishedVersion}`;
          if (sv && !scripts.has(key)) {
            scripts.set(key, {
              site,
              slug: script,
              version: sv.version,
              definition: sv.definition as CopyBrowserScriptVersion["definition"],
              hash: await hashJson(sv.definition),
            });
          }
        }
      }
    }
    for (const g of group) {
      if (g.bundle) needs.push(bundleNeeds(g.bundle, { tools, skills: skillDefs, connectors }));
    }

    const file: Record<string, unknown> = {
      format: AGENT_COPY_FORMAT,
      source: { environment },
      exportedBy: session.user.id,
      // The commit this Worker runs, when deploy.yml set one: the import compares it with its own.
      ...(deployedSha(services.env.DEPLOYED_SHA)
        ? { sourceCommit: deployedSha(services.env.DEPLOYED_SHA) }
        : {}),
      agents: agentEntries,
      skills: [...skills.values()],
      browserScripts: [...scripts.values()],
      needs: {
        ...combineNeeds(needs),
        release: deployedSha(services.env.DEPLOYED_SHA) ?? "unknown",
      },
    };

    // A client's agents carry who they are for and its approval matrix, and the cases runs made.
    if (chosen.tenantId && clientName) {
      const conns = await tx
        .select({ connector: connection.connector, permissions: connection.permissions })
        .from(connection)
        .where(eq(connection.tenantId, chosen.tenantId))
        .orderBy(asc(connection.createdAt), asc(connection.id));
      const matrix: Record<
        string,
        Record<"read" | "create" | "update" | "delete", "auto" | "approval" | "off">
      > = {};
      for (const c of conns) {
        const { read, create, update, delete: del } = c.permissions;
        matrix[c.connector] ??= { read, create, update, delete: del };
      }
      file.client = { id: chosen.tenantId, name: clientName, matrix };
      // DECISION: only cases a run made (E6: source `run`, not archived) travel; they are
      // lookalikes with made-up values. Manual and Builder cases stay where they were written.
      const cases = await tx
        .select()
        .from(testCase)
        .where(
          and(
            eq(testCase.tenantId, chosen.tenantId),
            eq(testCase.targetKind, "agent"),
            eq(testCase.source, "run"),
            isNull(testCase.archivedAt),
            inArray(
              testCase.targetId,
              agentEntries.map((a) => a.agentId),
            ),
          ),
        )
        .orderBy(asc(testCase.createdAt), asc(testCase.id));
      if (cases.length > 0) {
        file.testCases = cases.map((c) => ({
          agentId: c.targetId,
          name: c.name,
          input: c.input,
          fixtures: c.fixtures,
          expected: c.expected,
          matcher: c.matcher,
          required: c.required,
          sourceRef: c.sourceRef,
        }));
      }
    }

    // What leaves must be what an import reads: through the JSON a client gets.
    const read = await readCopyFile(JSON.parse(JSON.stringify(file)));
    if (!read.file) {
      throw new HttpError(
        422,
        "export_invalid",
        read.refusals.map((r) => r.message).join(" "),
        read.refusals,
      );
    }

    // DECISION: the file is stored in object storage (under the client's own prefix, so retention
    // deletes it with the rest; templates' under `agent-copy/templates/`) and answered as a link,
    // so it never passes through a model or `scrubSecrets`. The whole file comes back only with
    // `inline=1` (the web's download button).
    const fileId = uuidv7();
    const bytes = new TextEncoder().encode(JSON.stringify(file));
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const key = chosen.tenantId
      ? `tenants/${chosen.tenantId.toLowerCase()}/agent-copy/${fileId}.json`
      : `agent-copy/templates/${fileId}.json`;
    const filename = `mezonas-${thisEnvironment(services.env)}-${chosen.slug}.json`;
    await services.deps.objects(services.env).put(key, bytes, { contentType: "application/json" });
    const ttl = 15 * 60;
    const downloadUrl = await signerFor(
      services.env,
      new URL(ctx.c.req.url).origin,
      () => filename,
    ).signedGetUrl(key, { expiresInSeconds: ttl });

    // Fields the model-facing tools would blank (`scrubSecrets`): named, so the person knows.
    const warnings = scrubbedFields(file, scrubSecrets(file));

    // The audit row names each agent with its version and the start of its hash (ids and hashes).
    const target: Record<string, string> = {
      environment,
      count: String(agentEntries.length),
      file: fileId,
    };
    for (const a of agentEntries) {
      target[a.agentId] = `${a.versionId} ${a.bundleHash.slice(0, 16)}`;
    }
    await auditInTx(tx, ctx.c, {
      ...auditActor(session),
      tenantId: chosen.tenantId,
      action: "agent.export",
      outcome: "ok",
      httpStatus: 200,
      target,
    });
    if (ctx.query.inline) return file;
    // DECISION: `with=file` (the MCP tool's `inline`) answers the usual link and summary and the
    // whole file beside them, so a client can save it without fetching the link.
    return {
      ...(ctx.query.with ? { file } : {}),
      fileId,
      hash,
      downloadUrl,
      expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
      agents: agentEntries.map((a) => ({
        agentId: a.agentId,
        slug: a.slug,
        name: a.name,
        versionId: a.versionId,
        bundleHash: a.bundleHash,
      })),
      warnings,
    };
  });
}

/** An agent's grants as shapes: by connector, the ceiling it narrows to (never a connection). */
async function grantShapes(tx: Tx, tenantId: string, agentId: string) {
  const rows = await tx
    .select({ connector: connection.connector, limits: agentGrant.limits })
    .from(agentGrant)
    .innerJoin(connection, eq(connection.id, agentGrant.connectionId))
    .where(and(eq(agentGrant.agentId, agentId), eq(agentGrant.tenantId, tenantId)));
  return Object.fromEntries(rows.map((r) => [r.connector, r.limits]));
}

/** The paths where `scrubbed` differs from `original` (a secret-named field was blanked). */
function scrubbedFields(original: unknown, scrubbed: unknown, path = "", out: string[] = []) {
  if (out.length >= 10) return out;
  if (Array.isArray(original) && Array.isArray(scrubbed)) {
    original.forEach((v, i) => {
      scrubbedFields(v, scrubbed[i], `${path}[${i}]`, out);
    });
  } else if (original && scrubbed && typeof original === "object" && typeof scrubbed === "object") {
    for (const [k, v] of Object.entries(original)) {
      scrubbedFields(v, (scrubbed as Record<string, unknown>)[k], path ? `${path}.${k}` : k, out);
    }
  } else if (JSON.stringify(original) !== JSON.stringify(scrubbed)) {
    out.push(path);
  }
  return out;
}
