// One run, start to finish, against any StepRunner: RunWorkflow passes Cloudflare's step, tests a
// fake. Loads the pinned version's workflow, executes it through packages/workflows with the real
// ports, records how it ended on `run`, rolls usage up, and dispatches the events it emitted.

import {
  accessRestored,
  bundleActionAreas,
  // R3: an AI reviewer's check, and conversation steps (docs/plan.md §1.86).
  conferAi,
  conversationRunner,
  // R3: v3 workflows read as v4 with the registries' view (docs/plan.md §1.86).
  createDbPorts,
  dbModelCalls,
  // R6: the owner's watch reads the agent's earlier totals.
  dbOversightStore,
  finishRun,
  ownerHistory,
  type RuntimeDeps,
  resolveAutomation,
  rollupUsageForRun,
  stepSkillRef,
} from "@countersign/agents";
import {
  ContentStore,
  CredentialCipher,
  type CredentialKeys,
  type CredentialsAccessor,
  credentialKeysFromEnv,
  DESKTOP_CONNECTOR_ID,
  encryptedCredentials,
  globalFetch,
  type ObjectStore,
  R2ObjectStore,
  saveCredentialsIf,
  tenantKeysInDb,
  type UrlSigner,
} from "@countersign/connectors";
import {
  // R6
  type AgentBundle,
  type AutomationDefinition,
  type BundleWorkflow,
  // v0.12 W2-E
  HANDOFF_OUTPUT_MAX_BYTES,
  HANDOFF_SOURCES_MAX,
  isPlainObject,
  isUuid,
  type Locale,
  // v0.13 W2-I
  type OversightSettings,
  PeopleBindings,
  type PinnedAreaOwner,
  type Processor,
  parseCoveredProcessors,
  parseSkillRef,
  processes,
  RUN_SUCCEEDED_EVENT,
  type RunSucceededPayload,
  // §10.26 (v0.26)
  readContinuation,
  readFlowFixTest,
  reusedStepOf,
  runErrorKey,
  runOwnerOf,
  type StoredStepLike,
  shortRunId,
  steps,
} from "@countersign/core";
import {
  agent,
  agentVersion,
  connection,
  type Db,
  inboxItem,
  run,
  stepRun,
  type Tx,
  tenant,
  withTenant,
} from "@countersign/db";
import {
  anthropicTransport,
  geminiTransport,
  type LlmTransport,
  openaiTransport,
  routingTransport,
  xaiTransport,
} from "@countersign/llm";
import { type EventRow, emit } from "@countersign/senses";
import {
  catalogKindOf,
  type ExecutorContext,
  executeWorkflow,
  type RunInfo,
  type RunResult,
  type RunResume,
  type StepRunner,
} from "@countersign/workflows";
import { and, asc, eq } from "drizzle-orm";
import { dbReleasePort, type ReleaseDeps, releaseDepsFromEnv } from "../access/release";
// §1.150: Sloan by email and text
import { deliveringThreads, deliverSloanAnswer, type SloanAnswerDeps } from "../account/answer";
// S2.1
import { postCouldNotAnswer } from "../account/could-not-answer";
// v0.12 W2-D
import { accountViews } from "../account/views";
import { browserRunOpener } from "../browser/driver";
import { type BrowserDeps, dbBrowserServices } from "../browser/services";
import { type VoiceDeps, voiceDepsFromEnv } from "../calls/answer";
import { codesFor } from "../codes/client";
import { collectChecks } from "../collect/checks";
import { guardModels, hipaaToolPolicy, profileReader } from "../compliance/policy";
// R7: the v4 conversation step's engine over P-4's service.
import { conversationEngine } from "../converse/engine";
// P-4
import { conversePort } from "../converse/service";
import { dbDesktopServices } from "../desktop/services";
import type { Bindings } from "../env";
import { feedCatchUp } from "../feeds";
import { flowLockOn } from "../flow-lock";
// §1.121: forms, "Request info"
import type { FormLinks } from "../forms/link";
import { formsPort } from "../forms/service";
// R4: stored business hours and away dates, for deadlines.
import { hoursFor } from "../hours/hours";
import { connectorServicesFor } from "../messaging/services";
import { mailerFromEnv, texterFromEnv } from "../notify/mailer";
import { type NotifyDeps, originOf } from "../notify/outbox";
import { pusherFromEnv } from "../notify/push";
import { reportHandled } from "../observability/report";
// v0.26 (§10.26, build stage 3): a draft fix to the flow, and the run finished on it
import { ownerCallables, ownerCallPort, tellOwnerCaller } from "../oversight/call";
// v0.13 W2-I
import { conclusionPort } from "../oversight/conclusion";
import { finishOnDraft, flowFixPort, tellFlowFixWaiter } from "../oversight/flow-fix";
import { choicePort, oversightPort, type RunAreaOwner } from "../oversight/port";
import { areaOfAgent, ensureAreaOwner } from "../owners/store";
import type { Platform } from "../platform";
import { dbDocumentServices } from "../qbo/documents";
import { dbSyncedRecords } from "../qbo/receivables";
import { type ReachDeps, reachPort } from "../reach/service";
import { dbRecordsPort } from "../records/port";
import { tenantLocale } from "../routes/language";
// Wave 6: the owner's check on every step, and the audit queue (docs/plan.md §1.86)
import { dbOwnerCheckLog, queueFinishedRun } from "../run-audit/store";
import { signerFor } from "../storage";
import { oneAskPerStep } from "./asks";
import { createRunRow, dispatchEvents, dispatchingRunner, senseEmitter } from "./dispatch";
// Hand off (owner, 2026-11-11): hand-off steps, and a handed-off run's entry step.
import { handoffPort, handoffStart, tellHandoffWaiter } from "./handoff";
import type { RunInstances, RunParams } from "./instances";
import { runMatchPort } from "./match";
import { agentPort, dbInboxPort, dbStepLog, threadNotifyPort } from "./ports";
import { clientShowsNode, subjectTools } from "./subject-log";

