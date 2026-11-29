// v0.25 (ARCHITECTURE §10.26, "Where the conversation happens"): one conversation per run for the
// area owner's questions. Each question keeps its own inbox item and resolution (the run waits on
// each one), and the items of one run read as one thread: the owner's questions and the answers,
// the lookups it made before asking, the changes it proposed with what came of them, and a step's
// own question for help. This file says which items belong to it, what each line holds and how
// the lines are put in order; the words are i18n/owner-thread.ts. Only platform facts go in a line:
// never the owner's note, a prompt, a model, a cost or a tool's input (invariant 11).

import { z } from "zod";
import { isPlainObject } from "../json";
import { OWNER_CALL_STATUSES, type OwnerCallStatus } from "./call";

/** The owner's question's item: kind `approval`, this subject (packages/agents' log writes it). */
export const OWNER_ASK_SUBJECT = "oversight_ask";

/** Where an owner's question keeps the lookups it made first (its payload). */
export const OWNER_LOOKUPS_KEY = "ownerLookups";

/** The most lookups one question keeps (a review makes at most 5, `OWNER_LOOKUPS_MAX`). */
export const OWNER_LOOKUPS_KEPT_MAX = 10;

/** A lookup as kept on the question's item: which read it was and how many records it found. */
export const OwnerLookupRecord = z.object({
  tool: z.string().min(1).max(200),
  /** Records it found, when its result was a list; null otherwise or when it failed. */
  count: z.number().int().min(0).nullable(),
});
export type OwnerLookupRecord = z.infer<typeof OwnerLookupRecord>;

