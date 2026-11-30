import { z } from "zod";
import { isUuid } from "../ids";
import { SetupAbout, SetupOfferView } from "../setup/sloan";
import {
  MessageAudience,
  MessageKind,
  MessageSender,
  THREAD_SOURCES_MAX,
  THREAD_TEXT_MAX,
  ThreadKind,
} from "../threads/schemas";
// P-7
import { OpsTranslationView, TranslationView } from "../translate/settings";
import { defineRoute } from "./contract";

// Threads, the lead and `/commands` (ARCHITECTURE §11.2, §14; docs/plan.md §1.38). The portal reads
// and posts in its client's lead thread, its agent threads ("Message Pia") and its account threads
// (a Sloan conversation each); the back office reads every thread of the clients it serves and
// posts as itself, to the client or as an operator-only note. A message starting with `/<word>`
// is a command; the message trigger (W2-E) starts runs from `thread.message_posted`.

const Id = z.string().refine((v) => isUuid(v), "not an id");
const IdParams = z.object({ id: Id });
const OPS = ["operator"] as const;
const CLIENT = ["client_admin", "client_user"] as const;
const Named = z.object({ id: z.string(), name: z.string() });

/** At most this many files on one message (docs/plan.md §1.110). */
export const MESSAGE_DOCUMENTS_MAX = 5;

/**
 * A person's message: text, the record ids it rests on, and the files it carries (§1.110: this
 * client's documents, uploaded first; each checked to be this client's). A file goes with the
 * message wherever it goes: Sloan passing it to a service passes its documents too.
 */
export const ThreadPost = z.strictObject({
  text: z.string().trim().min(1).max(THREAD_TEXT_MAX),
  sources: z.array(Id).max(THREAD_SOURCES_MAX).default([]),
  documents: z.array(Id).max(MESSAGE_DOCUMENTS_MAX).default([]),
});

/**
 * AS6 (docs/agent-setup-plan.md §6): a client person's message may say what it is about, one item
 * of an agent's setup list ("Ask Sloan" on the item), so Sloan reads that item.
 */
export const PortalThreadPost = ThreadPost.extend({ about: SetupAbout.optional() });

/** A file on a message, as the conversation shows it. */
export const MessageDocument = z.object({
  id: z.string(),
  name: z.string(),
  contentType: z.string(),
});
export type MessageDocument = z.infer<typeof MessageDocument>;

/** An operator chooses who reads it: the client, or operators only (a note). */
export const OpsThreadPost = ThreadPost.extend({
  audience: MessageAudience,
  // P-7: also store the message in the client's working language, for the client (§1.69).
  translate: z.boolean().optional(),
});