export interface RunDeps {
  db: Db;
  platform: Platform;
  transport: LlmTransport;
  /**
   * The vendors with a signed BAA (docs/plan.md §1.35): with it, clients in HIPAA mode are held to
   * them (tool policy and model guard). Absent (tests): nothing is refused.
   */
  covered?: ReadonlySet<Processor>;
  instances?: RunInstances;
  credentials?: RuntimeDeps["credentials"];
  /** Object storage and links for the `docs.*` tools; extraction uses `transport`. */
  documents?: { content: ContentStore; signer?: UrlSigner | null };
  /** ElevenLabs, the public origin and outbound HTTP, for calls (`call.place`). */
  voice?: VoiceDeps;
  /**
   * Human release (docs/plan.md §1.26): codes and how they are sent. Absent: a connection that
   * needs a release refuses every call (fails closed).
   */
  release?: ReleaseDeps;
  /** The clock for release waits (tests move it); default the system clock. */
  now?: () => Date;
  /** Browser Run, the code service and storage, for browser logins (`browser.*`). */
  browser?: BrowserDeps;
  // v0.12 W1-E
  /**
   * Where model calls' requests and answers are stored (the R2 bucket). Absent (tests): the
   * `model_call` rows are still written, without their bodies.
   */
  modelCallBodies?: ObjectStore | null;
  // §1.77
  /** Web research for `web.search` and `web.fetch` (MARKETING_RESEARCH=on); absent: off. */
  webResearch?: boolean;
  // Wave 2c
  /** Email and texts, so an urgent notice's person is told at once; absent: the outbox's pass. */
  notify?: NotifyDeps;
  // §1.121
  /** Where form links point and what signs them; absent: `forms.request` sends nothing. */
  forms?: FormLinks;
  // §1.150
  /** EMAIL_FORWARDING_DOMAIN: Sloan's address, for its answers by email; absent: none by email. */
  forwardingDomain?: string | null;
  /**
   * AGENT_FLOW_LOCK=on (docs/environments-plan.md §2): an area owner drafts no fix to a flow, since
   * production's flow changes on staging only; it hands the run over as it does without the port.
   */
  flowLock?: boolean;
}

/**
 * The model transport for a deployed Worker: Anthropic models with ANTHROPIC_API_KEY, OpenAI models
 * (`openai:` ids) with OPENAI_API_KEY, xAI's (`xai:`) with XAI_API_KEY and Google's Gemini
 * (`google:`) with GEMINI_API_KEY.
 */
// DECISION: the Worker calls the model live or not at all: record/replay needs the fixture files,
// which only tests (Node) have. A model whose provider has no key fails with an error naming the
// missing key, so a run without a model still runs its tool-mode skills and actions.
export function workerTransport(
  env: Pick<Bindings, "ANTHROPIC_API_KEY" | "OPENAI_API_KEY" | "XAI_API_KEY" | "GEMINI_API_KEY">,
  /** Audit 4.1: the cron's own calls pass a short time limit and no retries. */
  http: { timeoutMs?: number; maxRetries?: number } = {},
): LlmTransport {
  const anthropicKey = env.ANTHROPIC_API_KEY?.trim();
  const openaiKey = env.OPENAI_API_KEY?.trim();
  const xaiKey = env.XAI_API_KEY?.trim();
  const geminiKey = env.GEMINI_API_KEY?.trim();
  return routingTransport({
    ...(anthropicKey ? { anthropic: anthropicTransport({ apiKey: anthropicKey, ...http }) } : {}),
    ...(openaiKey ? { openai: openaiTransport({ apiKey: openaiKey, ...http }) } : {}),
    ...(xaiKey ? { xai: xaiTransport({ apiKey: xaiKey, ...http }) } : {}),
    ...(geminiKey ? { google: geminiTransport({ apiKey: geminiKey, ...http }) } : {}),
  });
}

/**
 * Encrypted connection credentials, decrypted only when a connector asks for them: under the
 * client's own key (v2; v1 rows still open), each read and write a short transaction for that
 * client, never held across a model call.
 */
export function credentialsFor(
  db: Db,
  keys: CredentialKeys,
): NonNullable<RuntimeDeps["credentials"]> {
  let cipher: Promise<CredentialCipher> | undefined;
  return (conn) => {
    let inner: CredentialsAccessor | undefined;
    const open = async () => {
      cipher ??= CredentialCipher.create(keys);
      inner ??= encryptedCredentials({
        cipher: (await cipher).forClients(tenantKeysInDb(db)),
        binding: { tenantId: conn.tenantId, connectionId: conn.id },
        load: () =>
          withTenant(db, conn.tenantId, async (tx) => {
            const [row] = await tx
              .select({ c: connection.credentialsEncrypted })
              .from(connection)
              .where(and(eq(connection.id, conn.id), eq(connection.tenantId, conn.tenantId)));
            return row?.c ?? null;
          }),
        save: (envelope) =>
          withTenant(db, conn.tenantId, async (tx) => {
            await tx
              .update(connection)
              .set({ credentialsEncrypted: envelope as Record<string, unknown> })
              .where(and(eq(connection.id, conn.id), eq(connection.tenantId, conn.tenantId)));
          }),
        saveIf: (envelope, expected) =>
          withTenant(db, conn.tenantId, (tx) =>
            saveCredentialsIf(
              tx,
              { tenantId: conn.tenantId, connectionId: conn.id },
              envelope,
              expected,
            ),
          ),
      });
      return inner;
    };
    return {
      get: async () => (await open()).get(),
      set: async (value) => (await open()).set(value),
      // E1: the refresh's compare-and-swap (tokenManager).
      update: async (decide) => {
        const update = (await open()).update;
        if (!update) throw new Error("the credentials can't be swapped");
        return update(decide);
      },
      // A call works again: an open `refresh_failing` issue on the connection closes.
      accessRestored: async () => {
        await accessRestored(db, conn.tenantId, conn.id);
      },
    };
  };
}

