// Triggers, six kinds (ARCHITECTURE §10.1, §10.8; docs/plan.md §1.48): the events the new kinds
// start on, what each puts in `{{trigger.…}}`, their run ids, and the helpers the router, the
// inbound paths and validation share. Pure.

import { z } from "zod";
import { RUN_ID_NAMESPACE, uuidv5 } from "../ids";
import type { JsonSchema } from "../schemas/common";
import type { MessageChannel, Trigger, TriggerOn, TriggerRateLimit } from "../schemas/workflow";
import { matchesPeople, type SenderFacts } from "./people";

const Id = z.uuid();

/** What holds triggers: a workflow. */
export type TriggerHolder = { readonly triggers: readonly Trigger[] };

/** Every trigger of a workflow, each with its own id. */
export function allTriggers(workflow: TriggerHolder): Trigger[] {
  return [...workflow.triggers];
}

// ── Events ───────────────────────────────────────────────────────────────────────────────────────

export const INBOUND_MESSAGE_EVENT = "inbound.message";
export const RUN_SUCCEEDED_EVENT = "run.succeeded";
export const ACCOUNT_REQUEST_PASSED_EVENT = "account.request_passed";

/** Channels whose messages come in from outside (email to the agent's address, its numbers). */
export const INBOUND_CHANNELS = ["email", "sms", "whatsapp"] as const;
export const InboundChannel = z.enum(INBOUND_CHANNELS);
export type InboundChannel = z.infer<typeof InboundChannel>;

/**
 * `inbound.message`: something was sent to one agent from outside. Ids only: the text is a raw
 * record read with `inbound.get` (invariants 9 and 12), its attachments are documents.
 */
export const InboundMessagePayload = z.strictObject({
  agentId: Id,
  channel: InboundChannel,
  /** The sender's contact, when the platform knows (and, for email, DMARC proved) who it is. */
  contactId: Id.nullable(),
  userId: Id.nullable(),
  rawRecordId: Id,
  documents: z.array(Id).max(20),
  receivedAt: z.string(),
  /**
   * Staging, 2026-12-02: the run whose plain email this message answers (proven to be from the
   * contact it went to), so a workflow tells a reply from a new request. Absent: none.
   */
  inReplyTo: z.strictObject({ runId: Id }).nullish(),
  /**
   * Staging, 2026-12-03: the agent's email intake (open, a domain or a list) took it, in place of
   * its triggers' People filters, so the router doesn't hold it to them again. Absent: the filters.
   */
  admittedByIntake: z.boolean().optional(),
});
export type InboundMessagePayload = z.infer<typeof InboundMessagePayload>;

/** Most handoffs one chain makes (ARCHITECTURE §10.8). */
export const MAX_HANDOFF_DEPTH = 3;
/** The evaluated `handoff.output`, as JSON, at most 256 KB (docs/plan.md §1.48). */
// DECISION (AP tests, 2026-12-02): 16 KB dropped the Master item manager's 36 KB answer for 34
// lines; 256 KB holds a few hundred lines and stays well under a Workflows event's and step
// result's 1 MB. Above it, a waiting run is told so (`handoffReply`), never handed nothing.
export const HANDOFF_OUTPUT_MAX_BYTES = 256 * 1024;
export const HANDOFF_SOURCES_MAX = 100;

/** `run.succeeded`: a live run finished well, with what its workflow passes on. */
export const RunSucceededPayload = z.strictObject({
  runId: Id,
  agentId: Id,
  agentSlug: z.string().min(1),
  agentVersionId: Id,
  workflowSlug: z.string().min(1),
  /** The evaluated `handoff.output`; null without one, or when it was over 16 KB. */
  output: z.unknown(),
  /** True when the output was left out for its size. */
  outputTooLarge: z.boolean().optional(),
  sources: z.array(Id).max(HANDOFF_SOURCES_MAX),
  /** How many handoffs the next run would be from the first: the trigger's depth + 1. */
  depth: z.number().int().min(1),
});
export type RunSucceededPayload = z.infer<typeof RunSucceededPayload>;

/**
 * `account.request_passed`: Sloan passed a client's request to an agent (`account.pass_to_agent`,
 * ARCHITECTURE §9.8). The request is the asking person's message in the account thread; the user
 * comes from the thread, never from the model.
 */
