// `EnvLink`: production's end of the production link (docs/environment-link-plan.md), a
// WorkerEntrypoint, so it is reachable only through a service binding: staging's PRODUCTION
// binding to the Worker `mezonas` with entrypoint `EnvLink`. Production holds no binding to
// staging and never calls out. Each method hands its call to this Worker as a request made here
// (./link.ts), where the key, the environment and the operator are checked before any work.

import { WorkerEntrypoint } from "cloudflare:workers";
import { app } from "../app";
import type { Bindings } from "../env";
import { callEnvLink } from "./link";
import type { EnvLinkCaller, EnvLinkExportArgs, EnvLinkImportArgs, EnvLinkService } from "./types";

export class EnvLink extends WorkerEntrypoint<Bindings> implements EnvLinkService {
  clients(args: EnvLinkCaller) {
    return callEnvLink(app, this.env, this.ctx, "clients", args);
  }

  import(args: EnvLinkImportArgs) {
    return callEnvLink(app, this.env, this.ctx, "import", args);
  }

  export(args: EnvLinkExportArgs) {
    return callEnvLink(app, this.env, this.ctx, "export", args);
  }
}