export function runDepsFromEnv(
  env: Bindings,
  base: { db: Db; platform: Platform; instances?: RunInstances },
): RunDeps {
  const content = new ContentStore(new R2ObjectStore(env.ARTIFACTS));
  const open = browserRunOpener(env);
  return {
    ...base,
    covered: parseCoveredProcessors(env.BAA_PROCESSORS),
    transport: workerTransport(env),
    voice: voiceDepsFromEnv(env),
    documents: { content, signer: signerFor(env, env.APP_ORIGIN ?? "") },
    // Browser logins: Browser Run when bound (BROWSER), codes when bound (CODES).
    browser: { ...(open ? { open } : {}), codes: codesFor(env), content },
    ...(env.ENCRYPTION_KEY
      ? { credentials: credentialsFor(base.db, credentialKeysFromEnv(env)) }
      : {}),
    release: releaseDepsFromEnv(env, base),
    // v0.12 W1-E: model calls' bodies, under the client's prefix in the same bucket.
    modelCallBodies: new R2ObjectStore(env.ARTIFACTS),
    // §1.77: off unless the owner sets MARKETING_RESEARCH=on (docs/marketing-plan.md §11.5).
    webResearch: researchOn(env),
    // Wave 2c: the outbox's own senders, for an urgent notice's person (notify/urgent.ts).
    notify: {
      mailer: mailerFromEnv(env),
      texter: texterFromEnv(env),
      pusher: pusherFromEnv(env, globalFetch()),
      origin: originOf(env),
    },
    // §1.121: form links on the app's own origin, signed with the Worker's key.
    forms: { origin: originOf(env), env },
    // §1.150: Sloan's answers by email name its address to reply to.
    forwardingDomain: env.EMAIL_FORWARDING_DOMAIN?.trim() || null,
    ...(flowLockOn(env) ? { flowLock: true } : {}),
  };
}

/** MARKETING_RESEARCH=on: `web.search` and `web.fetch` call the vendor; anything else is off. */
export function researchOn(env: Pick<Bindings, "MARKETING_RESEARCH">): boolean {
  return env.MARKETING_RESEARCH?.trim().toLowerCase() === "on";
}

// DECISION: skill and action steps retry three times with backoff and give up after 15 minutes:
// a failure a fourth attempt would not fix needs a person (Plenary Labs' policy).
const STEP_CONFIG = {
  retries: { limit: 3, delay: "10 seconds", backoff: "exponential" },
  timeout: "15 minutes",
} as const;

/** A stored workflow entry: a step model (v5) workflow. */
type StoredWorkflow = BundleWorkflow["workflow"];

type Loaded =
  | {
      ok: true;
      // Stored as it is in the version.
      workflow: StoredWorkflow;
      language: Locale;
      // R3: the client's zone, for business-hours deadlines without stored hours.
      timeZone?: string;
      resume: RunResume | null;
      // v0.12 W2-B: the automation versions its use steps pin.
      automations?: Record<string, AutomationDefinition>;
      // v0.13 W2-I: the agent's oversight settings, as pinned (absent: off). R6: its owner's
      // (`processes.ownerOfBundle`).
      oversight?: OversightSettings;
      // R6: the owner's cheap watch on every step's result.
      watch?: boolean;
      // v0.19: the area owner pinned at the run's start (ARCHITECTURE §10.15).
      owner?: RunAreaOwner;
      // Setup-plan §4.1: who sat in each seat when the run started (its `config.people`).
      seats?: processes.Seats;
      // The step model (stream F): the skills the version pins, where a step written in the step
      // finds its own (`custom:step-<agent>-<step>@N`). v5 workflows only.
      pinnedSkills?: string[];
      // Whose step skills those pins may name: the agent's own, and the template it was forked
      // from (a fork or a test copy carries the template's pins until it is saved as its own).
      stepSkillAgents?: string[];
    }
  | { ok: false; reason: string; cancelled?: true };

/**
 * Setup-plan §4.1: the seats a run started with, from its `config.people` (the agent's bindings
 * snapshotted by `createRun`). A run made before seats has none: every seat is empty and falls back.
 */
export function seatsOfConfig(config: unknown): processes.Seats {
  const people =
    config && typeof config === "object" && "people" in config
      ? (config as { people?: unknown }).people
      : undefined;
  const parsed = PeopleBindings.safeParse(people ?? {});
  return parsed.success ? processes.seatsFromBindings(parsed.data) : {};
}

// v0.12 W2-B: automations (ARCHITECTURE §10.7; docs/plan.md §1.45).
/**
 * The automation versions a workflow's use steps pin, resolved in the run's own client (its own
 * automations and its copies of shared ones). Read once, in the run's load step, so a replay
 * expands the same steps; a reference that resolves to nothing fails the run at that use step.
 */
async function automationsOf(
  tx: Tx,
  tenantId: string,
  workflow: StoredWorkflow,
): Promise<Record<string, AutomationDefinition>> {
  const out: Record<string, AutomationDefinition> = {};
  for (const ref of stepModelAutomationRefs(workflow)) {
    const found = await resolveAutomation(tx, { tenantId, ref });
    if (found) out[ref] = found.definition;
  }
  return out;
}

