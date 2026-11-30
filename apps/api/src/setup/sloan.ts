// Sloan on each setup item (docs/agent-setup-plan.md §6, AS6), over the client's own list: what
// Sloan reads about an item (the list `clientAgentSetup` gives the person asking, the seat's use
// in the agent's SOP as the portal's SOP tab shows it to them, and the client's people), the
// buttons on its answers checked and read against that list, and the item's own routes recording
// an answer chosen from one of them ("chosen in a chat with Sloan", on the agent's stage state).
// Everything runs in the caller's client-scoped transaction (invariant 1) and returns the
// portal's shapes only (invariant 11): never a bundle, instructions, prompts, models or cost.

import {
  isPlainObject,
  SetupAbout,
  type SetupChoiceMark,
  type SetupFromSloan,
  SetupOffer,
  type SetupOfferView,
  type SetupPeople,
  type SloanSetupItem,
  setupChoiceMarks,
  setupOfferChoices,
  setupOfferView,
  sloanSetupItem,
  withSetupChoice,
} from "@countersign/core";
import { type AgentStageState, agent, message, type Tx } from "@countersign/db";
import { and, eq } from "drizzle-orm";
import { type HandlerCtx, HttpError, notFound } from "../http";
import type { Platform } from "../platform";
import { readSop } from "../routes/sop";
import { listedVersion } from "./agent-list";
import { type ClientReader, clientAgentSetup } from "./client-list";
import { contactsOf, membersOf } from "./people-chapter";

type Ctx = Pick<HandlerCtx<never>, "tx" | "services">;
type AgentRow = typeof agent.$inferSelect;

/** The client's team and directory, as a seat or "who sends it work" picks them. */
export async function setupPeople(tx: Tx, tenantId: string, userId: string): Promise<SetupPeople> {
  const [members, contacts] = await Promise.all([
    membersOf(tx, tenantId, userId),
    contactsOf(tx, tenantId),
  ]);
  return {
    team: members.map((m) => ({
      id: m.userId,
      name: m.name?.trim() || m.email,
      admin: m.role === "client_admin",
      canSign: m.canSign,
    })),
    directory: contacts.map((c) => ({ id: c.id, name: c.name })),
  };
}

/** What a seat does where a step names it, from where in the step it is named. */
function seatDoes(path: readonly string[]): string {
  if (path.some((k) => k === "approval" || k === "approvers")) return "approves";
  if (path.some((k) => /told|notify|cc/i.test(k))) return "is told";
  if (path.some((k) => k === "who" || k === "doneBy" || k === "person")) return "does it";
  return "takes part";
}

/** The steps (by id) that name `seat:<role>`, and what the seat does in each. */
function seatSteps(
  node: unknown,
  ref: string,
  steps: ReadonlySet<string>,
  out: Map<string, Set<string>>,
  step: string | null = null,
  path: string[] = [],
): void {
  if (typeof node === "string") {
    if (node === ref && step) {
      const set = out.get(step) ?? new Set<string>();
      set.add(seatDoes(path));
      out.set(step, set);
    }
    return;
  }
  if (Array.isArray(node)) {
    for (const v of node) seatSteps(v, ref, steps, out, step, path);
    return;
  }
  if (!isPlainObject(node)) return;
  const here = typeof node.id === "string" && steps.has(node.id) ? node.id : step;
  for (const [k, v] of Object.entries(node)) seatSteps(v, ref, steps, out, here, [...path, k]);
}

/**
 * A seat's use in the agent's SOP: each step that names it, by the step's name and number as the
 * SOP tab shows them to the person asking, and what the seat does there.
 */
// DECISION: the steps are found where the version names the seat (`seat:<role>`), since the
// SOP's own table lists only the people already in a seat; what Sloan reads is the SOP's step
// names and numbers and a verb, never the step's settings.
async function seatUse(
  tx: Tx,
  platform: Platform,
  row: AgentRow,
  reader: ClientReader,
  role: string,
): Promise<SloanSetupItem["seat"]> {
  // An SOP that can't be made yet (no version) gives the seat no steps; Sloan still has the
  // item's own words.
  const sop = await readSop(tx, platform, row, {
    userId: reader.userId || null,
    admin: reader.role === "client_admin",
  }).catch(() => null);
  const version = await listedVersion(tx, row);
  if (!sop || !version) return { purpose: null, steps: [] };
  const lines = new Map(
    sop.procedure.flatMap((l) =>
      l.line === "step" && typeof l.id === "string" ? [[l.id, l] as const] : [],
    ),
  );
  const found = new Map<string, Set<string>>();
  const bundle = version.bundle as { workflows?: { workflow?: { steps?: unknown } }[] };
  for (const w of bundle.workflows ?? []) {
    seatSteps(w.workflow?.steps, `seat:${role}`, new Set(lines.keys()), found);
  }
  const steps = [...found].flatMap(([id, does]) => {
    const l = lines.get(id);
    if (!l) return [];
    return [...does].map((d) => ({
      step: `${l.name} (step ${l.number})`,
      does: d,
      note: null,
    }));
  });
  return { purpose: sop.purpose || null, steps };
}

