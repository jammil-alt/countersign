// The production link's RPC (docs/environment-link-plan.md): what production's `EnvLink`
// entrypoint answers, and what staging's PRODUCTION service binding calls. Plain JSON both ways,
// so it crosses Workers RPC as it is. This file imports nothing of Cloudflare's runtime.

import type { AgentImportResult } from "@countersign/core";

/** A link call's answer: the route's answer, or its refusal as the route would have answered it. */
export type EnvLinkAnswer<T> =
  | { ok: true; value: T }
  | { ok: false; status: number; code: string; message: string; details?: unknown };

/** What every call carries: the shared key, and the staging operator it is made for. */
export interface EnvLinkCaller {
  key: string;
  operatorEmail: string;
}

export interface EnvLinkImportArgs extends EnvLinkCaller {
  /** The production client the agents land in (client agents only: a template is refused). */
  clientId: string;
  /** The send-up file, as staging's export made it. */
  file: unknown;
  resolutions?: Record<string, unknown[]>;
}

export interface EnvLinkExportArgs extends EnvLinkCaller {
  /** A production client agent's id (a template is refused). */
  agentId: string;
}

/** Production's `EnvLink`, as staging's PRODUCTION binding reaches it. */
export interface EnvLinkService {
  clients(args: EnvLinkCaller): Promise<EnvLinkAnswer<{ clients: { id: string; name: string }[] }>>;
  import(args: EnvLinkImportArgs): Promise<EnvLinkAnswer<AgentImportResult>>;
  export(args: EnvLinkExportArgs): Promise<EnvLinkAnswer<Record<string, unknown>>>;
}