/** The agents runtime over the database, as a run (or the cron, for reach-outs) uses it. */
export function runtimeFor(
  deps: RunDeps,
  options: {
    collect?: EventRow[];
    testRun?: boolean;
    /** §1.210: the run whose Browser Run seconds these are. */
    run?: { id: string; agentId: string };
  } = {},
): RuntimeDeps {
  const { db } = deps;
  const ports = createDbPorts(db, {
    connectorName: (id) => deps.platform.connectors.get(id)?.manifest.name ?? id,
    emit: senseEmitter(deps.platform.events, {
      ...(options.collect ? { collect: options.collect } : {}),
      testRun: options.testRun === true,
    }),
    ...(deps.documents ? { documents: { ...deps.documents, transport: deps.transport } } : {}),
    ...(deps.release
      ? { release: dbReleasePort(deps.now ? { ...deps.release, now: deps.now } : deps.release) }
      : {}),
    // v0.12 W1-E: every model call of a run, with its body when storage is there.
    modelCalls: dbModelCalls(deps.db, {
      bodies: deps.modelCallBodies ?? null,
      ...(deps.now ? { now: deps.now } : {}),
    }),
    // v0.12 W2-D: Sloan reads and writes the account through the portal's own code.
    account: accountViews(deps.platform, { forwardingDomain: deps.forwardingDomain ?? null }),
    // P-7: `comms.translate` on the run's transport (held to the client's HIPAA mode by
    // forClient), docs/plan.md §1.69.
    translation: { transport: deps.transport, ...(deps.now ? { now: deps.now } : {}) },
    // §1.77: web research on the same transport, when the deployment has it on.
    ...(deps.webResearch ? { webResearch: { transport: deps.transport } } : {}),
  });
  // PLATFORM_QA STATE-8: a step tried again by the engine asks a person once.
  ports.platform = oneAskPerStep(ports.platform, db);
  // Step model §10f: the standard record actions reach the client's records through their stores.
  ports.records = dbRecordsPort(db, deps.platform.records);
  // §1.150: Sloan's answer to a person who wrote by email or text goes back that way.
  if (deps.notify && ports.threads) {
    ports.threads = deliveringThreads(ports.threads, sloanAnswerDeps(deps, deps.notify));
  }
  return {
    ports,
    tools: deps.platform.tools,
    catalog: deps.platform.catalog,
    transport: deps.transport,
    // P-1: pack tools reach the client's data through the run's database (packs.ts).
    packServices: {
      db,
      transport: deps.transport,
      // P-5: document storage, for a document a pack tool makes (a purchase order PDF).
      ...(deps.documents ? { content: deps.documents.content } : {}),
      // 2026-11-24: a tool reading a connector's synced records catches them up first (feeds.ts).
      catchUp: feedCatchUp(deps),
    },
    ...(deps.covered ? { policy: hipaaToolPolicy(profileReader(db), deps.covered) } : {}),
    // Skill model (2026-11-10): a platform tool that called a model without declaring
    // `usesModel` is logged (its cost is recorded all the same); pack tools can't (packs.ts).
    onUndeclaredModelCall: (toolId) =>
      console.warn(JSON.stringify({ msg: "tool called a model without usesModel", toolId })),
    ...(deps.credentials ? { credentials: deps.credentials } : {}),
    ...(deps.now ? { now: deps.now } : {}),
    // Contacts and consent for messaging connectors, scoped to the connection's client; the
    // catalogue, a browser, codes and documents for browser logins.
    services: withDocuments(
      withDesktop(
        withBrowser(
          connectorServicesFor(
            db,
            deps.voice ? { voice: deps.voice, platform: deps.platform } : undefined,
          ),
          db,
          deps.browser,
          options.run,
        ),
        db,
      ),
      db,
      deps.documents?.content,
      // P-3: 5-minute links for the files Twilio and Meta fetch (docs/plan.md §1.65).
      deps.documents?.signer ?? null,
    ),
  };
}

/** The client's stored documents, for tools that send one to the client's tool (QBO attachments). */
/** §1.150: what sending Sloan's answer by email or text needs, from the run's deps. */
function sloanAnswerDeps(deps: RunDeps, notify: NotifyDeps): SloanAnswerDeps {
  return {
    db: deps.db,
    mailer: notify.mailer,
    texter: notify.texter,
    origin: notify.origin,
    domain: deps.forwardingDomain ?? null,
    ...(deps.covered ? { covered: deps.covered } : {}),
  };
}

function withDocuments(
  base: NonNullable<RuntimeDeps["services"]>,
  db: Db,
  content: ContentStore | undefined,
  signer: UrlSigner | null = null,
): NonNullable<RuntimeDeps["services"]> {
  // v0.12 W1-F: what QuickBooks sync stored (duplicate bills, receivable ids), for the qbo tools.
  if (!content) return (conn) => ({ ...base(conn), records: dbSyncedRecords(db, conn) });
  return (conn) => ({
    ...base(conn),
    documents: dbDocumentServices(db, conn, content, signer),
    records: dbSyncedRecords(db, conn),
  });
}

/** §1.204: jobs for a paired computer, for the desktop connector's tools only. */
function withDesktop(
  base: NonNullable<RuntimeDeps["services"]>,
  db: Db,
): NonNullable<RuntimeDeps["services"]> {
  return (conn) =>
    conn.connector === DESKTOP_CONNECTOR_ID
      ? { ...base(conn), desktop: dbDesktopServices(db, conn) }
      : base(conn);
}

function withBrowser(
  base: NonNullable<RuntimeDeps["services"]>,
  db: Db,
  browser: BrowserDeps | undefined,
  run?: { id: string; agentId: string },
): NonNullable<RuntimeDeps["services"]> {
  if (!browser) return base;
  const deps = run ? { ...browser, run } : browser;
  return (conn) => ({ ...base(conn), browser: dbBrowserServices(db, conn, deps) });
}

/** RunDeps for one client: its model calls held to its HIPAA mode (docs/plan.md §1.35). */
export function forClient(deps: RunDeps, tenantId: string): RunDeps {
  if (!deps.covered) return deps;
  return {
    ...deps,
    transport: guardModels(deps.transport, tenantId, profileReader(deps.db), deps.covered),
  };
}

/** The reach-out service outside a run (the cron's escalation). */
export function reachDepsFor(deps: RunDeps): ReachDeps {
  return {
    db: deps.db,
    runtime: runtimeFor(deps),
    ...(deps.instances ? { instances: deps.instances } : {}),
  };
}

