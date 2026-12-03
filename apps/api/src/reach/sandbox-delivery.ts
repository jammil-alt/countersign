// Replies to the Sandbox's redirected messages (owner, 2026-11-27): a message to a made-up person
// went to the operator's own address or number instead (`attemptFrom`, core `sandboxRedirect`),
// and the attempt keeps where (`redirectedTo`). In the Sandbox only, a reply from there counts as
// the made-up person's: an email by the reply address's tag, a text by the most recent open
// reach-out redirected to that number. A Sandbox test run with people in it (owner, 2026-11-27)
// sends to its test person the same way, so their replies are matched alike.

import type { SendDelivery } from "@countersign/connectors";
import { type ReachChannel, sandboxAddressKey, sandboxRedirect } from "@countersign/core";
import { appUser, contact, membership, reachOut, run, type Tx, tenant } from "@countersign/db";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { Attempt, ReachOutRow } from "./service";

/** Where this reach-out's latest message on `channel` went instead, if it was redirected. */
export function redirectedTo(row: Pick<ReachOutRow, "attempts">, channel: ReachChannel) {
  const sent = ((row.attempts ?? []) as unknown as Attempt[]).filter(
    (a) => a.status === "sent" && a.channel === channel,
  );
  return sent.at(-1)?.redirectedTo ?? null;
}

/** The client's settings when it is the Sandbox (read from the client's row); else null. */
export async function sandboxSettings(tx: Tx, tenantId: string): Promise<unknown | null> {
  const [t] = await tx
    .select({ settings: tenant.settings })
    .from(tenant)
    .where(eq(tenant.id, tenantId));
  const settings = t?.settings as { sandbox?: unknown } | undefined;
  return settings?.sandbox === true ? settings : null;
}

/** The address an email reply to these reach-outs may come from instead (the Sandbox only). */
export async function redirectedEmailSender(
  tx: Tx,
  tenantId: string,
  rows: readonly Pick<ReachOutRow, "attempts">[],
): Promise<string | null> {
  const to = rows.map((r) => redirectedTo(r, "email")).find((a) => a !== null);
  if (!to || !(await sandboxSettings(tx, tenantId))) return null;
  return to.toLowerCase();
}

/**
 * The Sandbox's most recent open reach-out whose message on `channel` went to `from` instead of the
 * person it was for: the Sandbox's delivery phone for a made-up person, or (owner, 2026-11-27) a
 * test run's test person; null anywhere else.
 */
// DECISION: a text from where a message was redirected answers that reach-out before any open one
// to the operator's own contact: in the Sandbox the operator is playing the person it was for.
// Only the number the message actually went to can answer it (the attempt keeps it).
export async function redirectedOpenFor(
  tx: Tx,
  tenantId: string,
  input: { from: string; channel: ReachChannel; agentId?: string },
): Promise<ReachOutRow | null> {
  const from = input.from.trim().replace(/^whatsapp:/i, "");
  const settings = await sandboxSettings(tx, tenantId);
  if (!settings || !from) return null;
  const open = await tx
    .select()
    .from(reachOut)
    .where(
      and(
        eq(reachOut.tenantId, tenantId),
        eq(reachOut.status, "open"),
        ...(input.agentId ? [eq(reachOut.agentId, input.agentId)] : []),
      ),
    )
    .orderBy(desc(reachOut.updatedAt))
    .limit(50);
  return open.find((r) => redirectedTo(r, input.channel) === from) ?? null;
}

/**
 * The test person's address, when these reach-outs are a Sandbox test run's ("Ask me") and their
 * email went to that person: a reply from there may answer though its sender isn't proven
 * (staging, 2026-11-27: the owner's own domain publishes no DMARC and no working SPF, so his
 * replies were kept as unverified and the test never went on). The reply address's tag, secret
 * and made for this reach-out, is the proof; nowhere else does an unproven reply answer.
 */
export async function testPersonReplyFrom(
  tx: Tx,
  tenantId: string,
  rows: readonly Pick<ReachOutRow, "attempts" | "runId">[],
): Promise<string | null> {
  if (!(await sandboxSettings(tx, tenantId))) return null;
  for (const row of rows) {
    if (!row.runId) continue;
    const [r] = await tx
      .select({ mode: run.mode, trigger: run.trigger })
      .from(run)
      .where(and(eq(run.id, row.runId), eq(run.tenantId, tenantId)));
    const person = (r?.trigger as { testPeople?: { email?: unknown } } | null)?.testPeople;
    const email = typeof person?.email === "string" ? person.email.toLowerCase() : null;
    if (r?.mode !== "test" || !email) continue;
    if (redirectedTo(row, "email")?.toLowerCase() === email) return email;
  }
  return null;
}

// ── The Sandbox sealed (owner, 2026-11-29) ───────────────────────────────────────────────────────

/**
 * The Sandbox's own addresses on a channel: its people's sign-in emails (its client people and
 * the operators who serve it) and, for a phone channel, the numbers on their directory entries.
 * Everyone else it reaches goes to its delivery address or number instead.
 */
export async function sandboxOwnAddresses(
  tx: Tx,
  tenantId: string,
  channel: ReachChannel,
): Promise<string[]> {
  const people = await tx
    .select({ email: appUser.email })
    .from(membership)
    .innerJoin(appUser, eq(appUser.id, membership.userId))
    .where(eq(membership.tenantId, tenantId));
  const emails = [...new Set(people.map((p) => p.email.toLowerCase()))];
  if (channel === "email") {
    // Owner, 2026-12-03: and whoever emailed the Sandbox's intake (a prospect trying it out): a
    // proven sender made a contact by the intake wrote to it first, so its answers go to them.
    const senders = await tx
      .select({ email: contact.email })
      .from(contact)
      .where(and(eq(contact.tenantId, tenantId), eq(contact.source, "email_intake")));
    return [
      ...new Set([...emails, ...senders.flatMap((c) => (c.email ? [c.email.toLowerCase()] : []))]),
    ];
  }
  if (emails.length === 0) return [];
  const entries = await tx
    .select({ phone: contact.phone, whatsapp: contact.whatsapp })
    .from(contact)
    .where(and(eq(contact.tenantId, tenantId), inArray(contact.email, emails)));
  return entries
    .map((e) => (channel === "whatsapp" ? (e.whatsapp ?? e.phone) : e.phone))
    .filter((n): n is string => typeof n === "string" && n !== "");
}

/**
 * Where a send really goes (the connectors' `deliverTo`): as addressed outside the Sandbox and to
 * its own people; to its delivery address or number for anyone else; kept (handed to no provider)
 * when none is set.
 */
export async function sandboxDeliverTo(
  tx: Tx,
  tenantId: string,
  input: { channel: ReachChannel; to: string; name: string },
): Promise<SendDelivery | null> {
  const settings = await sandboxSettings(tx, tenantId);
  if (!settings) return null;
  const own = await sandboxOwnAddresses(tx, tenantId, input.channel);
  const r = sandboxRedirect({
    sandbox: true,
    settings,
    channel: input.channel,
    address: input.to,
    name: input.name,
    own,
  });
  if (r.kind === "as_is") return null;
  if (r.kind === "redirect") {
    // Already where it would go: as addressed.
    return sandboxAddressKey(input.channel, r.to) === sandboxAddressKey(input.channel, input.to)
      ? null
      : { to: r.to };
  }
  return { keep: true };
}
