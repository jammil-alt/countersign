// Sending up through the MCP server (docs/environments-plan.md §6): agent_import lands a send-up
// file as drafts, through the back office's own import route as this operator (`invokeRoute`:
// roles, client scope, the import's checks and its audit rows).
//
// DECISION (E3b review): the tool takes the export's signed link, so the file (whole bundles)
// need not pass through the model; the Worker fetches it from a Mezonas environment. DECISION: a
// client with no way to reach the link may give the file itself (`file`, as agent_export's
// `inline` answers it), passed on as the Bring in screen's upload does; exactly one of the two.
// It only makes drafts, so it takes no confirm. Publishing the drafts together is the
// import's publish route (POST /api/ops/agents/import/publish) through ops_call, which takes the
// two-step confirm like every other publish.

import { isUuid, routes } from "@countersign/core";
import { z } from "zod";
import { HttpError, invokeRoute } from "../http";
import type { OpsToolCtx } from "./ops-tools";
import { clip, dataResult } from "./output";
import type { Tool } from "./protocol";

const Id = z.string().refine(isUuid, "not an id");

const FILE = z
  .record(z.string(), z.unknown())
  .describe("Or the file itself: the JSON object agent_export gave with inline true");

/** Exactly one of the link and the file. */
const oneOfUrlFile = (a: { url?: string | undefined; file?: unknown }) =>
  (a.url === undefined) !== (a.file === undefined);
const ONE_OF = { error: "give exactly one of url and file" } as const;

/** The pull's: exactly one of the link, the file and a production agent's id. */
const oneOfThree = (a: { url?: string | undefined; file?: unknown; agent?: string | undefined }) =>
  [a.url, a.file, a.agent].filter((x) => x !== undefined).length === 1;
const ONE_OF_THREE = { error: "give exactly one of url, file and agent" } as const;

/** The conflicts' choices, by agent slug, as the import route takes them. */
const RESOLUTIONS = z
  .record(
    z.string(),
    z
      .array(
        z.union([
          z.strictObject({
            path: z.string().max(2000),
            choice: z.enum(["ours", "theirs", "base"]),
          }),
          z.strictObject({
            path: z.string().max(2000),
            choice: z.literal("value"),
            value: z.unknown(),
          }),
        ]),
      )
      .max(500),
  )
  .optional()
  .describe("Choices for conflicts an earlier call sent back, by agent slug");

/** One line per agent an import landed, and the publish call's input. */
function landed(tool: string, out: z.output<typeof routes.opsAgentImport.response>, where: string) {
  const drafts = out.agents.filter((x) => x.version);
  const lines = out.agents.map(
    (x) =>
      `${x.name} (${x.slug}): ${x.landed === "unchanged" ? "unchanged, no draft" : `${x.landed}, draft v${x.version?.version}`}${x.approvals.length ? `; ${x.approvals.length} approval${x.approvals.length === 1 ? "" : "s"} set back` : ""}${x.widenings.length ? `; it ${x.widenings.join("; ")}` : ""}`,
  );
  return dataResult(
    tool,
    [
      `Imported as drafts${where}, nothing published: ${drafts.length} of ${out.agents.length} agents.`,
      ...lines,
      drafts.length
        ? `Publish them together with ops_call opsAgentImportPublish${where ? " on production" : ""}.`
        : "",
    ]
      .filter(Boolean)
      .join("\n"),
    {
      clientId: out.clientId,
      agents: out.agents,
      publish: {
        versions: drafts.map((x) => ({ agentId: x.agentId, versionId: x.version?.id })),
      },
    },
  );
}

