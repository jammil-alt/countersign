// "Get <agent> ready" (docs/agent-setup-plan.md §5, AS5): the client's side of an agent's setup
// list, read from the same facts as the back office's "Get it live" (`agentSetupFacts`, without
// ours) in the portal's transaction, for one client (invariant 1). The items are the client's, in
// their words, never the agent's bundle, instructions, prompts, models or cost (invariant 11).
// Answers go through the routes Getting started already has (connect, the account check, seats,
// the setup checklist, the try, the scope); the one new answer is "Who sends it work?", which
// marks the people the client picks so the trigger takes them. It changes the client's own
// directory, logged on each contact (`contact_change`), never the agent's version or a rule.

import {
  type AgentStage,
  buildClientSetup,
  type ClientAgentSetup,
  type ClientSetupLine,
  type ClientSetupViewer,
  clientSetupItems,
  clientSetupLine,
  type SetupSendersBody,
  sendersItemId,
} from "@countersign/core";
import { agent, appUser, contact, membership, type Tx } from "@countersign/db";
import { leadDisplayName, leadOf } from "@countersign/threads";
import { and, eq, inArray, sql } from "drizzle-orm";
import { ensureSeesAgent } from "../assigned";
import { type HandlerCtx, HttpError, notFound } from "../http";
import { createContact, updateContact } from "../messaging/contacts";
import { agentSetupFacts } from "./agent-list";
import { setupAgents } from "./overview";

type Ctx = Pick<HandlerCtx<never>, "tx" | "services">;
type AgentRow = typeof agent.$inferSelect;

export interface ClientReader extends ClientSetupViewer {
  tenantId: string;
  userId: string;
  /** The agents a limited client user sees; null: all. */
  sees: readonly string[] | null;
}

/** A client agent of this client that this person sees (a template's test copy has no list). */
export async function clientAgent(
  tx: Tx,
  reader: Pick<ClientReader, "tenantId" | "sees">,
  agentId: string,
): Promise<AgentRow> {
  ensureSeesAgent(reader.sees, agentId);
  const [row] = await tx
    .select()
    .from(agent)
    .where(
      and(
        eq(agent.id, agentId),
        eq(agent.tenantId, reader.tenantId),
        eq(agent.kind, "client"),
        eq(agent.testCopy, false),
      ),
    );
  if (!row) throw notFound("agent");
  return row;
}

export async function leadName(tx: Tx, tenantId: string): Promise<{ name: string } | null> {
  const lead = await leadOf(tx, tenantId);
  return lead ? { name: leadDisplayName(lead) } : null;
}

async function setupOf(
  ctx: Ctx,
  row: AgentRow,
  reader: ClientReader,
  lead: { name: string } | null,
): Promise<ClientAgentSetup> {
  const { facts } = await agentSetupFacts(ctx, row, { client: true });
  return buildClientSetup(
    facts,
    {
      agentId: row.id,
      name: row.serviceName ?? row.name,
      about: row.serviceDescription?.trim() || null,
      stage: (row.stage ?? null) as AgentStage | null,
      lead,
    },
    reader,
  );
}

/** One agent's list for the person reading. */
// DECISION: readable at any stage, not only while it is being set up: a link from the Inbox or
// the lead's email still opens it once the trial starts, and it then says what is done.
export async function clientAgentSetup(
  ctx: Ctx,
  reader: ClientReader,
  agentId: string,
): Promise<ClientAgentSetup> {
  const row = await clientAgent(ctx.tx, reader, agentId);
  return setupOf(ctx, row, reader, await leadName(ctx.tx, reader.tenantId));
}

/** Every agent being set up that this person sees, with what it needs from them. */
export async function clientSetupLines(ctx: Ctx, reader: ClientReader): Promise<ClientSetupLine[]> {
  const rows = await setupAgents(ctx.tx, reader.tenantId, reader.sees);
  if (rows.length === 0) return [];
  const lead = await leadName(ctx.tx, reader.tenantId);
  const out: ClientSetupLine[] = [];
  for (const row of rows) out.push(clientSetupLine(await setupOf(ctx, row, reader, lead)));
  return out;
}

/**
 * "Who sends it work?": marks each person picked so the trigger takes them, with its tag (added)
 * or its relationship (set). A team member with no contact of the same email gets one.
 */
export async function markSenders(
  ctx: Ctx,
  reader: ClientReader,
  input: { agentId: string; itemId: string; body: SetupSendersBody },
): Promise<ClientAgentSetup> {
  const { tx } = ctx;
  const { tenantId } = reader;
  const row = await clientAgent(tx, reader, input.agentId);
  const { facts } = await agentSetupFacts(ctx, row, { client: true });
  const sender = facts.senders.find((s) => sendersItemId(s.id) === input.itemId);
  if (!sender) throw notFound("setup item");
  // AS7: the client admin, or the colleague it was sent to.
  const item = clientSetupItems(facts, reader).find((i) => i.id === input.itemId);
  if (!item?.canAnswer) {
    throw new HttpError(
      403,
      "forbidden",
      "Your admin answers this one. Ask them to send it to you if it's yours.",
    );
  }
  const marks = sender.marks;
  if (!marks) {
    throw new HttpError(
      422,
      "not_pickable",
      "Who sends it work is set by your Mezonas lead for this one. Ask Sloan to pass it on.",
    );
  }
  const log = { source: "agent_setup", agentId: row.id, item: input.itemId };
  const mark = async (c: typeof contact.$inferSelect) => {
    if ("tag" in marks) {
      const roles = c.roles ?? [];
      if (roles.some((r) => r.trim().toLowerCase() === marks.tag.toLowerCase())) return;
      await updateContact(tx, tenantId, c.id, { roles: [...roles, marks.tag] }, reader.userId, {
        log,
      });
      return;
    }
    if (c.relationship === marks.relationship) return;
    await updateContact(
      tx,
      tenantId,
      c.id,
      { relationship: marks.relationship as never },
      reader.userId,
      { log },
    );
  };

  const contactIds = [...new Set(input.body.contactIds ?? [])];
  if (contactIds.length > 0) {
    const rows = await tx
      .select()
      .from(contact)
      .where(and(eq(contact.tenantId, tenantId), inArray(contact.id, contactIds)));
    if (rows.length !== contactIds.length) throw notFound("contact");
    for (const c of rows) await mark(c);
  }

  const userIds = [...new Set(input.body.userIds ?? [])];
  if (userIds.length > 0) {
    const members = await tx
      .select({ userId: membership.userId, name: appUser.name, email: appUser.email })
      .from(membership)
      .innerJoin(appUser, eq(appUser.id, membership.userId))
      .where(and(eq(membership.tenantId, tenantId), inArray(membership.userId, userIds)));
    if (members.length !== userIds.length) throw notFound("team member");
    for (const m of members) {
      const email = m.email.trim().toLowerCase();
      const [known] = await tx
        .select()
        .from(contact)
        .where(and(eq(contact.tenantId, tenantId), sql`lower(${contact.email}) = ${email}`));
      if (known) {
        await mark(known);
        continue;
      }
      // DECISION: a team member picked who isn't in the directory is added to it, by their name
      // and sign-in email, already marked; nothing else about them is assumed.
      await createContact(
        tx,
        tenantId,
        {
          name: m.name?.trim() || email,
          email,
          ...("tag" in marks
            ? { roles: [marks.tag] }
            : { relationship: marks.relationship as never }),
        },
        reader.userId,
      );
    }
  }
  return setupOf(ctx, row, reader, await leadName(tx, tenantId));
}