async function agentRow(tx: Tx, tenantId: string, agentId: string): Promise<AgentRow> {
  const [row] = await tx
    .select()
    .from(agent)
    .where(and(eq(agent.id, agentId), eq(agent.tenantId, tenantId), eq(agent.kind, "client")));
  if (!row || row.testCopy) throw notFound("agent");
  return row;
}

/** Sloan's read of one item for the person asking. */
export async function sloanSetupView(
  ctx: Ctx,
  reader: ClientReader,
  about: SetupAbout,
): Promise<SloanSetupItem> {
  const setup = await clientAgentSetup(ctx, reader, about.agentId);
  const people = await setupPeople(ctx.tx, reader.tenantId, reader.userId);
  const item = setup.items.find((i) => i.id === about.itemId);
  if (!item) throw notFound("setup item");
  const seat =
    item.answer.kind === "seat"
      ? await seatUse(
          ctx.tx,
          ctx.services.platform,
          await agentRow(ctx.tx, reader.tenantId, about.agentId),
          reader,
          item.answer.role,
        )
      : null;
  const view = sloanSetupItem(setup, about.itemId, people, seat);
  if (!view) throw notFound("setup item");
  return view;
}

/** The buttons Sloan would offer, checked for the person asking: the ones kept, and why not. */
export async function checkSetupOffer(
  ctx: Ctx,
  reader: ClientReader,
  offer: SetupOffer,
): Promise<{ options: SetupOffer["options"]; problems: string[] }> {
  const setup = await clientAgentSetup(ctx, reader, offer.agentId);
  const item = setup.items.find((i) => i.id === offer.itemId);
  if (!item) throw notFound("setup item");
  if (item.state.is === "done" || item.state.is === "not_needed") {
    return { options: [], problems: [`"${item.what}" is done already`] };
  }
  if (!item.canAnswer) {
    return {
      options: [],
      problems: [
        item.adminOnly
          ? "only the client admin's click counts on this item"
          : "this person can't answer this item",
      ],
    };
  }
  const people = await setupPeople(ctx.tx, reader.tenantId, reader.userId);
  const options: SetupOffer["options"] = [];
  const problems: string[] = [];
  for (const o of offer.options) {
    const one = setupOfferChoices({ options: [o] }, item, people);
    if (one.choices.length > 0) options.push(o);
    problems.push(...one.problems);
  }
  return { options, problems };
}

export interface MessageSetup {
  offers: Map<string, SetupOfferView>;
  about: Map<string, { agentId: string; itemId: string; agent: string; item: string }>;
}

/**
 * The buttons on Sloan's answers and what the person's messages are about, read for the person
 * reading against their list now. An agent they can't see (or gone) gives neither.
 */
export async function messageSetup(
  ctx: Ctx,
  reader: ClientReader,
  rows: readonly { id: string; senderType: string; body: unknown }[],
): Promise<MessageSetup> {
  const out: MessageSetup = { offers: new Map(), about: new Map() };
  const offers = new Map<string, SetupOffer>();
  const abouts = new Map<string, SetupAbout>();
  for (const r of rows) {
    if (!isPlainObject(r.body)) continue;
    if (r.senderType === "agent" && r.body.offer) {
      const o = SetupOffer.safeParse(r.body.offer);
      if (o.success) offers.set(r.id, o.data);
    } else if (r.senderType === "user" && r.body.about) {
      const a = SetupAbout.safeParse(r.body.about);
      if (a.success) abouts.set(r.id, a.data);
    }
  }
  if (offers.size === 0 && abouts.size === 0) return out;
  const setups = new Map<string, Awaited<ReturnType<typeof clientAgentSetup>> | null>();
  const setupOf = async (agentId: string) => {
    if (!setups.has(agentId)) {
      setups.set(
        agentId,
        await clientAgentSetup(ctx, reader, agentId).catch((e) => {
          if (e instanceof HttpError && e.status === 404) return null;
          throw e;
        }),
      );
    }
    return setups.get(agentId) ?? null;
  };
  const people = offers.size > 0 ? await setupPeople(ctx.tx, reader.tenantId, reader.userId) : null;
  for (const [id, offer] of offers) {
    const setup = await setupOf(offer.agentId);
    const view = setup && people ? setupOfferView(offer, setup, people) : null;
    if (view) out.offers.set(id, view);
  }
  for (const [id, a] of abouts) {
    const setup = await setupOf(a.agentId);
    const item = setup?.items.find((i) => i.id === a.itemId);
    if (setup && item) {
      out.about.set(id, {
        agentId: a.agentId,
        itemId: a.itemId,
        agent: setup.name,
        item: item.what,
      });
    }
  }
  return out;
}

