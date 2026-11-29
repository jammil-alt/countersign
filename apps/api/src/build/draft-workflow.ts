// BuildDraftWorkflow: one instance per request to draft a build in the background (./draft-job.ts).
// Its one step sends this Worker the job's request and waits for the draft, however long the
// Builder takes, with no client on the other end to drop it.

import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { app } from "../app";
import type { Bindings } from "../env";
import { type DraftJobAnswer, type DraftJobParams, draftJobRequest } from "./draft-job";

// DECISION (2026-11-28): no retries. A draft is a model's work and its saved agent: a second try
// after a failure that left nothing behind is the operator's to ask for (draft it now works on a
// build whose draft never landed), and one after a failure that did save would only be refused.
const DRAFT_STEP = { retries: { limit: 0, delay: "1 second" }, timeout: "15 minutes" } as const;

export class BuildDraftWorkflow extends WorkflowEntrypoint<Bindings, DraftJobParams> {
  override async run(event: Readonly<WorkflowEvent<DraftJobParams>>, step: WorkflowStep) {
    return step.do("draft", DRAFT_STEP, async () => {
      const res = await app.fetch(draftJobRequest(event.payload), this.env, this.ctx);
      const answer = (await res.json()) as DraftJobAnswer;
      return answer;
    });
  }
}