export async function executeRun(
  deps: RunDeps,
  params: RunParams,
  runner: StepRunner,
): Promise<RunResult> {
  const info: RunInfo = {
    id: params.runId,
    tenantId: params.tenantId,
    agentId: params.agentId,
    agentVersionId: params.agentVersionId,
    workflowSlug: params.workflowSlug,
    mode: params.mode,
    ...(params.retryOf ? { retryOf: params.retryOf } : {}),
    // Owner, 2026-11-27: a test run's only, whatever the row says (the route allows it in the
    // Sandbox only; every send to the test person checks the Sandbox again).
    ...(params.testPeople && params.mode === "test"
      ? { testPeople: { by: params.testPeople.by } }
      : {}),
    // §10.26 (v0.26): a continuation on a draft fix, as its trigger records it (`continueRun`).
    ...(readContinuation(params.trigger)?.signAllWrites ? { signAllWrites: true } : {}),
  };
  const { db } = deps;
  const emitted: EventRow[] = [];

  const loaded = await runner.do<Loaded>("run:load", () =>
    withTenant(db, info.tenantId, async (tx) => {
      // The API and the dispatcher write the row first; this covers a start that crashed between.
      try {
        await createRunRow(tx, params);
      } catch (error) {
        return { ok: false, reason: error instanceof Error ? error.message : String(error) };
      }
      // v0.12 W1-E: a run cancelled before its instance began (queued) never starts.
      const [state] = await tx
        .select({ status: run.status, config: run.config })
        .from(run)
        .where(eq(run.id, info.id));
      if (state?.status === "cancelled") return { ok: false, reason: "cancelled", cancelled: true };
      const [v] = await tx
        .select({ bundle: agentVersion.bundle })
        .from(agentVersion)
        .where(
          and(eq(agentVersion.id, info.agentVersionId), eq(agentVersion.tenantId, info.tenantId)),
        );
      // R3: a version's entries may be v3 workflows or v4 processes (AgentBundle).
      const workflows = (v?.bundle.workflows ?? []) as BundleWorkflow[];
      const wf = workflows.find((w) => w.slug === info.workflowSlug);
      if (!wf) return { ok: false, reason: `no workflow ${info.workflowSlug} in that version` };
      // v0.19 (ARCHITECTURE §10.15): the process's area owner, created the first time a process
      // in its area runs, pinned on the run so a replay is watched by the same version.
      const owned = v?.bundle
        ? await pinOwner(tx, info, v.bundle as AgentBundle, deps.platform)
        : null;
      const [client] = await tx
        .select({ timeZone: tenant.timezone })
        .from(tenant)
        .where(eq(tenant.id, info.tenantId));
      // DECISION: the run reads the client's language once, inside this durable step, so a replay
      // writes in the same language even if the client changed it meanwhile (plan §1.18).
      return {
        ok: true,
        workflow: wf.workflow,
        language: await tenantLocale(tx, info.tenantId),
        ...(client?.timeZone ? { timeZone: client.timeZone } : {}),
        resume: await resumeOf(tx, params, wf.workflow, deps.platform.tools.specs()),
        // v0.12 W2-B
        automations: await automationsOf(tx, info.tenantId, wf.workflow),
        // v0.13 W2-I; R6: the owner's settings and watch, from the version as pinned. v0.19:
        // with the area owner's say merged in (`runOwnerOf`).
        ...ownerSettingsOf(v?.bundle, owned),
        seats: seatsOfConfig(state?.config),
        ...(wf.workflow.schemaVersion === 5
          ? {
              pinnedSkills: ((v?.bundle as AgentBundle | undefined)?.definition.skills ?? []).map(
                (s) => s.skill,
              ),
              stepSkillAgents: await stepSkillAgentsOf(tx, info.tenantId, info.agentId),
            }
          : {}),
      };
    }),
  );

  const finish = async (given: RunResult) => {
    await runner.do("run:finish", async () => {
      // v0.26: how the run ended, as recorded (a run that can't go on on its draft fix fails).
      let result = given;
      let couldNotAnswer: { threadId: string; messageId: string } | null = null;
      // v0.26 (§10.26): the continuation on a draft fix, to start once this commits.
      let continued: RunParams | null = null;
      await withTenant(db, info.tenantId, async (tx) => {
        const [exists] = await tx.select({ id: run.id }).from(run).where(eq(run.id, info.id));
        if (!exists) return;
        // Audit 4.5: the events below are emitted only by the finish that ended the run, so a
        // finish step the engine runs again after it committed emits nothing twice.
        const ended = await finishRun(tx, {
          tenantId: info.tenantId,
          runId: info.id,
          status: result.status,
          ...(result.status === "succeeded"
            ? {}
            : {
                error: {
                  reason: result.reason ?? null,
                  nodeId: result.nodeId ?? null,
                  // v0.12 W1-E: what failed runs are grouped by (docs/plan.md §1.40).
                  ...(result.status === "failed"
                    ? {
                        key: result.errorKey ?? runErrorKey({ kind: "run" }, result.reason ?? null),
                      }
                    : {}),
                },
              }),
        });
        // v0.26 (§10.26, build stage 3): the run ended to go on on a draft fix that passed its
        // checks and its test: in this transaction, the continuation on the draft (every write
        // signed) and the operator's "make it permanent" item.
        if (ended && result.status === "cancelled" && result.continueOn) {
          const owner = loaded.ok ? loaded.owner?.name : undefined;
          const continueOn = result.continueOn;
          try {
            continued = await tx.transaction(
              async (sp) =>
                (
                  await finishOnDraft(sp, {
                    info,
                    continueOn,
                    ownerName: owner ?? "The area owner",
                  })
                ).params,
            );
          } catch (error) {
            // DECISION: a run that can't go on on its draft (the agent was paused while the
            // draft was tested, say) ends failed at its step, saying why, as it would have
            // without the fix; the draft stays a draft and no item asks to make it permanent.
            reportHandled("going on on a draft fix failed", error, { client: info.tenantId });
            const why = `it couldn't go on on the draft fix: ${error instanceof Error ? error.message : String(error)}`;
            result = {
              status: "failed",
              reason: why.slice(0, 1000),
              ...(result.nodeId ? { nodeId: result.nodeId } : {}),
              errorKey: runErrorKey({ kind: "run" }, why),
              ...(result.diagnosis ? { diagnosis: result.diagnosis } : {}),
            };
            await tx
              .update(run)
              .set({
                status: "failed",
                error: {
                  reason: result.reason ?? null,
                  nodeId: result.nodeId ?? null,
                  key: result.errorKey ?? null,
                },
              })
              .where(and(eq(run.id, info.id), eq(run.tenantId, info.tenantId)));
          }
        }
        // Wave 6: queued for a person's audit by the client's rule, as it finishes (live only).
        await queueFinishedRun(tx, info);
        // `run.failed` (docs/plan.md §1.28), in the transaction that records the failure, so it
        // exists exactly when the run is failed. A test run emits nothing (ARCHITECTURE §10.4).
        if (ended && result.status === "failed") {
          const row = await emit(
            tx,
            {
              tenantId: info.tenantId,
              type: "run.failed",
              subjectType: "run",
              subjectId: info.id,
              payload: {
                runId: info.id,
                agentId: info.agentId,
                agentVersionId: info.agentVersionId,
                workflowSlug: info.workflowSlug,
                stepId: result.nodeId ?? null,
                error: (result.reason ?? "failed").slice(0, 1000),
                // v0.13 W2-I: the agent's diagnosis, when it reviewed the failure.
                ...(result.diagnosis ? { diagnosis: result.diagnosis.slice(0, 2000) } : {}),
              },
            },
            { registry: deps.platform.events, testRun: info.mode === "test" },
          );
          if (row) emitted.push(row);
          // S2.1: Sloan's conversation gets a fixed "couldn't answer" message, never a wait.
          const fallback = await postCouldNotAnswer(tx, info, { registry: deps.platform.events });
          if (fallback?.event) emitted.push(fallback.event);
          if (fallback) couldNotAnswer = fallback;
        }
        // v0.12 W2-E: `run.succeeded`, with what the workflow hands off, in the same transaction
        // (docs/plan.md §1.48). Live runs only: a test run starts nothing (ARCHITECTURE §10.4).
        if (ended && result.status === "succeeded" && info.mode === "live" && loaded.ok) {
          const row = await emit(
            tx,
            {
              tenantId: info.tenantId,
              type: RUN_SUCCEEDED_EVENT,
              subjectType: "run",
              subjectId: info.id,
              payload: await runSucceededPayload(tx, params, result.passedOn),
            },
            { registry: deps.platform.events },
          );
          if (row) emitted.push(row);
        }
      });
      // Best effort: whatever this misses (or a replay lost), the cron sweep dispatches.
      if (deps.instances && emitted.length > 0) {
        await dispatchEvents({ db, instances: deps.instances }, emitted.splice(0));
      }
      // v0.26: the continuation on the draft starts (a start that fails, the reconciler makes);
      // a draft's own test run tells the run waiting for it that it ended.
      const startOnDraft: RunParams | null = continued;
      if (startOnDraft && deps.instances) {
        await deps.instances
          .start(startOnDraft)
          .catch((error) =>
            reportHandled("starting a run on a draft fix failed", error, { client: info.tenantId }),
          );
      }
      await tellFlowFixWaiter(deps.instances, params.trigger, info.id, result.status);
      // v0.25 (§10.26, build stage 4): a run the owner's call started tells the run that called it.
      await tellOwnerCaller(deps.instances, params.trigger, info.id, result.status);
      // Hand off and wait (2026-12-01): a run a waiting hand-off started tells the run that waits.
      await tellHandoffWaiter(deps.instances, params.trigger, info.id);
      // S2.1, §1.150: a person who wrote by email or text hears it that way too (best effort).
      if (couldNotAnswer && deps.notify) {
        await deliverSloanAnswer(
          sloanAnswerDeps(deps, deps.notify),
          info.tenantId,
          couldNotAnswer,
        ).catch((error) =>
          reportHandled("sending Sloan's fallback failed", error, { client: info.tenantId }),
        );
      }
      return null;
    });
    // DECISION: usage is rolled up in its own step once the run's end is committed, so the run page
    // shows Done as soon as the run is done, not after every day it touched is recomputed in the
    // same transaction. A rollup that fails retries alone; the hourly sweep covers it too.
    await runner.do("run:usage", async () => {
      await withTenant(db, info.tenantId, async (tx) => {
        // Every day the run touched: one that waited overnight added to more than today.
        await rollupUsageForRun(tx, { tenantId: info.tenantId, runId: info.id });
      });
      return null;
    });
  };

  if (!loaded.ok && loaded.cancelled) return { status: "cancelled", reason: "cancelled" };
  if (!loaded.ok) {
    const result: RunResult = { status: "failed", reason: loaded.reason };
    await finish(result);
    return result;
  }

  const runtime = runtimeFor(forClient(deps, info.tenantId), {
    collect: emitted,
    testRun: info.mode === "test",
    run: { id: info.id, agentId: info.agentId },
  });
  // R6: the history the owner's watch compares a total with, read once (v4 processes only, so a
  // v3 run has exactly the durable steps it had).
  const history = loaded.watch
    ? await runner.do("run:owner-history", () =>
        ownerHistory(dbOversightStore(db), info.tenantId, {
          agentId: info.agentId,
          workflowSlug: info.workflowSlug,
        }),
      )
    : null;
  info.language = loaded.language;
  if (loaded.timeZone) info.timeZone = loaded.timeZone;
  const ctx: ExecutorContext = {
    run: info,
    agent: agentPort(
      runtime,
      reachPort({ db, runtime, ...(deps.instances ? { instances: deps.instances } : {}) }),
      { db },
      // P-4: conversations (docs/plan.md §1.66)
      conversePort({ db, runtime, ...(deps.instances ? { instances: deps.instances } : {}) }),
      // §1.121: forms, "Request info": its link goes out as a reach-out.
      formsPort(
        {
          db,
          runtime,
          ...(deps.instances ? { instances: deps.instances } : {}),
          ...(deps.forms ? { links: deps.forms } : {}),
        },
        reachPort({ db, runtime, ...(deps.instances ? { instances: deps.instances } : {}) }),
      ),
    ),
    inbox: dbInboxPort(db, info),
    // R3: v4 notices and deadlines' `tell` read who is who in the database.
    notify: threadNotifyPort(runtime, db, deps.notify),
    // docs/plan.md §1.188: each finished step keeps what it was about, as the client would see it.
    log: dbStepLog(db, info, {
      tools: subjectTools(deps.platform),
      visible: clientShowsNode(loaded.workflow),
    }),
    catalog: {
      skills: Object.fromEntries(deps.platform.catalog.list().map((s) => [s.id, s])),
      tools: deps.platform.tools.specs(),
    },
    stepConfig: {
      retries: { ...STEP_CONFIG.retries },
      timeout: STEP_CONFIG.timeout,
    },
    ...(loaded.resume ? { resume: loaded.resume } : {}),
    // Setup-plan §4.1
    ...(loaded.seats ? { seats: loaded.seats } : {}),
    // A test of some of the steps (docs/plan.md §1.185): a test run's only, whatever the row says.
    ...(params.range && params.mode === "test" ? { range: params.range } : {}),
    // v0.12 W2-B
    ...(loaded.automations ? { automations: loaded.automations } : {}),
    // v0.13 W2-I: run oversight; the executor asks only for steps whose failures are reviewed.
    // R6: the agent's owner, with its watch on a v4 process.
    oversight: {
      port: oversightPort(runtime, db, info, loaded.oversight, loaded.owner, () =>
        withTenant(db, info.tenantId, (tx) => ownerCallables(tx, info, params.trigger)),
      ),
      settings: loaded.oversight,
      ...(history ? { watch: { history } } : {}),
    },
    // Supervisor audit (2026-12-06): the run's conclusion as it ends (the outcome check, and
    // the content review while the agent is in hyper care).
    conclusion: conclusionPort(runtime, db, info, loaded.oversight, loaded.owner),
    // Wave 6: the owner's check on every attempt at a v4 step, recorded (none for a v3 run).
    ownerChecks: dbOwnerCheckLog(db, info),
    // R4: deadlines on business hours and away dates, as stored.
    hours: { hoursFor: hoursFor(db) },
    // R7: conversation steps, through P-4's service.
    conversation: conversationRunner({
      engine: conversationEngine({
        db,
        runtime,
        ...(deps.instances ? { instances: deps.instances } : {}),
        ...(deps.now ? { now: deps.now } : {}),
      }),
      runtime,
    }),
    // Collect reports (owner, 2026-11-24): what a report's owner sent, checked in code.
    collect: collectChecks({
      db,
      content: deps.documents?.content,
      domain: deps.forwardingDomain,
    }),
    // R3: AI reviewers, one model call each.
    confer: { ai: (req) => conferAi(runtime, req) },
    // M61: the agent choosing a path or judging a repeat's pass, on its owner's settings.
    choice: choicePort(runtime, db, info, loaded.oversight),
    // Hand off (owner, 2026-11-11): other agents' runs started at a step, and this run's own start.
    handoff: handoffPort({ db, instances: deps.instances }, params),
    // v0.25 (§10.26, build stage 4): the owner's call of another of the client's processes,
    // through the hand-off path (a test run starts nothing: the executor records it).
    ownerCall: ownerCallPort({ db, instances: deps.instances }, params),
    // The step model (stream F): a step written in the step runs the version its agent version pins.
    ...(loaded.pinnedSkills
      ? {
          stepSkill: (stepId: string) =>
            pinnedStepSkill(
              loaded.pinnedSkills ?? [],
              loaded.stepSkillAgents ?? [info.agentId],
              stepId,
            ),
        }
      : {}),
    // The step model §7: Match steps on every area's profiles, on the client's guarded transport.
    match: runMatchPort({
      db,
      transport: runtime.transport ?? null,
      runtime,
      info,
      catchUp: feedCatchUp(deps),
    }),
    ...handoffStart(params),
    // v0.26 (§10.26, build stage 3): the owner may draft a fix to the flow and finish the run on
    // it; never from a draft's own test run, nor from a run already going on on a draft.
    ...(deps.flowLock ||
    readFlowFixTest(params.trigger) ||
    readContinuation(params.trigger)?.reason === "draft"
      ? {}
      : {
          flowFix: flowFixPort(
            {
              db,
              platform: deps.platform,
              runtime,
              instances: deps.instances,
              ...(deps.now ? { now: deps.now } : {}),
            },
            info,
            loaded.owner,
          ),
        }),
  };

  let result: RunResult;
  try {
    // v0.12 W1-H: each step's events are dispatched right after it (ARCHITECTURE §8).
    const stepRunner = dispatchingRunner(
      runner,
      deps.instances ? { db, instances: deps.instances } : null,
      emitted,
    );
    result = await executeWorkflow(stepRunner, ctx, loaded.workflow, params.payload);
  } catch (error) {
    await finish({
      status: "failed",
      reason: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
  await finish(result);
  return result;
}

// R6 (docs/plan.md §1.86): the agent's owner, from the version as pinned.
/**
 * The owner's settings (`processes.ownerOfBundle`) and whether it watches every step's result.
 * For a v3 bundle the settings are exactly its stored `definition.oversight` (absent: off) and
 * there is no watch, so a stored agent is overseen as it was.
 */
// DECISION (R6): read from the pinned version inside the run's load step, so a replay oversees with
// the same settings; the watch's history is a durable step of its own, for v4 runs only.
function ownerSettingsOf(
  bundle: unknown,
  pinned: PinnedAreaOwner | null,
): { oversight?: OversightSettings; watch?: boolean; owner?: RunAreaOwner } {
  if (!bundle) return {};
  const owner = runOwnerOf(bundle as AgentBundle, pinned ?? undefined);
  return {
    ...(owner.settings ? { oversight: owner.settings } : {}),
    ...(owner.watch ? { watch: true } : {}),
    ...(owner.area ? { owner: owner.area } : {}),
  };
}

/**
 * v0.19: the run's area owner. Its area is the agent row's, else the bundle's declared one, else
 * its skills' one area pack, else `general`; the owner is created if the client has none yet, and
 * its live version is written on the run row.
 */
async function pinOwner(
  tx: Tx,
  info: RunInfo,
  bundle: AgentBundle,
  platform: Pick<Platform, "catalog" | "tools">,
): Promise<PinnedAreaOwner> {
  const area = await areaOfAgent(
    tx,
    info.tenantId,
    info.agentId,
    bundle.definition,
    (id) => platform.catalog.get(id),
    bundleActionAreas(bundle, platform.tools),
  );
  const owner = await ensureAreaOwner(tx, info.tenantId, area);
  await tx
    .update(run)
    .set({ ownerVersionId: owner.versionId })
    .where(and(eq(run.id, info.id), eq(run.tenantId, info.tenantId)));
  return owner;
}

// ── v0.12 W2-E: what a successful run hands off (ARCHITECTURE §10.8; docs/plan.md §1.48) ───────

/**
 * `run.succeeded`'s payload: what the End that ended the run passed on (a `pass_on` output, at most
 * `HANDOFF_OUTPUT_MAX_BYTES`, else left out and flagged), and the depth: the run's own handoff
 * depth + 1.
 */
async function runSucceededPayload(
  tx: Tx,
  params: RunParams,
  // What the End that ended the run passed on (`RunResult.passedOn`).
  passedOn?: { output: unknown; sources: string[] },
): Promise<RunSucceededPayload> {
  const [a] = await tx
    .select({ slug: agent.slug })
    .from(agent)
    .where(and(eq(agent.id, params.agentId), eq(agent.tenantId, params.tenantId)));
  const depth = (params.trigger.type === "handoff" ? params.trigger.depth : 0) + 1;
  let output: unknown = null;
  let outputTooLarge = false;
  let sources: string[] = [];
  if (passedOn) {
    // DECISION (step model): at most HANDOFF_OUTPUT_MAX_BYTES (else left out, flagged) and only record ids among the
    // sources, at most `HANDOFF_SOURCES_MAX`.
    output = passedOn.output ?? null;
    if (
      new TextEncoder().encode(JSON.stringify(output) ?? "null").length > HANDOFF_OUTPUT_MAX_BYTES
    ) {
      output = null;
      outputTooLarge = true;
    }
    sources = passedOn.sources.filter((s) => isUuid(s)).slice(0, HANDOFF_SOURCES_MAX);
  }
  return {
    runId: params.runId,
    agentId: params.agentId,
    agentSlug: a?.slug ?? "",
    agentVersionId: params.agentVersionId,
    workflowSlug: params.workflowSlug,
    output,
    ...(outputTooLarge ? { outputTooLarge } : {}),
    sources,
    depth,
  };
}

// ── v0.12 W1-E: retry from the failed step (ARCHITECTURE §10.10; docs/plan.md §1.40) ──────────

/**
 * What a retry reuses: the run retried's rows of the top-level steps before `resumeFrom` that
 * succeeded (or were skipped), with their outputs. Read once, inside the run's load step, so a
 * replay of the instance reuses the same outputs. Wave 5 review: also a step that failed and the
 * run carried on past (`onError: continue`), never run again, and each reused step's whole record
 * (`reusedStepOf`: outcome, approval, confer, quick answer, counts, error) from the run's rows and
 * inbox items, so a later `if` routes as it did in the run retried.
 */
async function resumeOf(
  tx: Tx,
  params: RunParams,
  workflow: StoredWorkflow,
  tools: Parameters<typeof catalogKindOf>[0],
): Promise<RunResume | null> {
  if (!params.retryOf || !params.resumeFrom) return null;
  const index = workflow.steps.findIndex((s) => s.id === params.resumeFrom);
  // §10.26 (v0.26): the help a continuation hands its first step again, kept on its trigger.
  const continued = readContinuation(params.trigger);
  const help = continued?.help ? { help: continued.help } : {};
  if (index < 0) return null;
  // From the first step there is nothing to reuse: a resume only for the help it carries.
  if (index === 0) {
    return continued?.help
      ? { from: params.resumeFrom, of: shortRunId(params.retryOf), reused: {}, ...help }
      : null;
  }
  const before = workflow.steps.slice(0, index);
  const rows = await tx
    .select({
      nodeId: stepRun.nodeId,
      nodeType: stepRun.nodeType,
      status: stepRun.status,
      input: stepRun.input,
      output: stepRun.output,
    })
    .from(stepRun)
    .where(and(eq(stepRun.runId, params.retryOf), eq(stepRun.tenantId, params.tenantId)))
    // In the order they ran: the last stop inside a stopped process is the one that ended it.
    .orderBy(asc(stepRun.startedAt), asc(stepRun.id));
  const items = (
    await tx
      .select()
      .from(inboxItem)
      .where(and(eq(inboxItem.runId, params.retryOf), eq(inboxItem.tenantId, params.tenantId)))
  ).map((i) => ({
    id: i.id,
    kind: i.kind,
    status: i.status,
    payload: isPlainObject(i.payload) ? (i.payload as Record<string, unknown>) : {},
    resolution: i.resolution,
    resolvedBy: i.resolvedBy,
    resolvedAt: i.resolvedAt?.toISOString() ?? null,
    createdAt: i.createdAt.toISOString(),
  }));
  const reused: RunResume["reused"] = {};
  for (const step of before) {
    const row = rows.find((r) => r.nodeId === step.id);
    if (!row) continue;
    const found = reusedStepOf(storedStepLike(step, catalogKindOf(tools)), row, rows, items);
    if (found) reused[step.id] = found;
  }
  return { from: params.resumeFrom, of: shortRunId(params.retryOf), reused, ...help };
}

/**
 * What a retry reads of a v5 step to rebuild its record: the engine step kind it ran as (a Do step
 * runs on one: an action as a read or a write, rules or AI as a skill, a person's question as a
 * person step, and so on), its error rule, its approval and its quick answers.
 */
function storedStepLike(
  step: steps.Step,
  kindOf: (action: string) => steps.ActionKind | undefined,
): StoredStepLike {
  const own = {
    ...(step.onError ? { onError: step.onError } : {}),
    ...(step.checks?.approval ? { checks: { approval: { mode: step.checks.approval.mode } } } : {}),
  };
  switch (step.kind) {
    case "do": {
      const engine = steps.doEngine(step, kindOf).engine;
      const kind =
        engine === "rules" || engine === "ai" || engine === "match"
          ? "skill"
          : engine === "tell"
            ? "notify"
            : engine === "contact"
              ? "conversation"
              : engine === "automation"
                ? "process"
                : engine;
      return {
        kind,
        ...own,
        ...(step.person?.choices ? { choices: step.person.choices } : {}),
      };
    }
    case "loop":
      return { kind: "skill", ...own };
    case "fork":
      return { kind: "if", ...own };
    case "end":
      return { kind: "stop", ...own };
    default:
      return { kind: step.kind, ...own };
  }
}

/** The step model: the automations a v5 workflow's Do steps use, by their pinned refs. */
function stepModelAutomationRefs(workflow: steps.Workflow): string[] {
  const out: string[] = [];
  steps.eachStep(workflow.steps, ({ step }) => {
    if (step.kind === "do" && step.uses?.type === "automation") out.push(step.uses.automation);
  });
  return [...new Set(out)];
}

/**
 * The step skill an agent version pins for one of its steps written in the step (stream F): the
 * entry of its `definition.skills` that is `custom:step-<agent id>-<step id>@N`, with its version.
 * `agentIds` is the agent and the template it was forked from, its own first: a fork and a
 * template's test copy start from the template's bundle, whose pins name the template's step
 * skills (shared, and a pinned version never changes), until a save of the copy stores its own.
 * Never resolved by convention without the pin: an unpinned or unversioned entry is none, and the
 * step fails saying so.
 */
export function pinnedStepSkill(
  pinned: readonly string[],
  agentIds: string | readonly string[],
  stepId: string,
): string | undefined {
  for (const agentId of typeof agentIds === "string" ? [agentIds] : agentIds) {
    const own = stepSkillRef(agentId, stepId);
    const found = pinned.find((ref) => {
      const { id, version } = parseSkillRef(ref);
      return id === own && version !== null;
    });
    if (found) return found;
  }
  return undefined;
}

/** The agent and the template it was forked from, whose step skills its pins may name. */
async function stepSkillAgentsOf(tx: Tx, tenantId: string, agentId: string): Promise<string[]> {
  const [row] = await tx
    .select({ templateId: agent.templateId })
    .from(agent)
    .where(and(eq(agent.id, agentId), eq(agent.tenantId, tenantId)));
  return row?.templateId ? [agentId, row.templateId] : [agentId];
}