/** Whether `agentId` is a client agent of this client the person sees (for "about"). */
export async function checkAbout(
  tx: Tx,
  reader: Pick<ClientReader, "tenantId" | "sees">,
  about: SetupAbout,
): Promise<void> {
  if (reader.sees && !reader.sees.includes(about.agentId)) throw notFound("agent");
  await agentRow(tx, reader.tenantId, about.agentId);
}

/**
 * After an item's own route answered it: recorded as chosen in a chat with Sloan when the click
 * came from a button on Sloan's answer for this item, else any earlier mark for it is cleared.
 * `agentIds`: the agents the answer reached (a seat or the account check reaches every agent
 * that has it); the mark goes on the one the chat was about.
 */
export async function noteSetupChoice(
  tx: Tx,
  input: {
    tenantId: string;
    itemId: string;
    agentIds: readonly string[] | "all";
    fromSloan: SetupFromSloan | undefined;
    who: { userId: string; name: string | null };
    now?: Date;
  },
): Promise<void> {
  const { tenantId, itemId, fromSloan } = input;
  let mark: SetupChoiceMark | null = null;
  if (fromSloan) {
    if (fromSloan.itemId !== itemId) {
      throw new HttpError(422, "not_this_item", "That choice is for another item.");
    }
    // The button was on Sloan's answer in this client, for this agent and item.
    const [m] = await tx
      .select({ body: message.body, senderType: message.senderType })
      .from(message)
      .where(and(eq(message.id, fromSloan.messageId), eq(message.tenantId, tenantId)));
    const offer =
      m?.senderType === "agent" && isPlainObject(m.body)
        ? SetupOffer.safeParse(m.body.offer)
        : null;
    if (
      !offer?.success ||
      offer.data.agentId !== fromSloan.agentId ||
      offer.data.itemId !== fromSloan.itemId
    ) {
      throw new HttpError(422, "not_from_sloan", "That choice isn't on one of Sloan's answers.");
    }
    if (input.agentIds !== "all" && !input.agentIds.includes(fromSloan.agentId)) {
      throw new HttpError(422, "not_this_item", "That choice is for another agent.");
    }
    mark = {
      how: "sloan",
      by: input.who.userId,
      byName: input.who.name,
      at: (input.now ?? new Date()).toISOString(),
      messageId: fromSloan.messageId,
    };
  }
  const rows = await tx
    .select({ id: agent.id, stageState: agent.stageState })
    .from(agent)
    .where(
      input.agentIds === "all" || input.agentIds.length !== 1
        ? and(eq(agent.tenantId, tenantId), eq(agent.kind, "client"))
        : and(
            eq(agent.tenantId, tenantId),
            eq(agent.kind, "client"),
            eq(agent.id, input.agentIds[0] as string),
          ),
    );
  for (const r of rows) {
    if (input.agentIds !== "all" && !input.agentIds.includes(r.id)) continue;
    const had = itemId in setupChoiceMarks(r.stageState);
    const next = mark && r.id === fromSloan?.agentId ? mark : null;
    if (!next && !had) continue;
    const state = withSetupChoice((r.stageState ?? {}) as Record<string, unknown>, itemId, next);
    await tx
      .update(agent)
      .set({ stageState: state as AgentStageState })
      .where(and(eq(agent.id, r.id), eq(agent.tenantId, tenantId)));
  }
  if (mark && fromSloan && !rows.some((r) => r.id === fromSloan.agentId)) throw notFound("agent");
}