export const AccountRequestPassedPayload = z.strictObject({
  agentId: Id,
  threadId: Id,
  messageId: Id,
  userId: Id,
  /**
   * §1.110: the files the person's message carries (this client's documents), so the service
   * reads them with the message (`inbound.get`'s `documents`). Older events have none.
   */
  documents: z.array(Id).max(10).default([]),
});
export type AccountRequestPassedPayload = z.infer<typeof AccountRequestPassedPayload>;

// ── What `{{trigger.…}}` reads ──────────────────────────────────────────────────────────────────

const OBJ = (properties: Record<string, JsonSchema>, required: string[]): JsonSchema => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const NULLABLE_ID: JsonSchema = { type: ["string", "null"] };
const IDS: JsonSchema = { type: "array", items: { type: "string" } };

/**
 * A message trigger's payload, the same for every channel: who sent it and where the message is.
 * Its words are never here: step 1 reads them with `inbound.get` (invariant 9).
 */
export const MESSAGE_PAYLOAD: JsonSchema = OBJ(
  {
    channel: { type: "string" },
    contactId: NULLABLE_ID,
    userId: NULLABLE_ID,
    /** Email and texts: the stored message. */
    rawRecordId: NULLABLE_ID,
    /** Commands and Sloan: the thread message. */
    threadId: NULLABLE_ID,
    messageId: NULLABLE_ID,
    documents: IDS,
    /** A reply to an agent's plain email: the run that sent it; null for a new message. */
    inReplyTo: {
      type: ["object", "null"],
      properties: { runId: { type: "string" } },
      required: ["runId"],
      additionalProperties: false,
    },
  },
  ["channel", "contactId", "userId", "rawRecordId", "threadId", "messageId", "documents"],
);

export const HANDOFF_PAYLOAD: JsonSchema = OBJ(
  {
    from: OBJ(
      {
        agentId: { type: "string" },
        agentSlug: { type: "string" },
        workflowSlug: { type: "string" },
        runId: { type: "string" },
      },
      ["agentId", "agentSlug", "workflowSlug", "runId"],
    ),
    output: {},
    sources: IDS,
    depth: { type: "integer" },
    // Hand off (2026-11-11): a hand-off step's run starts at `at` with `input` as that step's input.
    at: { type: "string" },
    input: {},
  },
  ["from", "output", "sources", "depth"],
);

/** A message trigger's run payload. */
export interface MessageRunPayload {
  channel: MessageChannel;
  contactId: string | null;
  userId: string | null;
  rawRecordId: string | null;
  threadId: string | null;
  messageId: string | null;
  documents: string[];
  /** A reply to an agent's plain email: the run that sent it; null for a new message. */
  inReplyTo: { runId: string } | null;
  /** The agent's email intake took it, in place of the People filters. */
  admittedByIntake?: boolean;
}

/** A handoff trigger's run payload. */
export interface HandoffRunPayload {
  from: {
    agentId: string;
    agentSlug: string;
    workflowSlug: string;
    runId: string;
    /**
     * Ways in, ways out (2026-11-23): a hand-off to the agent's own workflow names the workflow
     * it came from, as the run's page says it ("Handed off from Scan bills"). Absent otherwise.
     */
    workflowName?: string;
  };
  output: unknown;
  sources: string[];
  depth: number;
  // Hand off (owner, 2026-11-11): a run a hand-off step started (`handoffRunRequest`).
  /** The top-level step the run starts at; the steps before it are skipped. */
  at?: string;
  /** That step's input, as the hand-off step mapped it. */
  input?: unknown;
}

// ── Run ids ──────────────────────────────────────────────────────────────────────────────────────

/** Hand off (2026-11-11): the run a hand-off step starts; asking twice derives the same run. */
export async function handoffRunId(input: { fromRunId: string; nodeId: string }): Promise<string> {
  return uuidv5(`handoff:${input.fromRunId}:${input.nodeId}`, RUN_ID_NAMESPACE);
}

/**
 * Hand off and wait (2026-12-01): the event a waiting hand-off step's run waits on, sent to it
 * when the run it started (`runId`) ends.
 */
export function handoffReplyEventType(runId: string): string {
  return `handoffreply-${runId.replace(/-/g, "")}`;
}

