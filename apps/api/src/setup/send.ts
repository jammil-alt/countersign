// Sending setup items to a colleague (docs/agent-setup-plan.md §7, AS7), built on the intake's Ask
// someone else (`portalIntakeAsk`, ../routes/intake.ts): our branded email, and an invitation when
// the person has no login. One item, or the ticked ones, to one person of the client: one of the
// team, an employee in the directory (invited as a client user; the client admin only), or
// someone not listed (added as an employee and invited; the admin only). A seat that signs and the
// scope are the admin's and are never sent; an item only an admin may answer goes only to an
// admin. Who it was sent to, by whom and when is kept with the item's progress
// (`agent.stage_state.setup[id].sent`, operational, never in a version), with the line the email
// lists it by and the sender's note (redacted), so the email is rendered at send from there.
// Everything is the agent's own client (invariant 1); the email names people and the client to
// Resend, so HIPAA mode refuses it as the intake's does (invariant 14).

import {
  buildClientSetup,
  type ClientAgentSetup,
  clientSetupItems,
  notificationLink,
  parseCoveredProcessors,
  readStageState,
  redactAnswer,
  type SetupProgress,
  type SetupSendBody,
  type SetupSendPeople,
  type SetupSendPerson,
  type SetupSendResult,
} from "@countersign/core";
import {
  type AgentStageState,
  agent,
  appUser,
  contact,
  membership,
  notification,
  tenant,
} from "@countersign/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import { type HandlerCtx, HttpError, notFound } from "../http";
import { createContact } from "../messaging/contacts";
import { mailerFromEnv } from "../notify/mailer";
import { originOf } from "../notify/outbox";
import { notifyDepsFromEnv, sendNow } from "../notify/tick";
import { onboardingEmailRefusal, setupSendKey } from "../onboarding/emails";
import { inviteToClient } from "../routes/onboarding";
import { agentSetupFacts } from "./agent-list";
import { type ClientReader, clientAgent, leadName } from "./client-list";

type Ctx = Pick<HandlerCtx<never>, "tx" | "services" | "afterCommit">;

/** Where the colleague's link lands: their items only (mock-up screen 6). */
export const mineSetupPath = (agentId: string) => `/getting-started/agents/${agentId}/mine`;

interface Member {
  userId: string;
  name: string;
  email: string;
  role: "client_admin" | "client_user";
  canSign: boolean;
  signedIn: boolean;
  agentIds: string[] | null;
}

async function members(ctx: Pick<Ctx, "tx">, tenantId: string): Promise<Member[]> {
  const rows = await ctx.tx
    .select({
      userId: membership.userId,
      role: membership.role,
      canSign: membership.canSign,
      agentIds: membership.agentIds,
      name: appUser.name,
      email: appUser.email,
      workosUserId: appUser.workosUserId,
    })
    .from(membership)
    .innerJoin(appUser, eq(appUser.id, membership.userId))
    .where(
      and(
        eq(membership.tenantId, tenantId),
        inArray(membership.role, ["client_admin", "client_user"]),
      ),
    );
  return rows.map((r) => ({
    userId: r.userId,
    name: r.name?.trim() || r.email,
    email: r.email.trim().toLowerCase(),
    role: r.role as Member["role"],
    canSign: r.role === "client_admin" || r.canSign,
    signedIn: !!r.workosUserId,
    agentIds: r.role === "client_admin" ? null : (r.agentIds ?? null),
  }));
}

const seesAgent = (m: Pick<Member, "agentIds">, agentId: string) =>
  m.agentIds === null || m.agentIds.includes(agentId);

/**
 * Who the items could go to: the team first (admins, then the rest), then the employees in the
 * directory with an address and no login, each saying whether they can sign in.
 */
// DECISION: a member who doesn't see this agent (limited to others on Team) isn't listed: they
// couldn't open the items. A directory employee is listed only with an email to invite them at.
export async function sendPeople(
  ctx: Pick<Ctx, "tx">,
  reader: ClientReader,
  agentId: string,
): Promise<SetupSendPeople> {
  await clientAgent(ctx.tx, reader, agentId);
  const team = await members(ctx, reader.tenantId);
  const emails = new Set(team.map((m) => m.email));
  const employees = await ctx.tx
    .select({ id: contact.id, name: contact.name, email: contact.email })
    .from(contact)
    .where(
      and(
        eq(contact.tenantId, reader.tenantId),
        eq(contact.relationship, "employee"),
        sql`${contact.email} is not null`,
      ),
    )
    .orderBy(contact.name);
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const people: SetupSendPerson[] = [
    ...team
      .filter((m) => seesAgent(m, agentId))
      .sort((a, b) => (a.role === b.role ? byName(a, b) : a.role === "client_admin" ? -1 : 1))
      .map(
        (m): SetupSendPerson => ({
          id: m.userId,
          kind: "member",
          name: m.name,
          role: m.role === "client_admin" ? "admin" : "team",
          login: m.signedIn ? "yes" : "invited",
          canSign: m.canSign,
          me: m.userId === reader.userId,
        }),
      ),
    ...employees
      .filter((c) => !emails.has((c.email ?? "").trim().toLowerCase()))
      .map(
        (c): SetupSendPerson => ({
          id: c.id,
          kind: "contact",
          name: c.name,
          role: "employee",
          login: "no",
          canSign: false,
          me: false,
        }),
      ),
  ];
  const admin = team.filter((m) => m.role === "client_admin").sort(byName)[0];
  return {
    people,
    canInvite: reader.role === "client_admin",
    admin: admin?.name ?? null,
  };
}

