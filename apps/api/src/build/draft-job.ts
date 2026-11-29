// A build's draft, written in the background (staging, 2026-11-28). Drafting an agent build takes
// the Builder a minute or more, and the request that asks for it held it all that time: an MCP
// client gives up after 60 seconds, its request was dropped mid-draft, and the build was left in
// its draft with no agent. Started here, the draft runs in a BuildDraftWorkflow instance
// (./draft-workflow.ts), which sends the same draft-now route a request made in this Worker, as
// the operator who asked: nothing outside waits on it, so nothing can drop it.
//
// The request reaches the route through `DRAFT_JOB_PATH` only when it was made by `draftJobRequest`
// in this isolate: the job it carries is held in a WeakMap keyed by the Request object itself,
// which no request from outside can be. The operator's session is built from their account as it
// is now (as the MCP server builds one), so a person who is no longer an operator drafts nothing.
// This file imports nothing of Cloudflare's runtime, so Node tests drive the same route.

import { buildSession } from "@countersign/auth";
import { routes } from "@countersign/core";
import { appUser } from "@countersign/db";
import { eq } from "drizzle-orm";
import type { Hono } from "hono";
import { authDirectory } from "../auth";
import { type AppDeps, type AppEnv, HttpError, invokeRoute, requestState } from "../http";
import { reportHandled } from "../observability/report";

/** The path the job's request takes; outside /api, so no browser's request reaches a route by it. */
export const DRAFT_JOB_PATH = "/internal/build-draft";

export interface DraftJobParams {
  buildId: string;
  /** The operator who asked for the draft; the draft is made as them. */
  userId: string;
  description?: string | undefined;
}

const jobs = new WeakMap<Request, DraftJobParams>();

/** The request a draft job sends the Worker; only a request made here carries a job. */
export function draftJobRequest(params: DraftJobParams): Request {
  const request = new Request(`https://draft-job.internal${DRAFT_JOB_PATH}`, { method: "POST" });
  jobs.set(request, params);
  return request;
}

/** What the job's request answered: the build's draft landed (`ok`), or why not. */
export type DraftJobAnswer =
  | { ok: true }
  | { ok: false; status: number; code: string; message: string };

export function draftJobRoutes(app: Hono<AppEnv>, deps: AppDeps): void {
  app.use(DRAFT_JOB_PATH, requestState(deps));
  app.post(DRAFT_JOB_PATH, async (c) => {
    const job = jobs.get(c.req.raw);
    if (!job) return c.json({ error: { code: "not_found", message: "not found" } }, 404);
    const answer = (status: number, code: string, message: string) =>
      c.json({ ok: false, status, code, message } satisfies DraftJobAnswer, 200);
    const { db } = c.get("req").services();
    const [user] = await db
      .select({ id: appUser.id, email: appUser.email, name: appUser.name })
      .from(appUser)
      .where(eq(appUser.id, job.userId));
    if (!user) return answer(403, "unknown_user", "the operator who asked is no longer here");
    const built = buildSession(user, await authDirectory(db).memberships(user.id), "workos", null);
    if (!built.ok || !built.session.isOperator) {
      return answer(403, "not_operator", "the person who asked is no longer an operator");
    }
    try {
      await invokeRoute(
        app,
        c,
        built.session,
        routes.opsDraftBuildNow,
        {
          params: { id: job.buildId },
          body: job.description ? { description: job.description } : {},
        },
        "build",
      );
      return c.json({ ok: true } satisfies DraftJobAnswer);
    } catch (error) {
      if (error instanceof HttpError) return answer(error.status, error.code, error.message);
      reportHandled("a build's background draft failed", error, {
        kind: "build",
        build: job.buildId,
      });
      return answer(500, "draft_failed", "the draft failed; it can be drafted again");
    }
  });
}

/** Starting a build's background draft, behind an interface so routes and tools test without it. */
export interface DraftJobs {
  start(params: DraftJobParams): Promise<void>;
}

/** Over the BUILD_DRAFT_WORKFLOW binding: one instance per request to draft. */
export function draftJobs(binding: Workflow, now: () => number = Date.now): DraftJobs {
  return {
    async start(params) {
      await binding.create({ id: `draft-${params.buildId}-${now()}`, params });
    },
  };
}

/** An in-memory stand-in for tests: records what was started. */
export class MemoryDraftJobs implements DraftJobs {
  readonly started: DraftJobParams[] = [];
  async start(params: DraftJobParams) {
    this.started.push(params);
  }
}