/** Older pages: messages before an instant, newest page first in time order. */
const MessagesQuery = z.object({
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

/** The lead as the portal sees them: the one operator person a client sees named (§4). */
export const PortalLead = z.object({ name: z.string() });
export type PortalLead = z.infer<typeof PortalLead>;

export const OpsLead = z.object({
  userId: z.string(),
  name: z.string().nullable(),
  email: z.string(),
});
export type OpsLead = z.infer<typeof OpsLead>;

/** A thread as the client sees it: what it is about and what is unread, nothing internal. */
export const PortalThread = z.object({
  id: z.string(),
  subject: ThreadKind,
  /** The agent's service, for an agent thread. */
  service: Named.nullable(),
  /** Who started an account thread (a Sloan conversation). */
  startedBy: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
  /**
   * v0.19 (§10.15 "Talking to an owner"): the area owner this conversation is with; absent or
   * null: with Sloan. `role` is in the client's language ("purchasing agent").
   */
  owner: z
    .object({ id: z.string(), name: z.string(), area: z.string(), role: z.string() })
    .nullable()
    .optional(),
  lastMessageAt: z.string().nullable(),
  unread: z.number().int().nonnegative(),
  createdAt: z.string(),
});
export type PortalThread = z.infer<typeof PortalThread>;

export const PortalMessageSender = z.object({
  type: MessageSender,
  /** A client member's name, the lead's, an agent's service name; null for Mezonas and the system. */
  name: z.string().nullable(),
  /** v0.19: an agent's role, so the client knows who answered ("purchasing agent"). */
  role: z.string().nullable().optional(),
  /** The signed-in person wrote it. */
  you: z.boolean(),
  /** The client's lead wrote it. */
  lead: z.boolean(),
});

export const PortalMessage = z.object({
  id: z.string(),
  kind: MessageKind,
  sender: PortalMessageSender,
  text: z.string(),
  /** The command's name for a `/command` message. */
  command: z.string().nullable(),
  sources: z.array(z.string()),
  /** §1.110: the files it carries. */
  documents: z.array(MessageDocument).default([]),
  createdAt: z.string(),
  // P-7: the message in the reader's working language, beside the original (docs/plan.md §1.69).
  translation: TranslationView.optional(),
  /**
   * AS6: the answers Sloan offered as buttons on one setup item, read against the reader's list
   * now (what each says and sends is the platform's, never the model's words).
   */
  offer: SetupOfferView.nullable().optional(),
  /** AS6: the setup item a person's message is about ("About: …"), by name. */
  about: z
    .object({ agentId: z.string(), itemId: z.string(), agent: z.string(), item: z.string() })
    .nullable()
    .optional(),
});
export type PortalMessage = z.infer<typeof PortalMessage>;

export const OpsThread = z.object({
  id: z.string(),
  clientId: z.string(),
  subjectType: z.string().nullable(),
  subjectId: z.string().nullable(),
  title: z.string(),
  status: z.string(),
  createdBy: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
  /** The client agent, for an agent thread. */
  agent: z.object({ id: z.string(), slug: z.string(), name: z.string() }).nullable(),
  lastMessageAt: z.string().nullable(),
  unread: z.number().int().nonnegative(),
  createdAt: z.string(),
});
export type OpsThread = z.infer<typeof OpsThread>;

export const OpsMessage = z.object({
  id: z.string(),
  kind: MessageKind,
  sender: z.object({ type: MessageSender, id: z.string().nullable(), name: z.string().nullable() }),
  agentVersionId: z.string().nullable(),
  text: z.string(),
  command: z.string().nullable(),
  audience: MessageAudience,
  sources: z.array(z.string()),
  documents: z.array(MessageDocument).default([]),
  createdAt: z.string(),
  // P-7: a client user's message in English, or the lead's in the working language (§1.69).
  translation: OpsTranslationView.optional(),
});
export type OpsMessage = z.infer<typeof OpsMessage>;

const PortalThreadsQuery = z.object({
  /**
   * `lead` finds or opens the client's lead thread; `agent` with `service` finds or opens that
   * service's thread; otherwise the existing threads of that kind (all kinds when left out).
   */
  subject: ThreadKind.optional(),
  service: Id.optional(),
});

const OpsThreadsQuery = z.object({
  /** Any subject type; `lead` and `agent` (with `subjectId`) find or open the thread. */
  subject: z.string().min(1).max(64).optional(),
  subjectId: Id.optional(),
});

export const threadRoutes = {
  // ── Portal ─────────────────────────────────────────────────────────────────────────────────────
  portalThreads: defineRoute({
    method: "GET",
    path: "/api/threads",
    auth: "session",
    roles: CLIENT,
    summary:
      "Your threads with your lead, your services and Sloan, with what is unread (the lead thread is opened on first ask)",
    query: PortalThreadsQuery,
    response: z.object({ lead: PortalLead.nullable(), threads: z.array(PortalThread) }),
  }),
  portalStartThread: defineRoute({
    method: "POST",
    path: "/api/threads",
    auth: "session",
    roles: CLIENT,
    summary: "Start a conversation with Sloan, your account agent, or with one of your agents",
    body: z.strictObject({
      subject: z.literal("account"),
      /** v0.19: one of your area owners to talk to (Pia); absent: Sloan. */
      ownerId: Id.optional(),
    }),
    response: z.object({ thread: PortalThread }),
  }),
  portalThreadMessages: defineRoute({
    method: "GET",
    path: "/api/threads/:id/messages",
    auth: "session",
    roles: CLIENT,
    summary: "A thread's messages, oldest first (operator-only notes are never here)",
    params: IdParams,
    query: MessagesQuery,
    response: z.object({ thread: PortalThread, messages: z.array(PortalMessage) }),
  }),
  portalPostMessage: defineRoute({
    method: "POST",
    path: "/api/threads/:id/messages",
    auth: "session",
    roles: CLIENT,
    summary: "Post a message; `/name …` asks one of your agents (an unknown name gets an answer)",
    params: IdParams,
    body: PortalThreadPost,
    response: z.object({ messages: z.array(PortalMessage) }),
  }),
  portalReadThread: defineRoute({
    method: "POST",
    path: "/api/threads/:id/read",
    auth: "session",
    roles: CLIENT,
    summary: "Mark a thread read up to now",
    params: IdParams,
    response: z.object({ ok: z.literal(true) }),
  }),

  // ── Back office ────────────────────────────────────────────────────────────────────────────────
  opsThreads: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/threads",
    auth: "session",
    roles: OPS,
    summary: "A client's threads with what is unread for you, and its lead",
    params: IdParams,
    query: OpsThreadsQuery,
    response: z.object({ lead: OpsLead.nullable(), threads: z.array(OpsThread) }),
  }),
  opsThreadMessages: defineRoute({
    method: "GET",
    path: "/api/ops/threads/:id/messages",
    auth: "session",
    roles: OPS,
    summary: "A thread's messages, oldest first, notes included",
    params: IdParams,
    query: MessagesQuery,
    response: z.object({ thread: OpsThread, messages: z.array(OpsMessage) }),
  }),
  opsPostMessage: defineRoute({
    method: "POST",
    path: "/api/ops/threads/:id/messages",
    auth: "session",
    roles: OPS,
    summary:
      "Post as yourself: to the client, or an operator-only note; `/name` asks an agent, `/skill` on an agent thread names a skill",
    params: IdParams,
    body: OpsThreadPost,
    response: z.object({ messages: z.array(OpsMessage) }),
  }),
  // DECISION: §14 lists read only for the portal; the lead needs unread counts too, so the back
  // office marks its own reads the same way.
  opsReadThread: defineRoute({
    method: "POST",
    path: "/api/ops/threads/:id/read",
    auth: "session",
    roles: OPS,
    summary: "Mark a thread read up to now, for you",
    params: IdParams,
    response: z.object({ ok: z.literal(true) }),
  }),
  opsSetLead: defineRoute({
    method: "PUT",
    path: "/api/ops/clients/:id/lead",
    auth: "session",
    roles: OPS,
    summary: "Set the client's lead: an operator who serves the client (null clears it)",
    params: IdParams,
    body: z.strictObject({
      userId: Id.nullable(),
      reason: z.string().trim().max(500).default(""),
    }),
    response: z.object({ lead: OpsLead.nullable() }),
  }),
} as const;
