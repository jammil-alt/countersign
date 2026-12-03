// Where an agent copied in from another environment came from. Stored on `agent.origin`
// (migration 0114); null for an agent built in this environment.

import { z } from "zod";

export const AgentOrigin = z.strictObject({
  environment: z.enum(["staging", "production"]),
  agentId: z.uuid(),
  versionId: z.uuid(),
});
export type AgentOrigin = z.infer<typeof AgentOrigin>;