/** A webhook trigger's run with a `dedupeKey`: the same key twice derives the same run. */
export async function webhookRunId(input: {
  agentId: string;
  workflowSlug: string;
  key: string;
}): Promise<string> {
  return uuidv5(`webhook:${input.agentId}:${input.workflowSlug}:${input.key}`, RUN_ID_NAMESPACE);
}

/** A rate limit's window in seconds. */
export function rateWindowSeconds(limit: TriggerRateLimit): number {
  return limit.per === "minute" ? 60 : limit.per === "hour" ? 3600 : 86_400;
}

// ── Message triggers: who may start them ────────────────────────────────────────────────────────

export interface AcceptingTrigger {
  workflowSlug: string;
  triggerId: string;
  on: Extract<TriggerOn, { type: "message" }>;
}

// Wave 3b: a bundle whose workflows may be v4 processes (`AgentBundle`) reads the same way.
interface BundleLike {
  workflows: readonly {
    slug: string;
    enabled: boolean;
    workflow: TriggerHolder;
  }[];
}

/** The enabled message triggers of a bundle that listen on `channel`. */
export function messageTriggersOn(bundle: BundleLike, channel: MessageChannel): AcceptingTrigger[] {
  const out: AcceptingTrigger[] = [];
  for (const wf of bundle.workflows) {
    if (!wf.enabled) continue;
    for (const t of allTriggers(wf.workflow)) {
      if (t.on.type === "message" && t.on.channels.includes(channel)) {
        out.push({ workflowSlug: wf.slug, triggerId: t.id, on: t.on });
      }
    }
  }
  return out;
}

/** The message triggers on `channel` whose People filter takes this sender. */
export function acceptingTriggers(
  bundle: BundleLike,
  channel: MessageChannel,
  sender: SenderFacts,
): AcceptingTrigger[] {
  return messageTriggersOn(bundle, channel).filter((t) => matchesPeople(t.on.from, sender));
}

/** The document events an agent can be handed files on (§1.110). */
export const DOCUMENT_HANDOVER_EVENTS = ["document.received", "document.extracted"] as const;
export type DocumentHandoverEvent = (typeof DOCUMENT_HANDOVER_EVENTS)[number];

/**
 * §1.110: the document events this agent starts on (an enabled event trigger), so files Sloan
 * passes can be handed to it as if they had just arrived: `document.received` as they are, or
 * `document.extracted` once read. Empty when it doesn't work on documents.
 */
export function documentEventsOf(bundle: BundleLike): DocumentHandoverEvent[] {
  const out = new Set<DocumentHandoverEvent>();
  for (const wf of bundle.workflows) {
    if (!wf.enabled) continue;
    for (const t of allTriggers(wf.workflow)) {
      if (t.on.type !== "event") continue;
      const e = t.on.event;
      if ((DOCUMENT_HANDOVER_EVENTS as readonly string[]).includes(e)) {
        out.add(e as DocumentHandoverEvent);
      }
    }
  }
  return [...out];
}

/**
 * §1.110: an event addressed to one agent (`payload.forAgentId`) starts only that agent: a file
 * Sloan handed to it, read for it.
 */
export function addressedTo(payload: unknown): string | null {
  const v = (payload as { forAgentId?: unknown } | null)?.forAgentId;
  return typeof v === "string" ? v : null;
}

/** Whether Sloan may pass requests to this agent (a message trigger with channel `sloan`). */
export function acceptsSloan(bundle: BundleLike): boolean {
  return messageTriggersOn(bundle, "sloan").length > 0;
}

/**
 * The event `account.pass_to_agent` emits (W2-D, Sloan): pass it to the runtime's `emit` in the
 * tool's transaction. The router then starts the agent's message triggers on channel `sloan`
 * whose People filter takes the asking user; check `acceptsSloan` first to answer "can't" plainly.
 */
export function passToAgentEvent(input: z.input<typeof AccountRequestPassedPayload>): {
  type: typeof ACCOUNT_REQUEST_PASSED_EVENT;
  subjectType: "thread";
  subjectId: string;
  payload: AccountRequestPassedPayload;
} {
  const payload = AccountRequestPassedPayload.parse(input);
  return {
    type: ACCOUNT_REQUEST_PASSED_EVENT,
    subjectType: "thread",
    subjectId: payload.threadId,
    payload,
  };
}