/** The person the items go to, found or invited. */
async function recipient(
  ctx: Ctx,
  reader: ClientReader,
  to: SetupSendBody["to"],
  invite: { providerEmail: boolean; agentId: string },
): Promise<{ member: Member; invited: boolean }> {
  const { tx } = ctx;
  const team = await members(ctx, reader.tenantId);
  const admins = team.filter((m) => m.role === "client_admin");
  const askAdmin = (name: string) =>
    new HttpError(
      403,
      "admin_only",
      admins[0]
        ? `Ask ${admins[0].name} to invite ${name}: only your admin invites someone new.`
        : `Only your admin can invite ${name}.`,
    );
  if ("userId" in to) {
    const m = team.find((x) => x.userId === to.userId);
    // The portal never learns who serves the client: an operator is "not found", as a stranger.
    if (!m) throw notFound("member");
    return { member: m, invited: false };
  }
  let name: string;
  let email: string;
  if ("contactId" in to) {
    const [c] = await tx
      .select()
      .from(contact)
      .where(and(eq(contact.id, to.contactId), eq(contact.tenantId, reader.tenantId)));
    if (!c) throw notFound("contact");
    if (!c.email) {
      throw new HttpError(
        422,
        "no_email",
        `${c.name} has no email address in your directory. Add one there first.`,
      );
    }
    name = c.name;
    email = c.email.trim().toLowerCase();
  } else {
    name = to.name;
    email = to.email;
  }
  const known = team.find((m) => m.email === email);
  if (known) return { member: known, invited: false };
  if (reader.role !== "client_admin") throw askAdmin(name);
  if ("email" in to) {
    // Not listed: they join the directory as an employee, then are invited.
    const [listed] = await tx
      .select({ id: contact.id })
      .from(contact)
      .where(and(eq(contact.tenantId, reader.tenantId), sql`lower(${contact.email}) = ${email}`));
    if (!listed) {
      await createContact(
        tx,
        reader.tenantId,
        { name, email, relationship: "employee" },
        reader.userId,
      );
    }
  }
  // DECISION (coordinator, 2026-11-30; open for the owner): invited as a client user who signs
  // (a reader can't answer an item, as a colleague asked on the intake can), but sees only this
  // agent, since they were sent its items; the client admin can give more on Team. When our own
  // email goes, the sign-in provider sends none (one email, not two).
  const invited = await inviteToClient(
    ctx,
    reader.tenantId,
    { email, name, role: "client_user", canSign: true, agentIds: [invite.agentId] },
    { surface: "portal", ...(invite.providerEmail ? {} : { providerEmail: false }) },
  );
  return {
    member: {
      userId: invited.member.userId,
      name: invited.member.name?.trim() || name,
      email,
      role: "client_user",
      canSign: true,
      signedIn: invited.member.signedIn === true,
      agentIds: [invite.agentId],
    },
    invited: true,
  };
}

/**
 * Sends items to one colleague: checked, kept with each item's progress, and emailed (after the
 * commit) from the client's lead. Sending an item again to the same or another person replaces
 * whom it waits on.
 */