const agentImport: Tool<OpsToolCtx> = {
  name: "agent_import",
  title: "Import agents sent up from the other environment",
  description:
    "Land a send-up file (from agent_export on the other Mezonas environment) here as drafts: an agent that came from one here is merged into it as a new draft (settings changed here kept, approvals never looser than live), a new one becomes a new agent whose first version is the draft. The live versions keep running. Give the export's download link as url, or the file itself as file (the JSON object agent_export answers with inline true; exactly one of the two), and client for any client agent (they land, new or merged, in that client only; templates need none). Refused, changing nothing, when anything it needs isn't here, a definition doesn't validate, a handoff wouldn't land, or the client is in HIPAA mode; the answer lists each problem. The same setting changed on both sides comes back as conflicts: call again with resolutions (by agent slug, each {path, choice: ours|theirs|base}). Then publish the drafts together with ops_call on opsAgentImportPublish (versions: each agentId and versionId from this answer).",
  input: z
    .strictObject({
      url: z
        .url()
        .max(4000)
        .optional()
        .describe("The export's download link (agent_export's downloadUrl)"),
      file: FILE.optional(),
      client: Id.optional().describe("The client the file's client agents land in, new or merged"),
      resolutions: RESOLUTIONS,
    })
    .refine(oneOfUrlFile, ONE_OF),
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  async run(ctx, args) {
    const a = args as {
      url?: string;
      file?: Record<string, unknown>;
      client?: string;
      resolutions?: Record<string, unknown[]>;
    };
    ctx.audit.target = a.client ? { client: a.client } : {};
    let out: z.output<typeof routes.opsAgentImport.response>;
    try {
      out = await invokeRoute(
        ctx.app,
        ctx.c,
        ctx.session,
        routes.opsAgentImport,
        {
          body: {
            ...(a.url ? { url: a.url } : { file: a.file }),
            ...(a.client ? { clientId: a.client } : {}),
            ...(a.resolutions ? { resolutions: a.resolutions } : {}),
          },
        },
        ctx.via ?? "mcp",
      );
    } catch (error) {
      // The conflicts are the answer to look at, not a failure: say them, with what to send back.
      if (error instanceof HttpError && error.code === "import_conflicts") {
        return dataResult("agent_import", `${error.message}`, {
          conflicts: clip(error.details, 12_000),
        });
      }
      throw error;
    }
    ctx.audit.outcome = "done";
    return landed("agent_import", out, "");
  },
};

const agentSend: Tool<OpsToolCtx> = {
  name: "agent_send",
  title: "Send a client agent to production",
  description:
    "On staging: send a client agent and the agents it hands work to straight to a production client over the production link, as agent_export then agent_import on production would, without a file. They land in that client as drafts, as you on production (production finds you by your email among its operators, and only for clients you serve there): an agent that came from one there is merged into it as a new draft, approvals never looser than live; a new one starts at the bench stage. The live versions keep running. client is the production client's id (ops_call opsProductionClients lists them); drafts true sends each agent's newest version instead of its live one. Templates don't go this way. Refused, changing nothing, as agent_import is; the same setting changed on both sides comes back as conflicts: call again with resolutions. Publish the drafts in production's back office (agent_publish or ops_call opsAgentImportPublish there); a live agent's draft needs a passing test run there first. Answers 409 link_off where the link isn't set up: use agent_export and agent_import.",
  input: z.strictObject({
    agent: Id.describe("The client agent here to send, with its handoff group"),
    client: Id.describe("The production client it lands in"),
    drafts: z
      .boolean()
      .optional()
      .describe("Send each agent's newest version, a draft ahead of live included"),
    resolutions: RESOLUTIONS,
  }),
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  async run(ctx, args) {
    const a = args as {
      agent: string;
      client: string;
      drafts?: boolean;
      resolutions?: Record<string, unknown[]>;
    };
    ctx.audit.target = { agent: a.agent, productionClient: a.client };
    let out: z.output<typeof routes.opsAgentSend.response>;
    try {
      out = await invokeRoute(
        ctx.app,
        ctx.c,
        ctx.session,
        routes.opsAgentSend,
        {
          params: { id: a.agent },
          body: {
            clientId: a.client,
            ...(a.drafts ? { drafts: true } : {}),
            ...(a.resolutions ? { resolutions: a.resolutions } : {}),
          },
        },
        ctx.via ?? "mcp",
      );
    } catch (error) {
      if (error instanceof HttpError && error.code === "import_conflicts") {
        return dataResult("agent_send", `${error.message}`, {
          conflicts: clip(error.details, 12_000),
        });
      }
      throw error;
    }
    ctx.audit.outcome = "done";
    return landed("agent_send", out, " in production");
  },
};

