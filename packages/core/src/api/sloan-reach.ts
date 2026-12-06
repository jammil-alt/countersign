// Where a client's people email and text Sloan (docs/plan.md §1.150): its own address on the
// forwarding domain and the account's number. The portal shows it on Sloan's page; the back office
// on the client's, to pass on.

import { z } from "zod";
import { isUuid } from "../ids";
import { isClientHandle } from "../triggers/address";
import { defineRoute } from "./contract";

const Id = z.string().refine((v) => isUuid(v), "not an id");

export const SloanReachView = z.object({
  /** The client's email handle, the last part of the short addresses (owner, 2026-12-06). */
  handle: z.string(),
  /** Sloan's address; null when email isn't set up here or Sloan is off. */
  email: z.string().nullable(),
  /** The account's number for texts (E.164); null when it has none that can text yet. */
  phone: z.string().nullable(),
  /** The client's area owners' own addresses (owner, 2026-12-06); empty when email isn't set up. */
  owners: z.array(z.object({ name: z.string(), email: z.string() })),
});
export type SloanReachView = z.infer<typeof SloanReachView>;

/** A handle as typed: lower-cased, then the database's own rule (1 to 24 of a-z, 0-9, dashes; never a code). */
export const ClientHandleInput = z.strictObject({
  handle: z
    .string()
    .trim()
    .transform((v) => v.toLowerCase())
    .refine(
      isClientHandle,
      "1 to 24 letters, digits or dashes, none at either end, not 6 or 8 hex characters",
    ),
});
export type ClientHandleInput = z.infer<typeof ClientHandleInput>;

export const sloanReachRoutes = {
  portalSloanReach: defineRoute({
    method: "GET",
    path: "/api/sloan/reach",
    auth: "session",
    roles: ["client_admin", "client_user"],
    summary: "Where you can email and text Sloan",
    response: SloanReachView,
  }),
  opsSloanReach: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/sloan/reach",
    auth: "session",
    roles: ["operator"],
    summary: "Where the client's people can email and text Sloan",
    params: z.object({ id: Id }),
    response: SloanReachView,
  }),
  opsSetClientHandle: defineRoute({
    method: "PUT",
    path: "/api/ops/clients/:id/handle",
    auth: "session",
    roles: ["operator"],
    summary:
      "Change a client's email handle (the last part of sloan.<handle>@ and <owner>.<handle>@); old handles keep working",
    params: z.object({ id: Id }),
    body: ClientHandleInput,
    response: SloanReachView,
  }),
} as const;