export async function sendSetupItems(
  ctx: Ctx,
  reader: ClientReader,
  input: { agentId: string; body: SetupSendBody; now?: Date },
): Promise<{ setup: ClientAgentSetup; sent: SetupSendResult }> {
  const { tx, services } = ctx;
  const now = input.now ?? new Date();
  const row = await clientAgent(tx, reader, input.agentId);
  const agentName = row.serviceName ?? row.name;

  // HIPAA mode (§1.35, invariant 14): the email names the person, the client and the items.
  const [client] = await tx
    .select({ settings: tenant.settings })
    .from(tenant)
    .where(eq(tenant.id, reader.tenantId));
  const settings = (client?.settings ?? null) as Record<string, unknown> | null;
  const refusal = onboardingEmailRefusal(
    settings,
    parseCoveredProcessors(services.env.BAA_PROCESSORS),
  );
  if (refusal) throw new HttpError(409, "hipaa", refusal);
  const emails = mailerFromEnv(services.env).isConfigured;

  // The items, as the person sending reads them: each must be theirs to send.
  const { facts } = await agentSetupFacts(ctx, row, { client: true });
  const items = clientSetupItems(facts, { ...reader, now });
  const ids = [...new Set(input.body.itemIds)];
  const picked = ids.map((id) => {
    const item = items.find((i) => i.id === id);
    if (!item) throw notFound("setup item");
    if (!item.canSend) {
      throw new HttpError(422, "cannot_send", `“${item.what}” can't be sent to someone else.`);
    }
    return item;
  });

  const { member, invited } = await recipient(ctx, reader, input.body.to, {
    providerEmail: !emails,
    agentId: row.id,
  });
  if (member.userId === reader.userId) {
    throw new HttpError(422, "yourself", "Send it to someone other than yourself.");
  }
  if (!seesAgent(member, row.id)) {
    throw new HttpError(
      422,
      "cannot_see",
      `${member.name} can't see ${agentName}. Let them see it on Team first.`,
    );
  }
  if (!member.canSign) {
    throw new HttpError(
      422,
      "cannot_sign",
      `${member.name} can only read here, so they can't answer these. Let them sign on Team first.`,
    );
  }
  if (member.role !== "client_admin") {
    const admins = picked.filter((i) => i.sendTo === "admins");
    if (admins.length > 0) {
      const what = admins.map((i) => `“${i.what}”`).join(", ");
      throw new HttpError(
        422,
        "admins_only",
        `Only an admin can answer ${what}. Send ${admins.length === 1 ? "it" : "them"} to an admin, or answer ${admins.length === 1 ? "it" : "them"} yourself.`,
      );
    }
  }

  // Kept with each item's progress; an item nobody has answered yet carries the send alone.
  const send = crypto.randomUUID();
  const at = now.toISOString();
  const note = input.body.note?.trim() ? redactAnswer(input.body.note.trim()) : undefined;
  const [locked] = await tx
    .select({ stageState: agent.stageState })
    .from(agent)
    .where(and(eq(agent.id, row.id), eq(agent.tenantId, reader.tenantId)))
    .for("update");
  const state = readStageState(locked?.stageState ?? row.stageState);
  const progress: Record<string, SetupProgress> = { ...(state.setup ?? {}) };
  for (const item of picked) {
    const had = progress[item.id];
    progress[item.id] = {
      ...(had ?? { done: false, by: null, byName: null, side: null, at }),
      sent: {
        to: member.userId,
        toName: member.name.slice(0, 200),
        by: reader.userId,
        byName: reader.name?.slice(0, 200) ?? null,
        at,
        send,
        line: item.mail.slice(0, 400),
        ...(note ? { note: note.slice(0, 2000) } : {}),
      },
    };
  }
  const [updated] = await tx
    .update(agent)
    .set({ stageState: { ...state, setup: progress } as AgentStageState })
    .where(and(eq(agent.id, row.id), eq(agent.tenantId, reader.tenantId)))
    .returning();

  // The email, from the lead, after the commit.
  let emailed = false;
  if (emails) {
    const [made] = await tx
      .insert(notification)
      .values({
        tenantId: reader.tenantId,
        userId: member.userId,
        contactId: null,
        channel: "email",
        kind: "intake_reminder",
        dedupeKey: setupSendKey(row.id, send),
        link: notificationLink(originOf(services.env), mineSetupPath(row.id)),
        counts: { items: picked.length, minutes: picked.reduce((n, i) => n + i.minutes, 0) },
        status: "queued",
        createdAt: now,
      })
      .onConflictDoNothing({
        target: [notification.tenantId, notification.channel, notification.dedupeKey],
      })
      .returning({ id: notification.id });
    emailed = !!made;
    if (made) {
      ctx.afterCommit(() =>
        sendNow(
          services.db,
          notifyDepsFromEnv(services.env, services.deps.fetch?.(services.env)),
          reader.tenantId,
          new Date(),
        ),
      );
    }
  }

  const { facts: after } = await agentSetupFacts(ctx, updated ?? row, { client: true });
  const setup = buildClientSetup(
    after,
    {
      agentId: row.id,
      name: agentName,
      about: row.serviceDescription?.trim() || null,
      stage: (row.stage ?? null) as ClientAgentSetup["stage"],
      lead: await leadName(tx, reader.tenantId),
    },
    { ...reader, now },
  );
  return {
    setup,
    sent: { to: member.name, invited, emailed, count: picked.length },
  };
}

/**
 * AS7: whether the person may answer a setup item of an agent: the client admin always; a client
 * user who signs when it was sent to them. Throws 403 in the person's words otherwise.
 */
export function ensureMayAnswer(
  reader: Pick<ClientReader, "role" | "userId" | "canSign">,
  stageState: unknown,
  itemId: string,
): void {
  if (reader.role === "client_admin") return;
  const sent = readStageState(stageState).setup?.[itemId]?.sent;
  if (sent?.to === reader.userId && reader.canSign) return;
  throw new HttpError(
    403,
    "forbidden",
    "Your admin answers this one. Ask them to send it to you if it's yours.",
  );
}