/** agent_send is staging's: production has no link of its own (./routes.ts leaves it out there). */
export const STAGING_ONLY_TOOLS: ReadonlySet<string> = new Set(["agent_send"]);

const agentPull: Tool<OpsToolCtx> = {
  name: "agent_pull",
  title: "Pull production agents down into their stand-in client",
  description:
    "On staging: take a production client agent (its production id as agent, fetched over the production link; or production's agent_export: its downloadUrl as url, or the file itself as file, the JSON object it answers with inline true; exactly one of the three) into the stand-in client \"<client>, from production\" (a test client like Mezonas Lab, made on the first pull and reused), published there so runs can start by hand. Writes only into the stand-in, never another client. Connectors bind to the stand-in's own connections (kinds it lacks are named in missingConnections; an agent needing one stays a draft), each people role gets a made-up persona, scheduled triggers are off, intake senders and approver ids are made up or cleared, browser script text becomes placeholders; mode, stage and approvals stay as production had them. Cases made from production runs come too. If the stand-in's copies have changes since the last pull the answer is a 409 listing them; call again with force true to replace them. Refused, changing nothing, for a HIPAA client, anything needed that isn't here, or a template.",
  input: z
    .strictObject({
      url: z
        .url()
        .max(4000)
        .optional()
        .describe("The export's download link (agent_export's downloadUrl)"),
      file: FILE.optional(),
      agent: Id.optional().describe(
        "Or a production client agent's id, fetched over the production link (409 link_off where it isn't set up)",
      ),
      force: z
        .boolean()
        .optional()
        .describe("Replace copies that have changes since the last pull"),
    })
    .refine(oneOfThree, ONE_OF_THREE),
  annotations: {
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  async run(ctx, args) {
    const a = args as {
      url?: string;
      file?: Record<string, unknown>;
      agent?: string;
      force?: boolean;
    };
    let out: z.output<typeof routes.opsAgentPull.response>;
    try {
      out = await invokeRoute(
        ctx.app,
        ctx.c,
        ctx.session,
        routes.opsAgentPull,
        {
          body: {
            ...(a.agent
              ? { productionAgentId: a.agent }
              : a.url
                ? { url: a.url }
                : { file: a.file }),
            ...(a.force ? { force: true } : {}),
          },
        },
        ctx.via ?? "mcp",
      );
    } catch (error) {
      if (error instanceof HttpError && error.code === "unsent_changes") {
        return dataResult("agent_pull", error.message, { changes: clip(error.details, 12_000) });
      }
      throw error;
    }
    ctx.audit.target = { client: out.client.id };
    ctx.audit.outcome = "done";
    const lines = out.agents.map(
      (x) =>
        `${x.name} (${x.slug}): ${x.landed}${x.published ? ", published" : `, draft${x.notPublished ? ` (${x.notPublished})` : ""}`}`,
    );
    return dataResult(
      "agent_pull",
      [
        `${out.client.created ? "Made" : "Used"} the stand-in ${out.client.name}; ${out.agents.length} agents pulled, ${out.testCases} test cases.`,
        ...lines,
        out.missingConnections.length
          ? `Add a connection of each kind to the stand-in: ${out.missingConnections.join(", ")}.`
          : "",
        ...out.notes,
      ]
        .filter(Boolean)
        .join("\n"),
      out,
    );
  },
};

export const IMPORT_TOOLS: readonly Tool<OpsToolCtx>[] = [agentImport, agentSend, agentPull];
