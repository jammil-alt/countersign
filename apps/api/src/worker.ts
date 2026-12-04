// The deployed Worker's entry point (wrangler.jsonc `main`): the API from ./index, with Sentry
// around its fetch and scheduled handlers and around each Workflow class (./observability/sentry.ts).
// Every class_name in wrangler.jsonc must be exported here (worker.test.ts checks).
// Tests import ./index or ./app, which know nothing of Sentry; with no SENTRY_DSN this wrapper is
// inert. Pattern from Plenary Labs' apps/api/src/worker.ts.

import * as Sentry from "@sentry/cloudflare";
// A build's draft, written in the background
import { BuildDraftWorkflow as BuildDraft } from "./build/draft-workflow";
// v0.14 capture: WhatsApp attachments
import { CaptureWorkflow as Capture } from "./conversations/workflow";
import { ExportWorkflow as Export } from "./exports/workflow";
import api from "./index";
import { sentryOptions } from "./observability/sentry";
import { QboSyncWorkflow as QboSync } from "./qbo/workflow";
import { RunWorkflow as Run } from "./runs/workflow";
// v0.12 W2-C: the test bench
import { TestSuiteWorkflow as TestSuite } from "./testbench/workflow";

export const RunWorkflow = Sentry.instrumentWorkflowWithSentry(sentryOptions, Run);
export const QboSyncWorkflow = Sentry.instrumentWorkflowWithSentry(sentryOptions, QboSync);
export const ExportWorkflow = Sentry.instrumentWorkflowWithSentry(sentryOptions, Export);
export const TestSuiteWorkflow = Sentry.instrumentWorkflowWithSentry(sentryOptions, TestSuite);
// v0.14 capture
export const CaptureWorkflow = Sentry.instrumentWorkflowWithSentry(sentryOptions, Capture);
// A build's draft, written in the background (./build/draft-job.ts).
export const BuildDraftWorkflow = Sentry.instrumentWorkflowWithSentry(sentryOptions, BuildDraft);
// The production link (docs/environment-link-plan.md): reached only by staging's PRODUCTION
// service binding (entrypoint `EnvLink`). Its calls run through the app's fetch, as a request
// made in this isolate (./env-link/link.ts), which reports its own failures.
export { EnvLink } from "./env-link/entrypoint";

export default Sentry.withSentry(sentryOptions, api);
