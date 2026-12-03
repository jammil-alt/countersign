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
} from "@countersign/agents";
import {
  AGENT_COPY_FORMAT,
  type AgentBundle,
  type AgentCopyFile,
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
} from "@countersign/core";
import { browserScript, browserScriptVersion, tenant } from "@countersign/db";
import { and, eq } from "drizzle-orm";
import type { Hono } from "hono";
import { auditInTx } from "../audit";
import { type AppEnv, auditActor, HttpError, mount, notFound } from "../http";
import { deployedSha } from "../ready";
import { agentInScope } from "./ops-lineage";

/** Where this Worker runs, as `AgentOrigin.environment` names it. */
export const thisEnvironment = (env: { ENVIRONMENT?: string | undefined }): string =>
  env.ENVIRONMENT?.trim().toLowerCase() || "development";

export function opsAgentExportRoutes(app: Hono<AppEnv>): void {
  mount(app, routes.opsAgentExport, async (ctx) => {
    const { tx, services, session } = ctx;
    const chosen = await agentInScope(ctx, ctx.params.id);

    // HIPAA mode: a client's agents don't leave through a connector or a file (§6).
    if (chosen.tenantId) {
      const [t] = await tx.select().from(tenant).where(eq(tenant.id, chosen.tenantId));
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
    const all = rows.some((r) => r.id === chosen.id) ? rows : [chosen, ...rows];
    const versionOf = new Map<string, Awaited<ReturnType<typeof getVersion>>>();
    const members: CopyAgent[] = [];
    for (const r of all) {
      const versionId =
        r.id === chosen.id && ctx.query.version ? ctx.query.version : r.liveVersionId;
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
        versionId: v.id,
        // As the version stores it: the hash is over exactly this.
        bundle: v.bundle as AgentBundle,
        bundleHash: await bundleHash(v.bundle),
        origin: row.origin ?? { environment, agentId: row.id, versionId: v.id },
      });

      for (const ref of customSkillRefs(bundle)) {
        const { id } = parseSkillRef(ref);
        const resolved = await resolveCustomSkill(tx, { tenantId: row.tenantId, ref });
        if (!resolved?.version) {
          throw new HttpError(422, "skill_missing", `${row.name} uses ${ref}, which isn't here.`);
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
      agents: agentEntries,
      skills: [...skills.values()],
      browserScripts: [...scripts.values()],
      needs: {
        ...combineNeeds(needs),
        release: deployedSha(services.env.DEPLOYED_SHA) ?? "unknown",
      },
    };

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

    // DECISION: the audit row names each agent with its version and the start of its hash (ids and
    // hashes only, never bodies); the row's target holds up to 50 strings of 200 characters.
    const target: Record<string, string> = { environment, count: String(agentEntries.length) };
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
    return file as AgentCopyFile as unknown as Record<string, unknown>;
  });
}
