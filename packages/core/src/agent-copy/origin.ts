// Where an agent copied in from another environment came from. Stored on `agent.origin`
// (migration 0114); null for an agent built in this environment.

import { z } from "zod";

export const AgentOrigin = z.object({
  environment: z.string().min(1),
  agentId: z.string().min(1),
  versionId: z.string().min(1),
});
export type AgentOrigin = z.infer<typeof AgentOrigin>;
