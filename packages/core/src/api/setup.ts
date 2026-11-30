// The setup checklist's routes (docs/builder-plan.md §6, B4): the portal's Getting started lists
// each agent's checklist and the client admin answers and confirms there; the back office records
// an item on the client copy's page when it steps in. The checklist itself travels with the agent's
// version; its progress is the agent's (`stage_state.setup`). No portal answer carries the agent's
// version, instructions, prompts or cost (invariant 11).

import { z } from "zod";
import { isUuid } from "../ids";
import { AgentStage } from "../lifecycle/stage";
import { AgentSetupList } from "../setup/agent-list";
import { ClientAgentSetup, ClientSetupLine } from "../setup/client-list";
import { SetupItemId } from "../setup/item";
import { SetupFromSloan } from "../setup/sloan";
import { SetupSendBody, SetupSendPeople, SetupSendResult } from "../setup/send";
import { SetupView } from "../setup/view";
import { defineRoute } from "./contract";
import { GoLive } from "./lifecycle";

const Id = z.string().refine((v) => isUuid(v), "not an id");
const OPS = ["operator"] as const;
const CLIENT = ["client_admin", "client_user"] as const;

const ItemParams = z.object({ id: Id, itemId: SetupItemId });

/** One agent's checklist on Getting started. */
export const PortalSetupAgent = z.object({
  agentId: z.string(),
  name: z.string(),
  stage: AgentStage.nullable(),
  setup: SetupView,
});
export type PortalSetupAgent = z.infer<typeof PortalSetupAgent>;

/**
 * An answer, a confirm or a file: `value` is the answer (a confirm's note, optional); `files` are
 * documents the client uploaded; `done: false` takes a confirm back.
 */
export const SetupItemBody = z.strictObject({
  value: z.string().max(2000).optional(),
  files: z.array(Id).max(20).optional(),
  done: z.boolean().optional(),
  /** AS6: chosen in a chat with Sloan (the button on its answer). */
  fromSloan: SetupFromSloan.optional(),
});
export type SetupItemBody = z.infer<typeof SetupItemBody>;

/**
 * AS5: "Who sends it work?": people picked from the client's team and directory, marked so the
 * trigger takes them (its tag, else its relationship). A team member with no contact gets one.
 */
export const SetupSendersBody = z
  .strictObject({
    contactIds: z.array(Id).max(50).optional(),
    userIds: z.array(Id).max(50).optional(),
    /** AS6: chosen in a chat with Sloan (the button on its answer). */
    fromSloan: SetupFromSloan.optional(),
  })
  .refine((b) => (b.contactIds?.length ?? 0) + (b.userIds?.length ?? 0) > 0, "pick someone");
export type SetupSendersBody = z.infer<typeof SetupSendersBody>;

export const setupRoutes = {
  // docs/agent-setup-plan.md AS5: the client's side of an agent's setup list. Its own path, under
  // Getting started, so no portal route reads the back office's list.
  portalAgentSetups: defineRoute({
    method: "GET",
    path: "/api/getting-started/agents",
    auth: "session",
    roles: CLIENT,
    summary:
      "Each agent being set up with how many things it needs from you, for Home's card and the Inbox",
    response: z.object({ agents: z.array(ClientSetupLine) }),
  }),
  portalAgentSetup: defineRoute({
    method: "GET",
    path: "/api/getting-started/agents/:id",
    auth: "session",
    roles: CLIENT,
    summary:
      "Get an agent ready: what it needs from you, one item under the other with its answer in place, who did it and what waits on it",
    params: z.object({ id: Id }),
    response: z.object({ setup: ClientAgentSetup }),
  }),
  portalAgentSetupSenders: defineRoute({
    method: "POST",
    path: "/api/getting-started/agents/:id/senders/:itemId",
    auth: "session",
    // AS7: a client user too, for an item sent to them (checked by the handler).
    roles: CLIENT,
    summary:
      "Who sends it work: mark the people you pick (your team and directory) so it takes work from them; your admin, or whoever it was sent to",
    params: ItemParams,
    body: SetupSendersBody,
    response: z.object({ setup: ClientAgentSetup }),
  }),

  // docs/agent-setup-plan.md AS7: send items to a colleague, in one email, and who they could go to.
  portalAgentSetupSendPeople: defineRoute({
    method: "GET",
    path: "/api/getting-started/agents/:id/send/people",
    auth: "session",
    roles: CLIENT,
    summary:
      "Who you can send setup items to: your team first, then the employees in your directory, each saying whether they can sign in",
    params: z.object({ id: Id }),
    response: SetupSendPeople,
  }),
  portalAgentSetupSend: defineRoute({
    method: "POST",
    path: "/api/getting-started/agents/:id/send",
    auth: "session",
    roles: CLIENT,
    summary:
      "Send one item, or the ticked ones, to a colleague in one email from us; someone with no login is invited (your admin only), someone not listed is added as an employee",
    params: z.object({ id: Id }),
    body: SetupSendBody,
    response: z.object({ setup: ClientAgentSetup, sent: SetupSendResult }),
  }),

  // docs/agent-setup-plan.md AS1: the agent's "Get it live" list, operator only. The client's side
  // (AS5) reads its own items through a portal route of its own, never this one.
  opsAgentSetupList: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/setup-list",
    auth: "session",
    roles: OPS,
    summary:
      "A client agent's Get it live list: every item ours and the client's, with what waits on it, where it stands and where it is fixed; errors name steps by their names",
    params: z.object({ id: Id }),
    response: AgentSetupList,
  }),
  portalSetup: defineRoute({
    method: "GET",
    path: "/api/setup",
    auth: "session",
    roles: CLIENT,
    summary:
      "Getting started: each agent's setup checklist, what is done and by whom, and what holds its trial and go-live",
    response: z.object({ agents: z.array(PortalSetupAgent) }),
  }),
  portalSetupItem: defineRoute({
    method: "POST",
    path: "/api/setup/:id/items/:itemId",
    auth: "session",
    // AS7: a client user too, for an item sent to them (checked by the handler).
    roles: CLIENT,
    summary:
      "The client admin, or the colleague it was sent to, answers, confirms or sends a file for one item of an agent's setup checklist; an answer that sets a value makes a new version by code",
    params: ItemParams,
    body: SetupItemBody,
    response: z.object({ agent: PortalSetupAgent }),
  }),
  opsSetupItem: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/setup/:itemId",
    auth: "session",
    roles: OPS,
    summary:
      "Record one item of a client agent's setup checklist for the client (who did it is kept); an answer that sets a value makes a new version by code",
    params: ItemParams,
    body: SetupItemBody,
    response: z.object({ goLive: GoLive }),
  }),
  opsSetupItemFiles: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/setup/:itemId/files",
    auth: "session",
    roles: OPS,
    summary:
      "G10: send a file item of a client agent's setup checklist for the client (multipart, field `files`): stored quietly in the client's documents, then recorded on the item as ours",
    params: ItemParams,
    response: z.object({
      goLive: GoLive,
      /** Files that weren't kept, with why. */
      refused: z.array(z.object({ filename: z.string(), error: z.string() })),
    }),
  }),
} as const;