/** The lookups kept on an item's payload, the well-formed ones only. */
export function readOwnerLookups(payload: unknown): OwnerLookupRecord[] {
  if (!isPlainObject(payload)) return [];
  const raw = payload[OWNER_LOOKUPS_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((r) => {
    const parsed = OwnerLookupRecord.safeParse(r);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * How many records a read's result holds: the result itself when it is a list, else its one list
 * field (`{ accounts: [...] }`); null when neither.
 */
export function lookupCount(output: unknown): number | null {
  if (Array.isArray(output)) return output.length;
  if (!isPlainObject(output)) return null;
  const lists = Object.values(output).filter(Array.isArray);
  return lists.length === 1 ? (lists[0] as unknown[]).length : null;
}

// ── Which items are part of a run's conversation ─────────────────────────────────────────────────

/**
 * - `owner_ask`: the owner's question (`ask`).
 * - `owner_change`: one of the agent's writes the owner proposed (`change`): an external action
 *   whose step is `${nodeId}:owner:${seq}:change` (the executor's `ownerChange`).
 * - `step_ask`: a step's own question for help (`needsHelp`), asked once the owner passed it on.
 * - `owner_call`: another of the client's processes the owner started (`call`, build stage 4). It
 *   is no inbox item: the call's own step run (`${nodeId}:owner:${seq}:call`) is its line, shown
 *   in the conversation of the run's items, never an item of it.
 */
export const OWNER_THREAD_PARTS = ["owner_ask", "owner_change", "step_ask", "owner_call"] as const;
export type OwnerThreadPart = (typeof OWNER_THREAD_PARTS)[number];

// The old form (`:owner:<seq>`, before 2026-11-28's rename) is read too.
const OWNER_CHANGE_STEP = /:owner:\d+(:change)?$/;

export function isOwnerChangeStep(stepId: unknown): boolean {
  return typeof stepId === "string" && OWNER_CHANGE_STEP.test(stepId);
}

/** The part an inbox item plays in its run's conversation, or null when it plays none. */
// DECISION: read from what each item already holds (its subject, its step's durable name), so no
// item needs a new column and items made before this read the same way.
export function ownerThreadPart(item: {
  kind: string;
  subjectType: string | null;
  runId: string | null;
  payload: unknown;
}): OwnerThreadPart | null {
  if (item.runId === null) return null;
  if (item.subjectType === OWNER_ASK_SUBJECT) return "owner_ask";
  const p = isPlainObject(item.payload) ? item.payload : {};
  if (item.kind === "external_action" && isOwnerChangeStep(p.stepId)) return "owner_change";
  // A test run's change is approved for the test and never written (apps/api's test approval).
  if (item.kind === "approval" && p.notWritten === true && isOwnerChangeStep(p.nodeId)) {
    return "owner_change";
  }
  // A step's question for help: its node is `${name}:help` and it says what the step tried.
  if (
    item.kind === "request" &&
    typeof p.nodeId === "string" &&
    p.nodeId.endsWith(":help") &&
    Array.isArray(p.tried)
  ) {
    return "step_ask";
  }
  return null;
}

/**
 * The owner's question, as a surface sees it (the portal sends no subject): an approval naming
 * its review (`oversight`) with a question. Answered in words, so the owner reads the answer.
 */
// DECISION: an owner's question takes an answer in words on every surface (a box, Send and
// Decline), as a person step's question does: the loop reviews again with what the person said
// (§10.26), where a bare yes said nothing it could use. A no is the step's `onReject`, as before.
export function isOwnerQuestion(item: { kind: string; payload: unknown }): boolean {
  const p = isPlainObject(item.payload) ? item.payload : {};
  return item.kind === "approval" && isPlainObject(p.oversight) && typeof p.question === "string";
}

// ── Lines ───────────────────────────────────────────────────────────────────────────────────────

/** What came of a change the owner proposed. */
/** `approved`: signed and not made yet (inside the undo window, or a test run's, never made). */
export const OWNER_CHANGE_STATUSES = [
  "waiting",
  "approved",
  "made",
  "declined",
  "not_made",
] as const;
export type OwnerChangeStatus = (typeof OWNER_CHANGE_STATUSES)[number];

const At = z.string();

export const OwnerThreadLine = z.discriminatedUnion("kind", [
  /** The owner read the client's records before it asked: "Pia looked up your accounts: 3". */
  z.object({
    kind: z.literal("looked_up"),
    at: At,
    itemId: z.string(),
    /** The record type in the connector's own words ("Accounts"), when the read declares one. */
    entity: z.string().nullable(),
    /** The tool it read from ("QuickBooks Online"), when it is a connection's. */
    source: z.string().nullable(),
    count: z.number().int().min(0).nullable(),
  }),
  /** A question: the owner's, or a step's own (`from: "step"`, with the step's label). */
  z.object({
    kind: z.literal("asked"),
    at: At,
    itemId: z.string(),
    from: z.enum(["owner", "step"]),
    question: z.string(),
    step: z.string().nullable(),
  }),
  /** A person's answer, or a yes or no to a question that took no words. */
  z.object({
    kind: z.literal("answered"),
    at: At,
    itemId: z.string(),
    approved: z.boolean(),
    answer: z.string().nullable(),
    /** Who answered, as the surface may name them; null when it names nobody (we stepped in). */
    by: z.string().nullable(),
  }),
  /** Nobody answered in time. */
  z.object({ kind: z.literal("unanswered"), at: At, itemId: z.string() }),
  /** A change the owner proposed and what came of it, as its approval card names it. */
  z.object({
    kind: z.literal("change"),
    at: At,
    itemId: z.string(),
    what: z.string(),
    status: z.enum(OWNER_CHANGE_STATUSES),
    by: z.string().nullable(),
  }),
  /**
   * Build stage 4: a process the owner started and what came of it: "Pia started Create an
   * account on Ledger: done". `itemId` is the call's step run, never an inbox item.
   */
  z.object({
    kind: z.literal("called"),
    at: At,
    itemId: z.string(),
    /** The process ("Create an account") and its agent as the client knows it ("Ledger"). */
    process: z.string(),
    agent: z.string(),
    status: z.enum([...OWNER_CALL_STATUSES, "waiting"]),
  }),
]);
export type OwnerThreadLine = z.infer<typeof OwnerThreadLine>;

/**
 * A run's conversation as one item shows it: whose it is, the item it went on to last, and every
 * line the viewer may read, oldest first.
 */
export const OwnerThread = z
  .object({
    runId: z.string(),
    /** The area owner's name ("Pia"); null when the run had none (the words then say "we"). */
    owner: z.string().nullable(),
    /** The newest item of the conversation the viewer may read: where it goes on. */
    latestItemId: z.string(),
    /** Its items the viewer may read, oldest first. */
    itemIds: z.array(z.string()),
    lines: z.array(OwnerThreadLine),
  })
  .meta({ id: "OwnerThread" });
export type OwnerThread = z.infer<typeof OwnerThread>;

/** One item of the conversation, as the API read it, with what the API resolved for it. */
export interface OwnerThreadItem {
  id: string;
  part: OwnerThreadPart;
  status: "open" | "resolved" | "expired";
  /** The item's title: a step's question for help is its title. */
  title: string;
  createdAt: Date | string;
  resolvedAt: Date | string | null;
  resolution: unknown;
  payload: unknown;
  /** Who resolved it, as the surface names them (null: nobody, or nobody it may name). */
  resolvedByName: string | null;
  /** `owner_ask`: its lookups in words (the API reads each tool's record type and connector). */
  lookups?: { entity: string | null; source: string | null; count: number | null }[];
  /** `owner_change`: the change as its card names it, and what came of it. */
  change?: { what: string; status: OwnerChangeStatus };
  /** `owner_call`: the process it started, by its names, and how that run stands. */
  call?: { process: string; agent: string; status: OwnerCallStatus | "waiting" };
}

const iso = (d: Date | string) => (typeof d === "string" ? d : d.toISOString());

/** The words a person gave in a resolution (`{answer}`, a quick answer's value, a form's fields). */
export function resolutionWords(resolution: unknown): string | null {
  if (!isPlainObject(resolution)) return null;
  const a = resolution.answer;
  if (typeof a === "string") return a.trim() || null;
  if (isPlainObject(a)) {
    // A help answer's box and the button pressed (`{ answer, choice }`); a form's fields.
    const text = [a.answer, a.text, a.note].find(
      (v): v is string => typeof v === "string" && v.trim() !== "",
    );
    if (text) return text.trim();
    const values = Object.values(a).filter(
      (v): v is string => typeof v === "string" && v.trim() !== "",
    );
    return values.length > 0 ? values.join(", ") : null;
  }
  return null;
}

function approvedOf(resolution: unknown): boolean {
  return isPlainObject(resolution) && resolution.approved === true;
}

function text(payload: unknown, key: string): string | null {
  if (!isPlainObject(payload)) return null;
  const v = payload[key];
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/**
 * The conversation's lines, oldest first: for each item in the order it came, the lookups it made
 * first, its question (or change), then its answer. The executor waits on each item before the
 * next is made, so the items' order is the conversation's.
 */
export function ownerThreadLines(items: readonly OwnerThreadItem[]): OwnerThreadLine[] {
  const ordered = [...items].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const lines: OwnerThreadLine[] = [];
  for (const item of ordered) {
    const at = iso(item.createdAt);
    const doneAt = iso(item.resolvedAt ?? item.createdAt);
    if (item.part === "owner_call") {
      lines.push({
        kind: "called",
        at,
        itemId: item.id,
        process: item.call?.process ?? item.title,
        agent: item.call?.agent ?? "",
        status: item.call?.status ?? "waiting",
      });
      continue;
    }
    if (item.part === "owner_change") {
      lines.push({
        kind: "change",
        at,
        itemId: item.id,
        what: item.change?.what ?? "",
        status: item.change?.status ?? (item.status === "open" ? "waiting" : "not_made"),
        by: item.resolvedByName,
      });
      continue;
    }
    for (const l of item.lookups ?? []) {
      lines.push({ kind: "looked_up", at, itemId: item.id, ...l });
    }
    lines.push({
      kind: "asked",
      at,
      itemId: item.id,
      from: item.part === "step_ask" ? "step" : "owner",
      // The owner's question is `payload.question`; a step's is the item's own title.
      question: text(item.payload, "question") ?? item.title,
      step: text(item.payload, "step"),
    });
    if (item.status === "resolved") {
      lines.push({
        kind: "answered",
        at: doneAt,
        itemId: item.id,
        approved: approvedOf(item.resolution),
        answer: resolutionWords(item.resolution),
        by: item.resolvedByName,
      });
    } else if (item.status === "expired") {
      lines.push({ kind: "unanswered", at: doneAt, itemId: item.id });
    }
  }
  return lines;
}

/**
 * What came before an item in its conversation: every line before its own question (or change),
 * the lookups it made first included. The item's own question is its card's body.
 */
export function ownerThreadHistory(thread: OwnerThread, itemId: string): OwnerThreadLine[] {
  const own = thread.lines.findIndex(
    (l) => l.itemId === itemId && (l.kind === "asked" || l.kind === "change"),
  );
  return own < 0 ? [] : thread.lines.slice(0, own);
}

/**
 * A key for each line, for a list on screen: its item, its kind and, for the lookups one item
 * made, which of them it is.
 */
export function ownerThreadLineKeys(lines: readonly OwnerThreadLine[]): string[] {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const base = `${l.itemId}:${l.kind}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `${base}:${n}`;
  });
}

/**
 * Whether an item continues a conversation the person already had a part in: something before it
 * that was asked of a person (a question, or a change to approve).
 */
export function isFollowUp(thread: OwnerThread, itemId: string): boolean {
  return ownerThreadHistory(thread, itemId).some((l) => l.kind === "asked" || l.kind === "change");
}
