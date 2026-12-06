import { z } from "zod";
// P-4
import { DecisionDraft } from "../build/build";
import { ConverseOpsView, ConversePortalView } from "../converse";
import { DESK_ITEM_FIELDS } from "../desk/item";
import { Locale } from "../i18n/locale";
import { isUuid } from "../ids";
// §1.116: the phone app
import { DeviceSignature, ItemFingerprint } from "../mobile/mobile";
import { DecimalString } from "../money";
import { OwnerCheckView } from "../oversight/check";
import { OwnerThread } from "../oversight/thread";
// Wave 6: the run audit (the owner's check on every step, the audit queue, the export)
import { OwnerArea } from "../owners/areas";
import { STEP_KINDS } from "../process/schema";
import { THINKING_STATES } from "../process/thinking";
import { MayReach, TEST_PEOPLE_MAX, TestPersonPick } from "../reach/made-up";
import { ROLES, Role } from "../roles";
import { JsonSchema, Slug } from "../schemas/common";
import { ConnectorAuth } from "../schemas/connector";
import { EntityPermissions, PermissionEntity, PermissionLevel } from "../schemas/permissions";
import { REPORT_TEMPLATE_MAX_BYTES, ReportTemplate } from "../schemas/report-template";
import { SkillBrowse, SkillDefinition, SkillMethod } from "../schemas/skill";
import { ToolInputVariants, ToolSpec } from "../schemas/tool";
import { ToolDisplay } from "../schemas/tool-display";
import { MatchProfile } from "../steps/match-profile";
import { Fields as StepFields } from "../steps/schema";
import { IanaTimeZone } from "../timezone";
// P-8: US texting registration
import { a2pRoutes } from "./a2p";
import { accessRoutes } from "./access";
// v0.12 W2-D: Sloan, the account agent
import { accountRoutes } from "./account";
import { approverRuleRoutes } from "./approver-rules";
// v0.12 W2-B: automations
import { automationRoutes, BuilderAutomation } from "./automations";
// docs/plan.md §1.124.4: back office work (Reggie and Autopilot)
import { autopilotRoutes } from "./autopilot";
// v0.12 bankfeed
import { bankfeedRoutes, LinkStartView } from "./bankfeed";
import { billingRoutes } from "./billing";
// §1.216: books health
import { booksHealthRoutes } from "./books-health";
import { browserRoutes } from "./browser";
import { browserScriptRoutes } from "./browser-scripts";
// docs/plan.md §1.108: builds
import { buildRoutes } from "./build";
// v0.12 W3-A: the Builder as a conversation
import { builderRoutes, DraftFiles } from "./builder";
import { callRoutes } from "./calls";
// docs/plan.md §1.149: onboarding v1
// v0.12 W2-G: KPIs and the client view, credits running out, the client's audit export
import { clientViewRoutes } from "./client-view";
// Collect reports (owner, 2026-11-24)
import { collectRoutes } from "./collect";
// v0.12 W2-F: the command center, search and plain-words questions
import { commandCenterRoutes } from "./command-center";
import { complianceRoutes } from "./compliance";
// v0.12 W2-A: the connectors catalog
import { connectorRoutes } from "./connectors";
import { defineRoute } from "./contract";
// v0.14 capture: WhatsApp conversations and their capture
import { conversationRoutes } from "./conversations";
// docs/plan.md §1.124: back office work (Sales)
import { dealRoutes } from "./deals";
import { deskRoutes } from "./desk";
import { directoryRoutes } from "./directory";
import { DocumentDetail, DocumentSummary } from "./documents";
// §1.114: Excel's picking.
import { excelRoutes } from "./excel";
import { exportRoutes } from "./exports";
import { feedbackRoutes } from "./feedback";
// v0.14 W4-E: Google Chat
// docs/plan.md §1.121: forms, "Request info"
import { formRoutes } from "./forms";
import { gchatRoutes } from "./gchat";
// v0.12 W1-A: go-live stages and client controls
import { gettingStartedRoutes } from "./getting-started";
// v0.14 W4-D: Google Sheets' picking
import { gsheetsRoutes } from "./gsheets";
// R4: business hours, person hours and channels
import { hoursRoutes } from "./hours";
// §1.213: file and email intake's report profiles.
import { intakeReportRoutes } from "./intake-reports";
import { knowledgeRoutes } from "./knowledge";
import { languageRoutes, SessionLanguage } from "./language";
import { ledgerRoutes } from "./ledger";
// R8: the Library's banks
import { libraryRoutes } from "./library";
import { GoLive, lifecycleRoutes } from "./lifecycle";
import { lockdownRoutes } from "./lockdown";
import { matchRuleRoutes } from "./match-rules";
import { messagingRoutes } from "./messaging";
// §1.116: the phone app
import { mobileRoutes } from "./mobile";
import { modelRoutes } from "./models";
// v0.12 W1-B: notifications, the Table and the Weekly Table
import { notifyRoutes } from "./notify";
import { ExternalApprover, InviteBody, InviteResult, onboardingRoutes } from "./onboarding";
import { operatorRoutes } from "./operators";
// v0.13 W2-I: run oversight
import { OversightDecisionView, oversightRoutes } from "./oversight";
import { ownerRoutes, RunOwnerView } from "./owners";
import { packRoutes } from "./packs";
// v0.12 W1-G: people (autonomy).
import { peopleRoutes, voiceSampleRoutes } from "./people";
import { phoneApprovalRoutes } from "./phone-approval";
import { promptPreviewRoutes } from "./prompt-preview";
import { qboRoutes } from "./qbo";
import { reachRoutes } from "./reach";
// §1.164: the builder's sample-file check for a Read table step.
import { readTableRoutes } from "./read-table";
import { recordTypeRoutes } from "./record-types";
import { recordRoutes } from "./records";
import { reggieRoutes } from "./reggie";
import { requestRoutes } from "./requests";
// Reshape data (2026-11-11): the builder's proposal and samples for a Reshape step.
import { reshapeRoutes } from "./reshape";
import { RunAuditState, runAuditRoutes } from "./run-audit";
// R8: the timeline's check fields
import { OUTCOME_WORDS, TimelineChecks } from "./run-checks";
import { ModelCallBody, OpsModelCall, runControlRoutes } from "./run-controls";
// UI cleanup (stream A)
import { RunWait } from "./run-state";
import { RunSubject } from "./run-subject";
import {
  OpsRunsQuery,
  PortalRunsQuery,
  RunAboutName,
  RunErrorGroup,
  RunStatusSchema,
  RunsPerDay,
} from "./runs-filter";
import { sampleCompanyRoutes } from "./sample-company";
import { sandboxRoutes } from "./sandbox";
import { secondFactorRoutes } from "./second-factor";
// docs/test-data-plan.md: test data on staging
import { seedingRoutes } from "./seeding";
// The skill model (owner, 2026-11-10)
import {
  SkillKindSchema,
  SkillModelFacts,
  StepModelFacts,
  skillModelRoutes,
  TimelineWrite,
} from "./skill-model";
// v0.14 W4-C: the Slack channel picker
import { slackRoutes } from "./slack";
// §1.150
import { sloanReachRoutes } from "./sloan-reach";
// P-6
import { SteppedIn, stepInRoutes } from "./step-in";
import { PortalHealth, supervisorRoutes } from "./supervisor";
import { tableRoutes } from "./table";
// §1.114: Microsoft Teams (the bot's endpoint and the channels card).
import { teamsRoutes } from "./teams";
// v0.12 W2-C: the test bench
import { testbenchRoutes } from "./testbench";
import { textSignupRoutes } from "./text-signup";
// v0.12 W1-C: threads, the lead and `/commands`
import { PortalLead, threadRoutes } from "./threads";
import { todoRoutes } from "./todos";
// v0.12 W2-E: the triggers list
// P-7: message translation
import { translationRoutes } from "./translation";
import { triggerRoutes } from "./triggers";
// R5: take back a change that went ahead before a late no
import { undoRoutes } from "./undo";
import { AgentRunsNow, DayRuns, usageRoutes } from "./usage";
import { voiceRoutes } from "./voice";
// v0.14 W4-A: WhatsApp through Meta
import { whatsappMetaRoutes } from "./whatsapp-meta";
import { workRoutes } from "./work";
// v0.14 W4-B
import { zohoRoutes } from "./zoho";

export const HealthResponse = z.object({ ok: z.literal(true) });

/**
 * Readiness (`/api/ready`): the Worker reaches its database, and which commit is deployed. A 503
 * when the database check fails. Nothing else: no error text, host or version beyond the commit.
 */
export const ReadyResponse = z.object({
  ok: z.boolean(),
  db: z.enum(["ok", "unavailable"]),
  /** The deployed commit (deploy.yml's `DEPLOYED_SHA`); null where it is not set (local, tests). */
  sha: z
    .string()
    .regex(/^[0-9a-f]{7,40}$/)
    .nullable(),
});

/** The session without its language (what packages/auth knows on its own). */
export const SessionBase = z.object({
  user: z.object({ id: z.string(), email: z.string(), name: z.string().nullable() }),
  /** True when the user is an operator (back office). */
  operator: z.boolean(),
  /** The clients this session may act in, with the user's role in each. */
  tenants: z.array(z.object({ id: z.string(), name: z.string(), role: Role })),
  /** The client selected now: a portal session's one client, or the operator's switcher choice. */
  activeTenantId: z.string().nullable(),
});
export type SessionBase = z.infer<typeof SessionBase>;

export const SessionResponse = SessionBase.extend({
  /** The language the app reads in, and the choices behind it (docs/plan.md §1.18). */
  language: SessionLanguage,
  // v0.12 W1-C: the active client's lead, by name ("Message Ana"); null when none is set.
  lead: PortalLead.nullable().optional(),
  /**
   * §1.122: in the active client, the agents a client user is limited to (the portal shows only
   * them and their runs and items); null or absent for every agent.
   */
  assignedAgents: z.array(z.string()).nullable().optional(),
  /**
   * S5.3: the active client's time zone (`tenant.timezone`), so the portal greets and dates on the
   * client's day from its first draw; null or absent with no active client.
   */
  timezone: z.string().nullable().optional(),
  /**
   * docs/environments-plan.md §2: true where AGENT_FLOW_LOCK is on (production): the workflow chart
   * is read-only and the Builder, builds, Loops and shared skills are off. Absent: off.
   */
  flowLock: z.boolean().optional(),
});
export type SessionResponse = z.infer<typeof SessionResponse>;

// The foundation's routes (ARCHITECTURE §14). apps/api mounts every entry (it enforces roles and
// validates bodies and responses against these schemas); apps/web's typed client calls them.

// ── Building blocks ──────────────────────────────────────────────────────────────────────────────

export const ApiId = z.string().refine((v) => isUuid(v), "not an id");
const Timestamp = z.string();
const NullableTimestamp = z.string().nullable();
const IdParams = z.object({ id: ApiId });
const AgentVersionParams = z.object({ id: ApiId, vid: ApiId });
const SlugSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, "lowercase letters, digits and dashes")
  .max(64);
const Note = z.string().max(2000);
/** Lists of agents leave discarded drafts out unless asked. */
const IncludeDiscarded = z.object({ include: z.enum(["discarded"]).optional() });

/** A matrix edit: verbs left out keep their level. */
export const MatrixEdit = z.strictObject({
  read: PermissionLevel.optional(),
  create: PermissionLevel.optional(),
  update: PermissionLevel.optional(),
  delete: PermissionLevel.optional(),
  scope: z.unknown().optional(),
  // v0.12 W2-A: when sent, the matrix's entities, whole; left out, they are kept (docs/plan.md §1.44).
  entities: EntityPermissions.optional(),
});

export const ConnectionMatrix = z.object({
  read: PermissionLevel,
  create: PermissionLevel,
  update: PermissionLevel,
  delete: PermissionLevel,
  scope: z.unknown().optional(),
  // v0.12 W2-A: levels per entity (absent: every entity takes the verb's level).
  entities: EntityPermissions.optional(),
});

export const ValidationErrorSchema = z.object({
  stepId: z.string().nullable(),
  field: z.string(),
  message: z.string(),
  code: z.string(),
  workflow: z.string().optional(),
  /** The step model's own check (`steps.StepIssueCode`) when `code` is `step_model`. */
  stepCode: z.string().optional(),
});

// v0.12 W1-E: RunStatusSchema lives with RunFilter (./runs-filter.ts).
export const InboxStatusSchema = z.enum(["open", "resolved", "expired"]);
export const InboxKindSchema = z.enum([
  "approval",
  "review",
  "request",
  "extraction_review",
  "external_action",
  "change_request",
]);

/** Approve or reject an approval or a change; answer (or decline) a request. */
export const ResolveBody = z.strictObject({
  decision: z.enum(["approve", "reject"]).optional(),
  answer: z.unknown().optional(),
  note: Note.optional(),
  /** §1.116: signed on a registered phone with Face ID or a fingerprint (checked, then recorded). */
  deviceSignature: DeviceSignature.optional(),
  /**
   * Audit 3.4: the item as the person saw it (`itemFingerprint` of the item as the route's own
   * surface sends it: the portal's `PortalInboxItem`, the back office's `OpsInboxItem`). Both
   * resolves require it (the portal also takes a phone's signature, which carries one) and refuse
   * an answer to an item that changed since (409 `changed`).
   */
  fingerprint: ItemFingerprint.optional(),
});

// ── Back office shapes ───────────────────────────────────────────────────────────────────────────

export const ClientSummary = z.object({
  id: z.string(),
  name: z.string(),
  timezone: z.string(),
  createdAt: Timestamp,
  agents: z.number().int(),
  /** Open inbox items, for anyone (us or the client). */
  openInbox: z.number().int(),
  // UI cleanup (stream A): what the back office counts per client, from one source.
  /** Needs us at this client: the command center's escalations (`GET /api/ops/needs-us`). */
  needsUs: z.number().int().optional(),
  /** Its runs waiting for approval now (on anyone: the client or us). */
  waitingRuns: z.number().int().optional(),
  /** Its live runs started in the last 24 hours, and how many of them failed (full view only). */
  runs24h: z.object({ total: z.number().int(), failed: z.number().int() }).optional(),
  /** The Sandbox client (`tenant.settings.sandbox`): fixture data for building and test runs. */
  sandbox: z.boolean().optional(),
  /** §1.73: one of our own (`tenant.settings.internal`, Mezonas): the Marketing entry opens it. */
  internal: z.boolean().optional(),
  /** When the client was retired; set only on the retired list (`?retired=only`). */
  retiredAt: Timestamp.optional(),
});

export const AgentSummary = z.object({
  id: z.string(),
  tenantId: z.string().nullable(),
  kind: z.enum(["template", "client"]),
  slug: z.string(),
  name: z.string(),
  role: z.string().nullable(),
  templateId: z.string().nullable(),
  linked: z.boolean(),
  liveVersionId: z.string().nullable(),
  status: z.string(),
  runStatus: z.string().nullable(),
  serviceName: z.string().nullable(),
  serviceDescription: z.string().nullable(),
  bindings: z.record(z.string(), z.string()),
  approver: z.string().nullable(),
  /** A template's test copy in the Sandbox client: it only test-runs. */
  testCopy: z.boolean(),
  // UI cleanup (design pass): a client agent's go-live stage, so "live" is counted one way
  // (isLiveAgent); null for templates; optional so older answers still parse.
  stage: z.string().nullable().optional(),
  createdAt: Timestamp,
});
export type AgentSummary = z.infer<typeof AgentSummary>;

/**
 * A run's status and a key that changes whenever anything its back-office page shows changes (the
 * run, its steps, tool calls, model calls, writes, inbox items, conversations, oversight
 * decisions, owner's checks and audit), for polling: reload the run only when the key moves.
 */
export const OpsRunStatus = z.object({
  id: z.string(),
  status: z.string(),
  /** Whether the run waits on a person (as the runs list's `waiting` filter reads it). */
  waiting: z.boolean(),
  /** An opaque digest of what the run page shows; compare it, never parse it. */
  key: z.string(),
});
export type OpsRunStatus = z.infer<typeof OpsRunStatus>;

/**
 * UI cleanup (design pass): a client agent's work at a glance, for the client page's Overview: its
 * live runs in the last 7 days, how many wait for approval now, its last run, and its runs each day
 * (KPI_DAYS, UTC, oldest first).
 */
export const OpsAgentActivity = z.object({
  agentId: z.string(),
  runs7d: z.number().int(),
  waitingRuns: z.number().int(),
  lastRun: z
    .object({ id: z.string(), status: z.string(), at: Timestamp, waiting: z.boolean() })
    .nullable(),
  perDay: z.array(DayRuns),
  // §1.163: the next tick of its schedules (null: none in the next 8 days, or it isn't running);
  // optional so older answers still parse.
  /** When its schedule next starts a run, within the next 8 days. */
  nextRunAt: NullableTimestamp.optional(),
});
export type OpsAgentActivity = z.infer<typeof OpsAgentActivity>;

export const VersionSummary = z.object({
  id: z.string(),
  agentId: z.string(),
  version: z.number().int(),
  status: z.string(),
  bundleHash: z.string(),
  changeNote: z.string().nullable(),
  releaseNote: z.string().nullable(),
  authorType: z.string(),
  authorId: z.string().nullable(),
  parentVersionId: z.string().nullable(),
  basedOnTemplateVersionId: z.string().nullable(),
  mergedFromVersionIds: z.array(z.string()).nullable(),
  createdAt: Timestamp,
});
export type VersionSummary = z.infer<typeof VersionSummary>;

export const VersionDetail = VersionSummary.extend({ bundle: z.unknown() });
export type VersionDetail = z.infer<typeof VersionDetail>;

export const OpsConnection = z.object({
  id: z.string(),
  tenantId: z.string(),
  connector: z.string(),
  status: z.string(),
  externalAccountId: z.string().nullable(),
  config: z.record(z.string(), z.unknown()),
  permissions: ConnectionMatrix,
  lastSyncAt: NullableTimestamp,
  /**
   * Its last activity: the last sync, or for a built-in source (upload and email forwarding) the
   * last document that came through it. Absent where a route doesn't work it out.
   */
  lastActivityAt: NullableTimestamp.optional(),
  connectedBy: z.string().nullable(),
  createdAt: Timestamp,
  /**
   * Agent setup AS2: whether an agent can work in it, as activation counts it (connected, or
   * pending for a tool that needs no sign-in). The binding pickers offer only these. Absent where
   * a route doesn't work it out.
   */
  usable: z.boolean().optional(),
});

export const OpsRun = z.object({
  id: z.string(),
  tenantId: z.string(),
  agentId: z.string(),
  agentVersionId: z.string(),
  workflowSlug: z.string(),
  mode: z.enum(["live", "test"]),
  status: RunStatusSchema,
  trigger: z.record(z.string(), z.unknown()),
  costUsd: z.string(),
  error: z.unknown(),
  startedAt: NullableTimestamp,
  finishedAt: NullableTimestamp,
  createdAt: Timestamp,
  // UI cleanup (stream A): a run waiting on a person is "waiting for approval" whatever its stored
  // status; who it waits on and since when (null when it waits on nobody). Absent where a route
  // doesn't read it.
  waiting: RunWait.nullable().optional(),
  /** The workflow's name in the run's version (null when the version has no such workflow). */
  workflowName: z.string().nullable().optional(),
  /** A failed run: the name of the step it failed at, from the run's version. */
  errorStep: z.string().nullable().optional(),
  /** What the run is about, for its title: see RunSubject. */
  subject: RunSubject.optional(),
  /**
   * Who the message that started the run came from (the contact's name), for a run started by a
   * message or handed on from one; null when no person is known. Absent where a route doesn't
   * read it (staging feedback, 2026-12-04: runs titled by their trigger).
   */
  from: z.string().nullable().optional(),
  /**
   * How long the run has waited on people in all, in ms: its inbox items' spans joined (an open
   * one counts to now). "Took" is start to finish less this. Absent where a route doesn't read it.
   */
  waitedMs: z.number().int().nonnegative().optional(),
});

export const OpsStep = z.object({
  id: z.string(),
  nodeId: z.string(),
  nodeType: z.string(),
  skillRef: z.string().nullable(),
  status: z.string(),
  input: z.unknown(),
  output: z.unknown(),
  summary: z.string().nullable(),
  costUsd: z.string(),
  tokensIn: z.number().int(),
  tokensOut: z.number().int(),
  startedAt: NullableTimestamp,
  finishedAt: NullableTimestamp,
  // v0.13 W2-H: the models the step's calls ran on, from its model calls (ARCHITECTURE §10.11).
  /** Distinct, in the order first called; absent where the route doesn't read model calls. */
  models: z.array(z.string()).optional(),
  // P-4: a conversation step's transcript, with each turn's model and cost (§1.66).
  conversation: ConverseOpsView.optional(),
  // Wave 5 (§1.86 "Forks (wave 5)"): how the step ended (`outcomeOfStepRow`); absent for a check's
  // row, a step under way, or a kind with no outcome.
  outcome: z.enum(OUTCOME_WORDS).optional(),
  // Step panel (§1.95): how many times the step was tried (a retried step keeps its row).
  attempts: z.number().int().optional(),
});

export const OpsToolCall = z.object({
  id: z.string(),
  stepRunId: z.string(),
  tool: z.string(),
  input: z.unknown(),
  output: z.unknown(),
  status: z.string(),
  durationMs: z.number().int().nullable(),
  externalActionId: z.string().nullable(),
});

/**
 * How an external action reads on its card ("now / after this change"): the connector's name as
 * people know it ("QuickBooks") and the tool's display spec, when it declares one. The server adds
 * it from the tool registry, so items proposed before a tool declared one read the same.
 */
export const ChangeDisplayView = z.object({
  connectorName: z.string(),
  tool: ToolDisplay.nullable(),
  /**
   * Names for ids the change's before state leaves unnamed (`{ accounts: { "20": "Job
   * Materials" } }`, keyed like the display's `names` lists), found by the server in the
   * connection's synced records. Absent when there is nothing to add. The before state's own
   * names come first.
   */
  names: z.record(z.string(), z.record(z.string(), z.string())).optional(),
});
export type ChangeDisplayView = z.infer<typeof ChangeDisplayView>;

export const OpsAction = z.object({
  id: z.string(),
  tool: z.string(),
  display: ChangeDisplayView.nullable().optional(),
  connectionId: z.string(),
  stepRunId: z.string().nullable(),
  status: z.string(),
  input: z.unknown(),
  before: z.unknown(),
  result: z.unknown(),
  error: z.unknown(),
  inboxItemId: z.string().nullable(),
  approvedBy: z.string().nullable(),
  approvedAt: NullableTimestamp,
  executedAt: NullableTimestamp,
  // v0.12 W1-D: the signer's edit before signing; `input` stays the agent's (both show).
  editedInput: z.unknown().optional(),
  editedBy: z.string().nullable().optional(),
  editedAt: NullableTimestamp.optional(),
  /** Owner, 2026-11-30: the change in a sentence or two, written after it was made; null until then. */
  summary: z.string().nullable().optional(),
});

export const OpsInboxItem = z.object({
  id: z.string(),
  tenantId: z.string(),
  kind: InboxKindSchema,
  agentId: z.string().nullable(),
  runId: z.string().nullable(),
  subjectType: z.string().nullable(),
  subjectId: z.string().nullable(),
  assigneeRole: z.string().nullable(),
  assigneeUserId: z.string().nullable(),
  title: z.string(),
  payload: z.record(z.string(), z.unknown()),
  /** An external action's card: see ChangeDisplayView. */
  display: ChangeDisplayView.nullable().optional(),
  status: InboxStatusSchema,
  resolution: z.unknown(),
  resolvedBy: z.string().nullable(),
  dueAt: NullableTimestamp,
  createdAt: Timestamp,
  resolvedAt: NullableTimestamp,
  /**
   * Whether the signed-in operator may resolve the item: theirs (assigned or delegated to the
   * operator, or to them by name), or any item of the Sandbox client (docs/plan.md §1.5). The
   * server decides; the back office only reads it.
   */
  resolvableByOperator: z.boolean(),
  // v0.12 W1-D: the Desk's undo window, snooze and batch.
  ...DESK_ITEM_FIELDS,
  /** v0.25 (§10.26): the run's conversation with its owner, on each item that is part of it. */
  ownerThread: OwnerThread.optional(),
  /**
   * Owner, 2026-11-30: the item in a sentence or two (a change's, for its card), written after it
   * was made; null until then and for items no summary is made for. Display only: not part of
   * what a signer's fingerprint covers.
   */
  summary: z.string().nullable().optional(),
});

/** The client agent a run or inbox item belongs to, for the back office's lists (Track B). */
export const OpsAgentRef = z.object({
  id: z.string(),
  tenantId: z.string().nullable(),
  slug: z.string(),
  name: z.string(),
  serviceName: z.string().nullable(),
});
export type OpsAgentRef = z.infer<typeof OpsAgentRef>;

/** A registered connector as the back office offers it (Track B). */
export const OpsConnectorInfo = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  icon: z.string().nullable(),
  auth: z.string(),
  /**
   * Whether this deployment can connect it: an OAuth connector needs its client id and the state
   * secret; one needing no sign-in always can ("Not available yet" otherwise).
   */
  available: z.boolean(),
  tools: z.array(
    z.object({
      id: z.string(),
      description: z.string(),
      verb: z.string(),
      sideEffect: z.string(),
    }),
  ),
});

/** A connector id in a path. */
const ConnectorId = z.string().regex(/^[a-z0-9][a-z0-9_-]*$/);

/**
 * A provider's callback parameters as the callback page received them (code, state and the rest),
 * posted once in the session that started the sign-in: the portal's or the back office's.
 */
export const OAuthCallbackBody = z.strictObject({
  params: z.record(z.string(), z.string().max(4096)),
});

const AgentBody = z.strictObject({
  slug: SlugSchema,
  bundle: z.unknown(),
  name: z.string().min(1).max(200).optional(),
  changeNote: Note.optional(),
});

// ── Portal shapes (never bundles, instructions, prompts or cost) ─────────────────────────────────

export const ServiceSummary = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  status: z.string(),
  // QA round 1: its go-live stage and what it has going now, for its state in the sidebar.
  stage: z.string().nullable().optional(),
  runsNow: AgentRunsNow.optional(),
});
export type ServiceSummary = z.infer<typeof ServiceSummary>;

/**
 * Hand off (owner, 2026-11-11; docs/plan.md §1.96): a run another agent handed off, as its header
 * says it: "Handed off from AP bill clerk (run R-1a2b3c) · started at 5 · Itemize the invoice".
 * The agent's name as the client knows it, and the step's number and name; never a bundle.
 */
export const RunHandoffView = z.object({
  fromRunId: z.string(),
  fromAgent: z.string(),
  /** "5 · Itemize the invoice": where a hand-off step started it; null for a handoff trigger. */
  at: z.string().nullable(),
});
export type RunHandoffView = z.infer<typeof RunHandoffView>;

/** Hand off (2026-11-11): one of a client's agents as a hand-off step's target (`processes.HandoffAgent`). */
export const HandoffAgentView = z.object({
  slug: z.string(),
  name: z.string(),
  workflow: z.string().nullable(),
  steps: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      kind: z.enum(STEP_KINDS),
      input: JsonSchema.optional(),
      reads: z.array(z.string()),
      ids: z.array(z.string()),
    }),
  ),
  /** Hand off and wait (2026-12-01): its workflow's declared outputs' fields. */
  outputs: StepFields.optional(),
});

export const PortalRunSummary = z.object({
  id: z.string(),
  service: z.object({ id: z.string(), name: z.string() }),
  status: RunStatusSchema,
  startedAt: NullableTimestamp,
  finishedAt: NullableTimestamp,
  // QA round 1: the run waits on someone of the client now (its stored status stays running),
  // and how long it has waited on the client in all, kept out of its working time.
  waitingOnYou: z.boolean().optional(),
  waitedMs: z.number().int().nonnegative().optional(),
  /** What the run is about, for its title: see RunSubject. */
  subject: RunSubject.optional(),
  // Hand off (2026-11-11): the run that handed this one off (the run's own page only).
  handedOffFrom: RunHandoffView.optional(),
});

/** Record names by id, for the receipts a run's steps cite (never "Record ·3f9a1c"). */
export const SourceNames = z.record(z.string(), z.string());

// ── Wave 6: one run's trail as one file (docs/plan.md §1.86 "Run audit (wave 6)") ──────────────

export const RUN_EXPORT_FORMATS = ["html", "json"] as const;

export const RunExportQuery = z.object({
  /** `html` (printable, self-contained; prints to PDF) or `json` (the same data). */
  format: z.enum(RUN_EXPORT_FORMATS).default("html"),
  /** `1`: each AI call's full prompt and answer too (the operator ticks "include AI calls"). */
  modelCalls: z
    .union([z.boolean(), z.enum(["1", "0", "true", "false"])])
    .transform((v) => v === true || v === "1" || v === "true")
    .default(false),
});
export type RunExportQuery = z.infer<typeof RunExportQuery>;

/** The file the export route answers with (`Content-Disposition: attachment`), not JSON. */
export const RunExportFile = z.object({
  filename: z.string().min(1),
  contentType: z.enum(["text/html; charset=utf-8", "application/json; charset=utf-8"]),
  bytes: z.instanceof(Uint8Array),
});
export type RunExportFile = z.infer<typeof RunExportFile>;

/** An AI call in the export: its model, tokens and cost; the prompt and answer only when asked. */
export const RunExportModelCall = OpsModelCall.extend({
  body: ModelCallBody.nullable().optional(),
});

/** A step in the export: the run view's step with everything that happened at it. */
export const RunExportStep = OpsStep.extend({
  /** The step's name in the run's version, when found. */
  name: z.string().nullable(),
  /** Confer verdicts, approvals (who, when), no-answer outcomes, urgent notices, the route taken. */
  checks: TimelineChecks.nullable(),
  ownerChecks: z.array(OwnerCheckView),
  toolCalls: z.array(OpsToolCall),
  /** The writes it made or proposed: before state, approver, status. */
  actions: z.array(OpsAction),
  /** The inbox items it opened: approvals, questions, deadlines, escalations, notices. */
  inbox: z.array(OpsInboxItem),
  /** The owner's decisions on it, with notes and sources. */
  decisions: z.array(OversightDecisionView),
  modelCalls: z.array(RunExportModelCall),
});
export type RunExportStep = z.infer<typeof RunExportStep>;

/** The export's JSON: the run, every step in the order it ran, and the audit marks. */
export const RunExport = z.object({
  format: z.literal("mezonas.run-export"),
  formatVersion: z.literal(1),
  exportedAt: z.string(),
  exportedBy: z.object({ id: z.string(), email: z.string(), name: z.string().nullable() }),
  includesModelCalls: z.boolean(),
  client: z.object({ id: z.string(), name: z.string() }),
  agent: OpsAgentRef.nullable(),
  agentVersion: z.object({ id: z.string(), number: z.number().int().nullable() }),
  workflow: z.object({ slug: z.string(), name: z.string().nullable() }),
  run: OpsRun,
  steps: z.array(RunExportStep),
  /** What no step row names: the run's own inbox items, writes, decisions and AI calls. */
  unplaced: z.object({
    inbox: z.array(OpsInboxItem),
    actions: z.array(OpsAction),
    decisions: z.array(OversightDecisionView),
    modelCalls: z.array(RunExportModelCall),
  }),
  totals: z.object({
    costUsd: z.string(),
    tokensIn: z.number().int(),
    tokensOut: z.number().int(),
    modelCalls: z.number().int(),
  }),
  sourceNames: SourceNames,
  audit: RunAuditState,
});
export type RunExport = z.infer<typeof RunExport>;

export const TimelineStep = z.object({
  id: z.string(),
  /** Owner, 2026-11-30: the step's number as the chart shows it ("5 A1"), for its reference. */
  number: z.string().optional(),
  label: z.string(),
  status: z.string(),
  summary: z.string().nullable(),
  /** Record ids the step's output cites (`output.sources`), shown as links. */
  sources: z.array(z.string()),
  startedAt: NullableTimestamp,
  finishedAt: NullableTimestamp,
  // v0.13 W2-I: run oversight in the platform's words ("Corrected the vendor name and tried
  // again"), one line per decision, in the client's language; never the agent's note (§10.11).
  oversight: z.array(z.string()).optional(),
  // P-4: the client's side of a conversation step; never a prompt, a model or a cost (§1.66).
  conversation: ConversePortalView.optional(),
  // R8 (§1.86): what the step's checks did: a confer (its own step, never a model, prompt or
  // cost), the approvers and the mode, a step that went on or stopped with no answer, an urgent
  // notice's "Seen". The screen words them in the client's language.
  ...TimelineChecks.shape,
  // Skill model (2026-11-10), wave A: a write step reads "Saved" or "Changed in QuickBooks".
  write: TimelineWrite.optional(),
  // Hand off (2026-11-11): the run a hand-off step started, for its link.
  handoff: z.object({ runId: z.string() }).optional(),

  // Step panel (§1.95): what the client may read of the step's input and output (`clientStepData`:
  // never instructions, a prompt, a model or a cost); absent for a confer's row or when empty.
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  /** How many times the step was tried; more than one means it was retried. */
  attempts: z.number().int().optional(),
  /** The step asked an AI model (never which one, or its prompt or cost): "AI read this". */
  ai: z.literal(true).optional(),
  /**
   * Agent motion (docs/plan.md §1.106): while the step runs, the kind of thinking its loop shows
   * (`thinkingOf`); a picture only, never its skill or tool.
   */
  thinking: z.enum(THINKING_STATES).optional(),
});

export const PortalInboxItem = z.object({
  id: z.string(),
  kind: InboxKindSchema,
  title: z.string(),
  payload: z.record(z.string(), z.unknown()),
  /** An external action's card: see ChangeDisplayView. */
  display: ChangeDisplayView.nullable().optional(),
  status: InboxStatusSchema,
  runId: z.string().nullable(),
  dueAt: NullableTimestamp,
  createdAt: Timestamp,
  resolvedAt: NullableTimestamp,
  resolvedBy: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
  // v0.12 W1-D: the Desk's undo window, snooze and batch.
  ...DESK_ITEM_FIELDS,
  // UI-1b: the client agent that asks (its service name, as the sidebar shows it); null when no
  // agent does (a platform item). Never its bundle, instructions or cost (invariant 11).
  service: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
  // P-6: we stepped in, on the client's behalf, with the reason (docs/plan.md §1.68). The portal
  // names no person of ours: `resolvedBy.name` is then null and the screens say "Mezonas".
  steppedIn: SteppedIn.nullable().optional(),
  /**
   * v0.25 (§10.26): the run's conversation with its area owner, on each item that is part of it:
   * the items the person may see, in platform words only (never a note, prompt, model or cost).
   */
  ownerThread: OwnerThread.optional(),
  /** Owner, 2026-11-30: the item in a sentence or two; see OpsInboxItem's. */
  summary: z.string().nullable().optional(),
});

export const ToolAccessSchema = z.object({
  toolId: z.string(),
  description: z.string(),
  verb: z.string(),
  level: PermissionLevel,
  access: z.enum(["runs", "asks_first", "steps_may_skip_approval", "not_allowed"]),
  // v0.12 W2-A: the tool's entity; null when it has none or its input names it.
  entity: z.string().nullable().optional(),
});

/** One connection of a tool, as the portal shows it. */
export const PortalConnectionState = z.object({
  id: z.string(),
  status: z.string(),
  externalAccountId: z.string().nullable(),
  /**
   * The account's name in the tool (e.g. the QuickBooks company), or a mail account's address;
   * null when the tool gives neither (core connectionLabel).
   */
  accountName: z.string().nullable(),
  lastSyncAt: NullableTimestamp,
  /** The last sync, or for upload and forwarding the last document that came through. */
  lastActivityAt: NullableTimestamp.optional(),
  permissions: ConnectionMatrix,
  access: z.array(ToolAccessSchema),
  usedBy: z.array(z.object({ id: z.string(), name: z.string() })),
  /** The signed-in person connected it (a client user may then disconnect it). */
  connectedByYou: z.boolean().optional(),
});

export const PortalConnection = z.object({
  connector: z.string(),
  name: z.string(),
  description: z.string(),
  icon: z.string().nullable(),
  /** Whether the client can sign in to it from the portal yet. */
  available: z.boolean(),
  /** An API-key connector the client admin sets up with a form on the Access page. */
  credentialForm: z.boolean(),
  /**
   * Wave 3b: how it connects (its manifest's `auth`), so the portal says "you sign in" only for a
   * tool with a sign-in. Optional: an older Worker sends none.
   */
  auth: ConnectorAuth.optional(),
  /**
   * A person's own account (Gmail): a client user may connect it too, and disconnect it if they
   * connected it; other tools are the client admin's.
   */
  personal: z.boolean().optional(),
  // v0.12 W2-A: the record types the connector declares, for the entity rows of the matrix.
  permissionEntities: z.array(PermissionEntity).optional(),
  connection: PortalConnectionState.nullable(),
  /** B-5 (docs/plan.md §1.79): a tool the client may connect several times (a second bank). */
  multiple: z.boolean().optional(),
  /** B-5: its other connections, oldest first, after `connection`. */
  others: z.array(PortalConnectionState).optional(),
});

/**
 * B-5: for a tool a client may connect several times, which one a sign-in is for: another one
 * (`add=1`), or one signed in again (`connection=<id>`). Neither: the client's one, as before.
 */
export const PortalAuthorizeQuery = z.object({
  add: z.literal("1").optional(),
  connection: z.uuid().optional(),
});

/** The Gmail test email's body: empty. The recipient is never an input. */
export const GmailTestSendBody = z.strictObject({});

/** A webhook connection as its client admin sees it: hook URLs carry their secret tokens. */
export const PortalWebhookSetup = z.object({
  hooks: z.array(
    z.object({ id: z.string(), name: z.string(), url: z.string(), createdAt: Timestamp }),
  ),
  outbound: z
    .object({
      /** The URL as saved, shown back to the client who pasted it. */
      url: z.string(),
      host: z.string(),
      /** Receivers may check `x-mezonas-signature` with it. */
      signingSecret: z.string(),
      setAt: z.string().nullable(),
    })
    .nullable(),
});

/** What a delivery to an inbound hook gets back. */
export const InboundHookResponse = z.object({
  status: z.enum(["accepted", "duplicate"]),
  id: z.string(),
});

// ── Documents, uploads and forwarding (stream D, docs/plan.md §1.6) ─────────────────────────────

// DocumentSummary and DocumentExtractionView live in ./documents (shared with the records routes).

/** Files sent as base64 in JSON (the MCP server can't send a multipart form). */
// DECISION: 8 MB of bytes a file, as base64 in one JSON body: room for any invoice or receipt
// without letting one call carry the 32 MB a document may be.
export const SandboxUploadJsonBody = z.strictObject({
  files: z
    .array(
      z.strictObject({
        filename: z.string().trim().min(1).max(255),
        /** The file's type; worked out from the name when left out. */
        mimeType: z.string().trim().max(100).optional(),
        contentBase64: z
          .string()
          .min(1)
          .max(Math.ceil((8 * 1024 * 1024 * 4) / 3) + 4)
          .regex(/^[A-Za-z0-9+/]+={0,2}$/, "base64 only")
          // Sentry MEZONAS-API-15: the characters alone let through a length atob refuses (a 500).
          .refine((b) => (b.endsWith("=") ? b.length % 4 === 0 : b.length % 4 !== 1), {
            message: "base64 cut short: its length does not fit",
          }),
      }),
    )
    .min(1)
    .max(5),
});
export type SandboxUploadJsonBody = z.infer<typeof SandboxUploadJsonBody>;

export const UploadResult = z.object({
  filename: z.string(),
  kind: z.enum(["document", "purchases", "refused"]),
  /** For a document: the stored one (a repeat gives the first back, `created` false). */
  document: DocumentSummary.nullable(),
  created: z.boolean(),
  /** For a purchases CSV. */
  purchases: z
    .object({
      rows: z.number(),
      created: z.number(),
      duplicates: z.number(),
      errors: z.array(z.object({ row: z.number(), message: z.string() })),
    })
    .nullable(),
  /** Why a file was refused. */
  error: z.string().nullable(),
});

/**
 * One of a client's recent events, offered as a test run's trigger payload (docs/plan.md §1.16
 * "Test-run payloads"): its payload as emitted, and a plain label for the picker.
 */
export const RecentEvent = z.object({
  id: z.string(),
  type: z.string(),
  createdAt: Timestamp,
  payload: z.record(z.string(), z.unknown()),
  /** What it is about: a document's file name, a purchase's date, or the payload's plain fields. */
  label: z.string(),
  /** A document's extracted vendor, or a purchase's vendor, when the event names one. */
  vendorName: z.string().nullable(),
  /** A document's extracted total, or a purchase's total. */
  total: z.object({ amount: z.string(), currency: z.string() }).nullable(),
});
export type RecentEvent = z.infer<typeof RecentEvent>;

export const ForwardingView = z.object({
  /** False until the deployment has a forwarding domain (EMAIL_FORWARDING_DOMAIN). */
  available: z.boolean(),
  address: z.string().nullable(),
  allowedSenders: z.array(z.string()),
  accepted: z.number(),
  dropped: z.number(),
  lastReceivedAt: NullableTimestamp,
  lastDroppedAt: NullableTimestamp,
  lastDropReason: z.string().nullable(),
});

export const ConnectorInfo = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  icon: z.string(),
  auth: z.enum(["oauth2", "api_key", "none"]),
  entities: z.array(z.string()),
  tools: z.array(
    z.object({
      id: z.string(),
      description: z.string(),
      verb: z.enum(["read", "create", "update", "delete"]),
      sideEffect: z.enum(["none", "internal", "external"]),
    }),
  ),
});

// ── Back office: agents, versions and lineage (Track B) ─────────────────────────────────────────

/** One change between two bundles (core's `diffBundles`), as the versions views show it. */
export const BundleChangeSchema = z.object({
  kind: z.enum(["added", "removed", "changed", "moved", "reordered"]),
  entity: z.string(),
  path: z.string(),
  before: z.unknown().optional(),
  after: z.unknown().optional(),
});
export type BundleChangeView = z.infer<typeof BundleChangeSchema>;

/**
 * A readable diff: the changes, plus a label for every entity and list key either side names
 * (`step:<id>` → its name, `workflow:<slug>` → its name), so the screens can write sentences.
 */
export const BundleDiff = z.object({
  changes: z.array(BundleChangeSchema),
  labels: z.record(z.string(), z.string()),
});

/** One merge conflict (core's `MergeConflict`): settled by a resolution with the same path. */
export const MergeConflictSchema = z.object({
  path: z.string(),
  kind: z.enum(["field", "exists", "location", "order"]),
  entity: z.string(),
  base: z.unknown(),
  ours: z.unknown(),
  theirs: z.unknown(),
});

/** How the merge view settles one conflict (core's `Resolution`). */
export const ResolutionSchema = z.union([
  z.strictObject({ path: z.string().max(2000), choice: z.enum(["ours", "theirs", "base"]) }),
  z.strictObject({ path: z.string().max(2000), choice: z.literal("value"), value: z.unknown() }),
]);

/** One refusal of an import (core's `CopyRefusal`, plus the import's own codes). */
export const CopyRefusalSchema = z.object({
  code: z.string(),
  agent: z.string().optional(),
  workflow: z.string().optional(),
  at: z.string().optional(),
  subject: z.string().optional(),
  message: z.string(),
});

/** An approval the import set back (core's `ApprovalReset`). */
export const ApprovalResetSchema = z.object({
  workflow: z.string().optional(),
  at: z.string().optional(),
  what: z.string(),
  from: z.unknown(),
  to: z.unknown(),
  reason: z.string(),
});

/** Where one agent of an import landed (environments plan §6). */
export const AgentImportLanding = z.object({
  /** The agent's slug (the file's and here). */
  slug: z.string(),
  name: z.string(),
  kind: z.enum(["template", "client"]),
  /** merged: a draft on the agent it came from here; new: a new agent; unchanged: no draft. */
  landed: z.enum(["merged", "new", "unchanged"]),
  /** The agent here; null for a new one while the import is refused or has conflicts. */
  agentId: z.string().nullable(),
  /** The draft made; null when unchanged or not saved. */
  version: VersionSummary.nullable(),
  /** The live version here it was merged onto (merged only). */
  liveVersionId: z.string().nullable(),
  conflicts: z.array(MergeConflictSchema),
  approvals: z.array(ApprovalResetSchema),
  /** What the draft loosens against the live version, in words, for the merge view. */
  widenings: z.array(z.string()),
  /** A name for each step and workflow the conflicts and approvals name (as the merge view's). */
  labels: z.record(z.string(), z.string()),
});

export const AgentImportResult = z.object({
  clientId: z.string().nullable(),
  agents: z.array(AgentImportLanding),
});
export type AgentImportResult = z.infer<typeof AgentImportResult>;

/**
 * A three-way merge's inputs and its unresolved result, for the merge view (ARCHITECTURE §10.5).
 * The view re-runs core's `mergeBundles` and `validateBundle` with its resolutions as they change;
 * the server runs them again on save.
 */
export const MergeInputs = z.object({
  base: VersionDetail,
  ours: VersionDetail,
  /** For a promotion, the client version with client-specific values stripped. */
  theirs: VersionDetail,
  conflicts: z.array(MergeConflictSchema),
  labels: z.record(z.string(), z.string()),
});

/** A skill an agent may use, with its settings schema (the editor builds its forms from it). */
export const SkillOption = z.object({
  /** The reference a bundle names it by (`docs.extract`, `custom:<slug>`). */
  id: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.string(),
  source: z.enum(["builtin", "client", "shared"]),
  version: z.number().int().nullable(),
  settings: z.array(
    z.object({
      key: z.string(),
      label: z.string(),
      type: z.enum(["number", "boolean", "string", "enum"]),
      default: z.unknown(),
      options: z.array(z.string()).optional(),
      clientSpecific: z.boolean(),
    }),
  ),
  requiresConnectors: z.array(z.string()),
  // Skill model (2026-11-10), wave A: the agent's Settings show a per-skill section (its
  // parameters, and the model an AI skill runs on). Optional, so a list without them still reads.
  kind: SkillKindSchema.optional(),
  parameters: SkillModelFacts.shape.parameters.optional(),
  recommendedModel: SkillModelFacts.shape.recommendedModel.optional(),
});
export type SkillOption = z.infer<typeof SkillOption>;

/**
 * What the workflow builder places and types steps with (ARCHITECTURE §10.5): every skill the agent
 * may use with its full definition (input and output schemas, tools, settings; instructions are
 * left out), every registered tool, and the connectors their actions are grouped under.
 */
export const BuilderCatalog = z.object({
  skills: z.array(
    z.object({
      /** The reference a bundle names it by: its id, or a pinned `id@version` the agent uses. */
      ref: z.string(),
      source: z.enum(["builtin", "client", "shared", "pinned"]),
      version: z.number().int().nullable(),
      definition: SkillDefinition,
      // Skill model (2026-11-10): deterministic or AI (derived; a tool that calls a model makes
      // a code skill AI), and whether the palette offers it for a new step. A tool wrapper, an
      // agent-mode or a `rules_then_ai` skill is listed only where the agent already uses it, so
      // stored steps still type; `palette: false` says not to offer it.
      kind: SkillKindSchema.optional(),
      palette: z.boolean().optional(),
    }),
  ),
  tools: z.array(ToolSpec),
  connectors: z.array(z.object({ id: z.string(), name: z.string(), icon: z.string().nullable() })),
  /**
   * Skill model (2026-11-10): the platform's and packs' tools a process may use directly as a
   * read or write step (those the retired tool-wrapper skills wrapped). The palette offers these,
   * not the wrappers, which are no longer in `skills` unless the agent already uses one.
   */
  stepTools: z.array(z.string()).optional(),
  // v0.12 W2-B: the automations a use step can pin (live versions, and those the agent pins).
  automations: z.array(BuilderAutomation).default([]),
  // docs/plan.md §1.164 step 3: a client agent's tool inputs typed from its client's own
  // connections (a Zoho write's `fields` per module), by tool id; absent for a template.
  toolInputs: z.record(z.string(), ToolInputVariants).optional(),
  // Staging, 2026-11-28: what a match step can match to (the areas' match profiles). Without it
  // the step builder flagged every match step "Nothing can be matched to …".
  profiles: z.array(MatchProfile).optional(),
});
export type BuilderCatalog = z.infer<typeof BuilderCatalog>;

/**
 * Step model (docs/step-model-plan.md §10c): the action catalog the Uses picker reads, as
 * `steps.buildActionCatalog` makes it: connectors first, then areas, each with its actions.
 */
export const ActionCatalog = z.object({
  groups: z.array(
    z.object({
      type: z.enum(["connector", "area"]),
      id: z.string(),
      name: z.string(),
      actions: z.array(
        z.object({
          id: z.string(),
          label: z.string(),
          description: z.string(),
          kind: z.enum(["get", "save", "change", "send"]),
          input: StepFields,
          output: StepFields,
          /** The connector whose feed fills what it reads (the bank feed), for its mark only. */
          feed: z.object({ id: z.string(), name: z.string() }).optional(),
        }),
      ),
    }),
  ),
});
export type ActionCatalog = z.infer<typeof ActionCatalog>;

/** What Suggest is asked: the workflow as drawn, the step, and the field (absent: the whole step). */
export const StepSuggestRequest = z.strictObject({
  workflow: z.unknown(),
  stepId: z.string().min(1),
  /** The field it works on: `goal`, `input.vendorId`, `checks.approval`. Absent: the whole step. */
  field: z.string().min(1).max(120).optional(),
  how: z.enum(["tell", "default", "resolve"]),
  /** "Tell it what you need", in the person's words (`how: tell`). */
  text: z.string().trim().min(1).max(2000).optional(),
});
export type StepSuggestRequest = z.infer<typeof StepSuggestRequest>;

/**
 * Suggest's answer: the step as it should now be (applied at once, with Undo), and a line on what
 * changed. `applied: false` says nothing was changed and why (`summary`).
 */
export const StepSuggestion = z.object({
  step: z.unknown(),
  summary: z.string(),
  applied: z.boolean(),
});
export type StepSuggestion = z.infer<typeof StepSuggestion>;

/**
 * Rules and AI written in a step are stored behind it as the agent's own skill, as a draft, when
 * the workflow is saved (docs/step-model-plan.md §5, §10): the workflow as drawn goes in, and each
 * step written in itself comes back with the skill version that backs it. The saved agent version
 * pins each one in its skills; publishing that version makes them live.
 */
/**
 * The step builder's check of its draft (`opsWorkflowCheck`): one workflow as it stands on the
 * page, in place of `slug` in the version it was edited from (absent: the agent's latest).
 */
export const WorkflowCheckRequest = z.strictObject({
  slug: SlugSchema,
  /** The workflow, `schemaVersion: 5`; read by the step model's schema on the server. */
  workflow: z.unknown(),
  parentVersionId: ApiId.optional(),
});
export type WorkflowCheckRequest = z.infer<typeof WorkflowCheckRequest>;

export const StepSkillsStoreRequest = z.strictObject({ workflow: z.unknown() });
export const StepSkillsStored = z.object({
  skills: z.array(
    z.object({
      stepId: z.string(),
      /** The skill behind the step (`custom:step-<agent id>-<step id>`). */
      ref: z.string(),
      /** The draft version holding what the step wrote now. */
      version: z.number().int(),
      /** What the agent version pins in its skills: `<ref>@<version>`. */
      pin: z.string(),
      /** False when what the step wrote is what was already stored. */
      changed: z.boolean(),
    }),
  ),
});
export type StepSkillsStored = z.infer<typeof StepSkillsStored>;

/** Save as skill: a Do step's rules or AI, named, in the library, this client's or shared. */
export const StepSaveAsSkillRequest = z.strictObject({
  workflow: z.unknown(),
  stepId: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(500),
  /** `client`: this client's only (a client agent's); `shared`: every client's. */
  scope: z.enum(["client", "shared"]),
});
export type StepSaveAsSkillRequest = z.infer<typeof StepSaveAsSkillRequest>;
export const StepSavedAsSkill = z.object({
  /** The step as it is now: it uses the skill. */
  step: z.unknown(),
  skill: z.object({
    ref: z.string(),
    name: z.string(),
    description: z.string(),
    scope: z.enum(["client", "shared"]),
  }),
});
export type StepSavedAsSkill = z.infer<typeof StepSavedAsSkill>;

// ── Skills library and the Builder (ARCHITECTURE §9.2, §9.6) ─────────────────────────────────────

/** A row of the skills library: built-in (code) or operator-written (rows, shared or one client's). */
export const SkillListItem = z.object({
  /** The `skill` row id; built-ins (no row) carry their skill id. */
  id: z.string(),
  /** The reference a bundle names it by (`docs.extract`, `custom:<slug>`). */
  ref: z.string(),
  name: z.string(),
  description: z.string(),
  category: z.string(),
  /**
   * `tool` runs code (built-ins only), so it can't be cloned into an operator skill. The modes are
   * written out (SKILL_MODES): this module is evaluated before schemas/skill in the Worker bundle.
   */
  mode: z.enum(["tool", "task", "agent"]),
  source: z.enum(["builtin", "shared", "client"]),
  clientId: z.string().nullable(),
  clientName: z.string().nullable(),
  status: z.string(),
  liveVersion: z.number().int().nullable(),
  latestVersion: z.number().int().nullable(),
  latestStatus: z.string().nullable(),
  /** Top-level fields of its input and output schemas: "in → out". */
  inputs: z.array(z.string()),
  outputs: z.array(z.string()),
  tools: z.array(z.string()),
  connectors: z.array(z.string()),
  /**
   * Client agents whose live, else latest, version uses it: a template and its test copies are
   * not uses (the owner's review: "used by 2 agents" when one exists).
   */
  usedBy: z.number().int(),
  /** Those client agents, "Bill clerk · Demo client", for the library's hover and list. */
  usedByNames: z.array(z.string()).optional(),
  // R8 (docs/plan.md §1.86): the Library's facts. Optional, so a list without them still reads.
  /** How it works: `rules`, `ai` or `rules_then_ai` (stored rows derive it from their mode). */
  method: SkillMethod.optional(),
  /** The read tools it may call (its declared reads). */
  reads: z.array(z.string()).optional(),
  /** The sites and pages an `ai` skill may browse; null when it browses none. */
  browse: SkillBrowse.nullable().optional(),
  // Skill model (2026-11-10): kind, its label, parameters, recommended model. Optional, so a list
  // without them still reads.
  kind: SkillModelFacts.shape.kind.optional(),
  kindLabel: z.string().optional(),
  modelTools: z.array(z.string()).optional(),
  parameters: SkillModelFacts.shape.parameters.optional(),
  recommendedModel: SkillModelFacts.shape.recommendedModel.optional(),
});
export type SkillListItem = z.infer<typeof SkillListItem>;

export const SkillVersionView = z.object({
  id: z.string(),
  version: z.number().int(),
  status: z.string(),
  definition: SkillDefinition,
  changeNote: z.string().nullable(),
  authorId: z.string().nullable(),
  parentVersionId: z.string().nullable(),
  createdAt: Timestamp,
});
export type SkillVersionView = z.infer<typeof SkillVersionView>;

export const SkillUse = z.object({
  agentId: z.string(),
  kind: z.enum(["template", "client"]),
  slug: z.string(),
  name: z.string(),
  clientId: z.string().nullable(),
  clientName: z.string().nullable(),
  /** The reference as the agent names it (maybe pinned `@N`). */
  ref: z.string(),
  version: z.number().int(),
});
export type SkillUse = z.infer<typeof SkillUse>;

const BuilderOutcome = z.object({
  bundle: z.unknown(),
  /** The Builder's own account of the draft, in plain words. */
  summary: z.string(),
  /** What it needs that doesn't exist (no skill, tool, connector or connection). */
  gaps: z.array(z.string()),
  /** Rules the server enforced on the model's answer. */
  notes: z.array(z.string()),
  /** What would still stop a publish. */
  errors: z.array(ValidationErrorSchema),
  /** USD, the model calls' cost (operator only). */
  costUsd: z.string().nullable(),
});

/**
 * Step model (build item 9): what the Builder offers beside a v5 draft, never does by itself:
 * Save as skill where another agent of the client (or a template) writes the same instructions,
 * and the Loop designer for each Loop written in the step (it is tested there before publishing).
 */
const BuilderOffers = {
  saveAsSkill: z
    .array(
      z.object({
        workflow: z.string(),
        stepId: z.string(),
        stepName: z.string(),
        doneBy: z.enum(["rules", "ai"]),
        alsoIn: z.array(
          z.object({
            agent: z.object({ slug: z.string(), name: z.string(), template: z.boolean() }),
            stepId: z.string(),
            stepName: z.string(),
          }),
        ),
        text: z.string(),
      }),
    )
    .optional(),
  /** Each Loop's form as the Loop designer takes it (`location.state.loop`). */
  loops: z
    .array(
      z.object({
        workflow: z.string(),
        stepId: z.string(),
        loop: z.record(z.string(), z.unknown()),
        text: z.string(),
      }),
    )
    .optional(),
};

// ── Routes ───────────────────────────────────────────────────────────────────────────────────────

const OPS = ["operator"] as const;
const CLIENT = ["client_admin", "client_user"] as const;

export const authRoutes = {
  authProvider: defineRoute({
    method: "GET",
    path: "/api/auth/provider",
    auth: "public",
    roles: [],
    summary: "Which sign-in this environment uses, so the sign-in page shows the right one",
    response: z.object({
      provider: z.enum(["workos", "dev", "unavailable"]),
      /** Why sign-in is unavailable (misconfiguration), for the operator. */
      message: z.string().nullable(),
    }),
  }),
  devUsers: defineRoute({
    method: "GET",
    path: "/api/auth/dev/users",
    auth: "public",
    roles: [],
    summary: "Local only: the seeded users the dev adapter can sign in as",
    response: z.object({
      users: z.array(
        z.object({
          email: z.string(),
          name: z.string().nullable(),
          operator: z.boolean(),
          tenants: z.array(z.object({ id: z.string(), name: z.string(), role: Role })),
        }),
      ),
    }),
  }),
  devSignIn: defineRoute({
    method: "POST",
    path: "/api/auth/dev/sign-in",
    auth: "public",
    roles: [],
    summary: "Local only: sign in as a seeded user by email (the dev adapter)",
    body: z.strictObject({ email: z.string().email() }),
    response: z.object({ ok: z.literal(true) }),
  }),
  signOut: defineRoute({
    method: "POST",
    path: "/api/auth/sign-out",
    auth: "public",
    roles: [],
    summary: "Sign out; WorkOS answers where to send the browser",
    response: z.object({ ok: z.literal(true), redirectTo: z.string().nullable() }),
  }),
} as const;

export const opsRoutes = {
  opsClients: defineRoute({
    method: "GET",
    path: "/api/ops/clients",
    auth: "session",
    roles: OPS,
    summary: "The clients this operator serves",
    // §1.84: `names` leaves out Needs us and runs waiting (the costly counts), for pickers.
    // Retired clients are left out; `retired=only` lists just them (the Clients page's Retired section).
    query: z.object({
      view: z.enum(["full", "names"]).optional(),
      retired: z.enum(["only"]).optional(),
    }),
    response: z.object({ clients: z.array(ClientSummary) }),
  }),
  opsCreateClient: defineRoute({
    method: "POST",
    path: "/api/ops/clients",
    auth: "session",
    roles: OPS,
    summary:
      "Create a client; the creating operator serves it. Optionally invites its client admin and sets who approves",
    body: z.strictObject({
      name: z.string().trim().min(1).max(200),
      timezone: IanaTimeZone.optional(),
      connectorsOffered: z.array(z.string().min(1)).optional(),
      /** Who approves its external actions (default: the client admin). */
      approvals: ExternalApprover.optional(),
      /** Its default language (plan §1.18); unset follows each reader's browser. */
      language: Locale.optional(),
      /** Its client admin, invited in the same step. */
      admin: InviteBody.omit({ role: true }).optional(),
      /**
       * Sloan, the account agent (docs/plan.md §1.47 "On by default"): on unless `false`, which
       * leaves the client without it until the operator adds it from the client's page.
       */
      supervisor: z.boolean().optional(),
      /**
       * §1.149 "Every account is in Sales": the deal and client file this client is set up from.
       * Omitted: the company's open New account deal (by name), else a new one at Set up the
       * account with the stages before it skipped.
       */
      sales: z
        .strictObject({
          dealId: ApiId.optional(),
          fileId: ApiId.optional(),
          website: z.string().trim().min(1).max(300).optional(),
          /** A new deal's title; default "New account". */
          title: z.string().trim().min(1).max(200).optional(),
          /** Why the stages before Set up the account were skipped; default "signed up directly". */
          why: z.string().trim().min(1).max(200).optional(),
          /** The agreed price a month, when known (Sign up now): recorded as the deal's terms. */
          agreedMrr: DecimalString.refine((v) => !v.startsWith("-"), "not below zero").optional(),
          currency: z
            .string()
            .regex(/^[A-Z]{3}$/, "an ISO 4217 code")
            .optional(),
          /**
           * Whether what we're starting with was chosen (agents or an intake). False adds "What are
           * we starting with for …?" to Your call. Default: a named deal, or its agents sold.
           */
          chosen: z.boolean().optional(),
        })
        .optional(),
    }),
    response: z.object({
      client: ClientSummary,
      admin: InviteResult.nullable(),
      /** The deal at Set up the account and the client file, both now the client's. */
      sales: z.object({ dealId: z.string(), fileId: z.string() }),
    }),
  }),
  opsClient: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id",
    auth: "session",
    roles: OPS,
    summary: "A client: settings, agents, connections, members",
    params: IdParams,
    response: z.object({
      client: z.object({
        id: z.string(),
        name: z.string(),
        /** The email handle in the client's short addresses (owner, 2026-12-06). */
        handle: z.string().optional(),
        timezone: z.string(),
        settings: z.record(z.string(), z.unknown()),
        createdAt: Timestamp,
      }),
      agents: z.array(AgentSummary),
      connections: z.array(OpsConnection),
      members: z.array(
        z.object({
          userId: z.string(),
          email: z.string(),
          name: z.string().nullable(),
          role: Role,
        }),
      ),
      /** UI cleanup (design pass): each client agent's work at a glance (test copies left out). */
      activity: z.array(OpsAgentActivity).optional(),
      // Speed run 6.7: each agent's go-live stage, as `opsAgentGoLive` answers it, for the same
      // agents as `activity`, so the overview asks no per-agent call (2.6).
      /** Each client agent's go-live stage (test copies left out). */
      goLive: z.array(z.object({ agentId: z.string(), goLive: GoLive })).optional(),
    }),
  }),
  opsClientConnections: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/connections",
    auth: "session",
    roles: OPS,
    summary: "A client's connections with their permission matrices (never credentials)",
    params: IdParams,
    response: z.object({
      connections: z.array(OpsConnection),
      /** Connector ids offered to the client (`tenant.settings.connectors_offered`). */
      offered: z.array(z.string()),
      /** Every registered connector, for the offering. */
      connectors: z.array(OpsConnectorInfo),
      /** Client agents bound to each connection, by connection id. */
      usedBy: z.record(z.string(), z.array(z.object({ id: z.string(), name: z.string() }))),
      /** The Sandbox client (`tenant.settings.sandbox`): the operator connects its tools. */
      sandbox: z.boolean(),
    }),
  }),
  opsConnectSandbox: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/connections/:connector/connect",
    auth: "session",
    roles: OPS,
    summary:
      "Connect a tool in the Sandbox client (only there: in a real client, the client signs in)",
    params: z.object({ id: ApiId, connector: ConnectorId }),
    response: z.object({ connection: OpsConnection }),
  }),
  opsSandboxAuthorize: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/connections/:connector/authorize",
    auth: "session",
    roles: OPS,
    summary:
      "Start the operator's own sign-in to an OAuth tool of the Sandbox client: answers where the provider's sign-in starts (403 not_sandbox in any other client)",
    params: z.object({ id: ApiId, connector: ConnectorId }),
    response: z.object({ redirectUrl: z.string() }),
  }),
  opsSandboxDisconnect: defineRoute({
    method: "DELETE",
    path: "/api/ops/clients/:id/connections/:connectionId",
    auth: "session",
    roles: OPS,
    summary:
      "Disconnect a tool in the Sandbox client: the grant is revoked at the provider and the credentials dropped (403 not_sandbox in any other client)",
    params: z.object({ id: ApiId, connectionId: ApiId }),
    response: z.object({ connection: OpsConnection }),
  }),
  opsSandboxGmailTestSend: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/connections/gmail/test-send",
    auth: "session",
    roles: OPS,
    summary:
      "Send one test email from the Sandbox client's connected Gmail to that same mailbox; at most one a minute (403 not_sandbox in any other client)",
    params: IdParams,
    body: GmailTestSendBody,
    response: z.object({ to: z.string(), sentAt: Timestamp }),
  }),
  opsSandboxUploads: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/uploads",
    auth: "session",
    roles: OPS,
    summary:
      "Upload files to the Sandbox client as the portal does (multipart, field `files`): PDFs and images become documents, a CSV of purchases becomes transactions; `for=try` keeps PDFs and images quiet for a build's try (403 not_sandbox in any other client)",
    params: IdParams,
    query: z.object({ for: z.enum(["try"]).optional() }),
    response: z.object({ results: z.array(UploadResult) }),
  }),
  opsSandboxUploadsJson: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/uploads/json",
    auth: "session",
    roles: OPS,
    summary:
      "Upload files to the Sandbox client with their bytes as base64 in a JSON body, for a build's try (the MCP server's sandbox_upload): stored quietly, as `for=try` does, so no agent starts on them; PDFs and images are read in the background (403 not_sandbox in any other client)",
    params: IdParams,
    body: SandboxUploadJsonBody,
    response: z.object({ results: z.array(UploadResult) }),
  }),
  // Owner, 2026-12-02: a test file reaches the Sandbox from the MCP server without its bytes in
  // the model's call: sandbox_upload_link gives a link, and the file is posted to it as it is.
  opsSandboxUploadLink: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/uploads/link",
    auth: "session",
    roles: OPS,
    // Making a link changes nothing (posting to it does, audited there), so ops_call reaches it.
    readOnly: true,
    summary:
      "A link to upload files to the Sandbox client for 15 minutes (multipart, field `files`), stored quietly as `for=try` does, as you (403 not_sandbox in any other client)",
    params: IdParams,
    response: z.object({ url: z.string(), expiresAt: z.string() }),
  }),
  sandboxLinkUpload: defineRoute({
    method: "POST",
    path: "/api/sandbox-uploads/:token",
    auth: "public",
    roles: [],
    summary:
      "Upload files through a Sandbox upload link (multipart, field `files`): stored quietly in the Sandbox, as `for=try` does; 404 for a link expired or forged",
    params: z.object({ token: z.string().min(1).max(2000) }),
    response: z.object({ results: z.array(UploadResult) }),
  }),
  opsSandboxAuthorizeCallback: defineRoute({
    method: "POST",
    path: "/api/ops/connections/:connector/callback",
    auth: "session",
    roles: OPS,
    summary:
      "Finish the operator's sign-in to a Sandbox tool: the provider's parameters, checked against the signed state (its client, user and back-office origin)",
    params: z.object({ connector: ConnectorId }),
    body: OAuthCallbackBody,
    response: z.object({ clientId: z.string(), connection: OpsConnection }),
  }),
  opsOfferConnectors: defineRoute({
    method: "PUT",
    path: "/api/ops/clients/:id/connectors",
    auth: "session",
    roles: OPS,
    summary: "Choose which connectors a client is offered (the client signs in to them)",
    params: IdParams,
    body: z.strictObject({ offered: z.array(z.string().min(1)).max(50) }),
    response: z.object({ offered: z.array(z.string()) }),
  }),
  opsUpdateConnection: defineRoute({
    method: "PATCH",
    path: "/api/ops/connections/:id",
    auth: "session",
    roles: OPS,
    summary:
      "Set a connection's permissions or configuration: in a real client only tighter changes apply (409 send_for_approval otherwise: use POST /api/ops/clients/:id/connections/:connectionId/changes); the Sandbox's apply directly",
    params: IdParams,
    body: z.strictObject({
      permissions: MatrixEdit.optional(),
      config: z.record(z.string(), z.unknown()).optional(),
    }),
    response: z.object({ connection: OpsConnection }),
  }),
  opsTemplates: defineRoute({
    method: "GET",
    path: "/api/ops/templates",
    auth: "session",
    roles: OPS,
    summary: "Templates (discarded drafts with ?include=discarded)",
    query: IncludeDiscarded,
    response: z.object({ templates: z.array(AgentSummary) }),
  }),
  opsCreateTemplate: defineRoute({
    method: "POST",
    path: "/api/ops/templates",
    auth: "session",
    roles: OPS,
    summary: "A new template with its v1 draft",
    body: AgentBody.extend({ releaseNote: Note.optional() }),
    response: z.object({ agent: AgentSummary, version: VersionSummary }),
  }),
  opsFork: defineRoute({
    method: "POST",
    path: "/api/ops/templates/:id/fork",
    auth: "session",
    roles: OPS,
    summary: "Fork a template version into a client as that client's agent",
    params: IdParams,
    body: z.strictObject({
      clientId: ApiId,
      /** Default: the template's live version. */
      versionId: ApiId.optional(),
      slug: SlugSchema.optional(),
      serviceName: z.string().max(200).optional(),
      serviceDescription: z.string().max(2000).optional(),
      /**
       * Agent setup AS2: the business area asked at copy (prefilled from the template), kept on
       * the copy's row so it never falls to General. Absent: read from its bundle, as before.
       */
      area: OwnerArea.optional(),
    }),
    response: z.object({
      agent: AgentSummary,
      version: VersionSummary,
      /**
       * The packs its skills need that were off for the client (owner, 2026-11-24): switched on
       * now, or left off for the operator to set up, with why.
       */
      packs: z
        .object({
          switchedOn: z.array(z.string()),
          needsSetup: z.array(z.object({ pack: z.string(), reason: z.string() })),
        })
        .optional(),
    }),
  }),
  // Agent setup AS2 (docs/agent-setup-plan.md §4.1): what copying a template into a client does,
  // before it is copied: the area the template suggests, each tool it needs and whether it will be
  // linked, needs a pick, or is the client's to connect, and the packs it switches on.
  opsForkPreview: defineRoute({
    method: "GET",
    path: "/api/ops/templates/:id/fork-preview",
    auth: "session",
    roles: OPS,
    summary: "What copying a template into a client will link, ask and switch on",
    params: IdParams,
    query: z.object({ clientId: ApiId, versionId: ApiId.optional() }),
    response: z.object({
      version: z.number(),
      /** The template's business area (declared, its one pack's, or its actions'); null: none. */
      area: OwnerArea.nullable(),
      connectors: z.array(
        z.object({
          connector: z.string(),
          name: z.string(),
          /** link: the only usable connection; pick: two or more; client: none, theirs to connect. */
          will: z.enum(["link", "pick", "client"]),
          /** The connection it links (`link`), by its account's name where it has one. */
          connection: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
          /** How many usable connections of it the client has. */
          usable: z.number(),
        }),
      ),
      packs: z.array(
        z.object({
          pack: z.string(),
          name: z.string(),
          /** on: already on; switch_on: we switch it on; needs_setup: left off, with why. */
          will: z.enum(["on", "switch_on", "needs_setup"]),
          reason: z.string().optional(),
        }),
      ),
    }),
  }),
  opsClientAgents: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/agents",
    auth: "session",
    roles: OPS,
    summary: "A client's agents (discarded drafts with ?include=discarded)",
    params: IdParams,
    query: IncludeDiscarded,
    response: z.object({ agents: z.array(AgentSummary) }),
  }),
  // Hand off (owner, 2026-11-11): the builder's agent and step pickers, and its validation.
  opsClientHandoffAgents: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/handoff-agents",
    auth: "session",
    roles: OPS,
    summary: "A client's agents as hand-off targets: their live versions' top-level steps",
    params: IdParams,
    response: z.object({ agents: z.array(HandoffAgentView) }),
  }),
  opsCreateClientAgent: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/agents",
    auth: "session",
    roles: OPS,
    summary: "A client agent from scratch, or copied from another client's agent",
    params: IdParams,
    body: z
      .strictObject({
        slug: SlugSchema,
        bundle: z.unknown().optional(),
        /** Copy another client's agent (its live bundle, stripped of client-specific values). */
        copyFrom: ApiId.optional(),
        name: z.string().min(1).max(200).optional(),
        serviceName: z.string().max(200).optional(),
        serviceDescription: z.string().max(2000).optional(),
        changeNote: Note.optional(),
      })
      .refine((b) => (b.bundle === undefined) !== (b.copyFrom === undefined), {
        message: "give either a bundle or copyFrom",
      }),
    response: z.object({ agent: AgentSummary, version: VersionSummary }),
  }),
  // Environments (docs/environments-plan.md §6): the send-up file for an agent and its handoff
  // group. The answer is `AgentCopyFile`; it stays loose here because parsing it would add the
  // schema's defaults to bundles whose hashes were taken as stored.
  opsAgentExport: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/export",
    auth: "session",
    roles: OPS,
    summary: "The send-up file for an agent and its handoff group (staging to production)",
    params: IdParams,
    query: z.object({
      /** A version of the chosen agent to send, instead of its live one. */
      version: ApiId.optional(),
      /** Agent ids (comma-separated) of the group to send; the rest are left out of the file. */
      only: z.string().max(2000).optional(),
      /** 1: every agent of the group at its newest version, a draft ahead of live included. */
      drafts: z.enum(["1"]).optional(),
      /** 1: answer with the whole file (the web's download button) instead of a link to it. */
      inline: z.enum(["1"]).optional(),
      /** file: the link and summary as usual, and the whole file in the answer's `file` (the MCP tool). */
      with: z.enum(["file"]).optional(),
    }),
    response: z.record(z.string(), z.unknown()),
  }),
  opsAgent: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id",
    auth: "session",
    roles: OPS,
    summary: "An agent (template or client agent) with its versions and lineage",
    params: IdParams,
    response: z.object({
      agent: AgentSummary,
      versions: z.array(VersionSummary),
      live: VersionDetail.nullable(),
      latest: VersionDetail.nullable(),
      update: z
        .object({
          available: z.boolean(),
          behind: z.number().int(),
          baseVersionId: z.string().nullable(),
          templateLiveVersionId: z.string().nullable(),
          releaseNote: z.string().nullable(),
          // AS3 (docs/agent-setup-plan.md §3.2 item 4): read from the newest version, a draft
          // included. Optional so older answers still parse.
          /** The template's live version number ("Take v24"). */
          templateLiveVersion: z.number().int().nullable().optional(),
          /**
           * The copy has no changes of its own since its base: taking the update copies the
           * template's live version in, with no merge to review.
           */
          recopy: z.boolean().optional(),
        })
        .nullable(),
      // QA (2026-11-22): the Overview named a connection "Qbo" and its skills "Loading…" while
      // the builder's catalog and the skills list (both much larger) were on their way or had
      // failed; the agent now brings the names it shows. Optional so older answers still parse.
      /**
       * Names for what the agent's live and latest versions name: each connector by its
       * manifest's name ("QuickBooks Online"), each skill reference by its skill's name.
       */
      names: z
        .object({
          connectors: z.record(z.string(), z.string()),
          skills: z.record(z.string(), z.string()),
        })
        .optional(),
      // S6.5: a stored draft's problems, as a publish would find them, so the Triggers rows can
      // say a schedule won't start. Only for a latest version that is not live (a published one
      // passed them). Optional so older answers still parse.
      latestErrors: z.array(ValidationErrorSchema).optional(),
    }),
  }),
  opsAgentVersion: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/versions/:vid",
    auth: "session",
    roles: OPS,
    summary: "One version with its bundle",
    params: AgentVersionParams,
    response: z.object({ version: VersionDetail }),
  }),
  opsSaveVersion: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/versions",
    auth: "session",
    roles: OPS,
    summary: "Save a draft version; answers what would stop it from publishing",
    params: IdParams,
    body: z.strictObject({
      bundle: z.unknown(),
      parentVersionId: ApiId.optional(),
      changeNote: Note.optional(),
      releaseNote: Note.optional(),
    }),
    response: z.object({ version: VersionSummary, errors: z.array(ValidationErrorSchema) }),
  }),
  // Report templates (docs/report-templates-plan.md RT1).
  opsUploadReportTemplate: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/report-templates",
    auth: "session",
    roles: OPS,
    summary:
      "Add or replace a report template (an .xlsx or .html file, base64) on the agent's draft: the places it fills are read from it, and a new draft version is saved",
    params: IdParams,
    body: z.strictObject({
      /** The template replaced; left out, a new one (its id made from the name). */
      id: Slug.max(60).optional(),
      name: z.string().trim().min(1).max(120),
      file: z.strictObject({
        filename: z.string().min(1).max(255),
        base64: z
          .string()
          .min(1)
          .max(Math.ceil(REPORT_TEMPLATE_MAX_BYTES / 3) * 4),
      }),
    }),
    response: z.object({
      version: VersionSummary,
      template: ReportTemplate,
      errors: z.array(ValidationErrorSchema),
    }),
  }),
  opsPublish: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/versions/:vid/publish",
    auth: "session",
    roles: OPS,
    summary: "Publish a version (validation must pass)",
    params: AgentVersionParams,
    response: z.object({ version: VersionSummary }),
  }),
  opsRollback: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/rollback",
    auth: "session",
    roles: OPS,
    summary: "Roll back: an older version copied as a new one and published",
    params: IdParams,
    body: z.strictObject({ versionId: ApiId }),
    response: z.object({ version: VersionSummary }),
  }),
  // Environments (docs/environments-plan.md §6): a send-up file brought from the other
  // environment, landed as drafts. Refusals (422 `import_refused`, `details.refusals`) and merge
  // conflicts (409 `import_conflicts`, `details.agents`) change nothing.
  opsAgentImport: defineRoute({
    method: "POST",
    path: "/api/ops/agents/import",
    auth: "session",
    roles: OPS,
    summary:
      "Import a send-up file (agents with their skills) as drafts: merged into the agents they came from here, or new",
    body: z.strictObject({
      /** The file as the export gave it (core's `AgentCopyFile`): uploaded from the web. */
      file: z.unknown().optional(),
      /**
       * Or where to fetch it: the export's signed download link on the other Mezonas environment
       * (or this one's), so the file never passes through a model (the MCP tool).
       */
      url: z.url().max(4000).optional(),
      /** The client new client agents land in; agents with a counterpart here land on it. */
      clientId: ApiId.optional(),
      /** The merge view's choices, by agent slug, for conflicts an earlier try sent back. */
      resolutions: z.record(z.string(), z.array(ResolutionSchema).max(500)).optional(),
    }),
    response: AgentImportResult,
  }),
  // Environments (docs/environments-plan.md §5): a production export pulled down into the client's
  // stand-in on staging, published there. Refusals are 422 `import_refused`; edits in the stand-in
  // since its last pull are 409 `unsent_changes` (`details.agents`), and `force` goes ahead.
  opsAgentPull: defineRoute({
    method: "POST",
    path: "/api/ops/agents/pull",
    auth: "session",
    roles: OPS,
    summary:
      "Pull a production export into that client's stand-in client on staging (made on the first pull), published there",
    body: z.strictObject({
      /** The export's download link (production's `agent_export` answer). */
      url: z.url().max(4000).optional(),
      /** Or the file itself, as the export gave it (exactly one of `url` and `file`). */
      file: z.unknown().optional(),
      /**
       * Or a production agent's id, fetched over the production link where it is set up
       * (docs/environment-link-plan.md). Exactly one of `url`, `file` and `productionAgentId`.
       */
      productionAgentId: ApiId.optional(),
      /** Replace the stand-in's copies although they have changes made since the last pull. */
      force: z.boolean().optional(),
    }),
    response: z.object({
      client: z.object({ id: ApiId, name: z.string(), created: z.boolean() }),
      agents: z.array(
        z.object({
          slug: z.string(),
          name: z.string(),
          agentId: ApiId,
          versionId: ApiId.nullable(),
          version: z.number().int().nullable(),
          landed: z.enum(["new", "replaced", "unchanged"]),
          stage: z.string().nullable(),
          published: z.boolean(),
          /** Why it stayed a draft. */
          notPublished: z.string().nullable(),
        }),
      ),
      /** Connectors the agents use that the stand-in has no connection of: add one there. */
      missingConnections: z.array(z.string()),
      /** The personas made for the agents' people roles. */
      personas: z.array(z.object({ role: z.string(), contactId: ApiId, name: z.string() })),
      swaps: z.object({
        schedulesOff: z.number().int(),
        emailIntake: z.number().int(),
        approver: z.number().int(),
        browserScripts: z.number().int(),
      }),
      testCases: z.number().int(),
      /** Browser scripts the stand-in has no browser login for. */
      skippedBrowserScripts: z.array(z.string()),
      /** What to do next, in words (connect a kind, then pull again). */
      notes: z.array(z.string()),
    }),
  }),
  // The production link (docs/environment-link-plan.md): staging reaches production's `EnvLink`
  // entrypoint through its PRODUCTION service binding, as the signed-in operator. Off (409
  // `link_off`) where the binding or ENV_LINK_KEY is missing, and on production itself.
  opsProductionClients: defineRoute({
    method: "GET",
    path: "/api/ops/production/clients",
    auth: "session",
    roles: OPS,
    summary: "The production clients this operator serves there, over the production link",
    response: z.object({ clients: z.array(z.object({ id: ApiId, name: z.string() })) }),
  }),
  opsAgentSend: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/send",
    auth: "session",
    roles: OPS,
    summary:
      "Send a client agent and its handoff group to a production client over the production link, landed there as drafts as Bring in lands them",
    params: IdParams,
    body: z.strictObject({
      /** The production client the agents land in. */
      clientId: ApiId,
      /** Every agent of the group at its newest version, a draft ahead of live included. */
      drafts: z.boolean().optional(),
      /** The merge view's choices, by agent slug, for conflicts an earlier send answered. */
      // DECISION: the send takes the import's choices too, so conflicts are settled in the same
      // sheet rather than by falling back to the file.
      resolutions: z.record(z.string(), z.array(ResolutionSchema).max(500)).optional(),
    }),
    response: AgentImportResult,
  }),
  opsAgentImportPublish: defineRoute({
    method: "POST",
    path: "/api/ops/agents/import/publish",
    auth: "session",
    roles: OPS,
    summary:
      "Publish the drafts one import made, together in one transaction, each agent as its own new version",
    body: z.strictObject({
      versions: z
        .array(z.strictObject({ agentId: ApiId, versionId: ApiId }))
        .min(1)
        .max(50),
    }),
    response: z.object({ versions: z.array(VersionSummary) }),
  }),
  opsOperation: defineRoute({
    method: "PATCH",
    path: "/api/ops/agents/:id/operation",
    auth: "session",
    roles: OPS,
    summary: "A client agent's bindings, approver and service name (not a new version)",
    params: IdParams,
    body: z.strictObject({
      bindings: z.record(z.string(), ApiId).optional(),
      approver: z.enum(["client_admin", "operator"]).nullable().optional(),
      serviceName: z.string().max(200).nullable().optional(),
      serviceDescription: z.string().max(2000).nullable().optional(),
    }),
    response: z.object({ agent: AgentSummary }),
  }),
  opsActivate: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/activate",
    auth: "session",
    roles: OPS,
    summary: "Activate a client agent, or answer every reason it can't run yet",
    params: IdParams,
    response: z.object({ agent: AgentSummary }),
  }),
  opsPause: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/pause",
    auth: "session",
    roles: OPS,
    summary: "Pause a client agent: no new runs; running ones finish",
    params: IdParams,
    response: z.object({ agent: AgentSummary }),
  }),
  opsRetire: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/retire",
    auth: "session",
    roles: OPS,
    summary: "Retire a client agent: it never runs again; its history stays",
    params: IdParams,
    response: z.object({ agent: AgentSummary }),
  }),
  opsActivation: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/activation",
    auth: "session",
    roles: OPS,
    summary: "Whether a client agent can be activated, every reason it can't, what it must bind",
    params: IdParams,
    response: z.object({
      ready: z.boolean(),
      problems: z.array(z.string()),
      /** Connectors its live (else latest) version needs bound. */
      requiredConnectors: z.array(z.string()),
      /**
       * The latest test run of its live version, if any, so the page can poll while one is going
       * (docs/plan.md §1.16).
       */
      testRun: z
        .object({ id: z.string(), status: RunStatusSchema, createdAt: Timestamp })
        .nullable(),
    }),
  }),
  opsAgentSkills: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/skills",
    auth: "session",
    roles: OPS,
    summary: "Skills this agent may use (built-in, shared, and its client's own) with settings",
    params: IdParams,
    response: z.object({ skills: z.array(SkillOption) }),
  }),
  opsVersionDiff: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/versions/:vid/diff",
    auth: "session",
    roles: OPS,
    summary: "What a version changed against its parent (or another version of the agent)",
    params: AgentVersionParams,
    query: z.object({ against: ApiId.optional() }),
    response: BundleDiff.extend({ from: VersionSummary.nullable(), to: VersionSummary }),
  }),
  opsCustomizations: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/customizations",
    auth: "session",
    roles: OPS,
    summary: "A client agent's customizations: its live (else latest) version against its base",
    params: IdParams,
    response: BundleDiff.extend({
      /** The base template version (null when the agent has no template). */
      base: VersionSummary.nullable(),
      version: VersionSummary.nullable(),
    }),
  }),
  opsUsedBy: defineRoute({
    method: "GET",
    path: "/api/ops/templates/:id/used-by",
    auth: "session",
    roles: OPS,
    summary: "The client agents forked from a template: base version, behind, customizations",
    params: IdParams,
    response: z.object({
      templateLiveVersion: z.number().int().nullable(),
      agents: z.array(
        z.object({
          agent: AgentSummary,
          client: z.object({ id: z.string(), name: z.string() }),
          version: z.number().int().nullable(),
          baseVersion: z.number().int().nullable(),
          behind: z.number().int(),
          customizations: z.number().int(),
          /** Open conflicts an update to the template's live version would raise. */
          conflicts: z.number().int().nullable(),
        }),
      ),
    }),
  }),
  opsUpdatePreview: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/update-preview",
    auth: "session",
    roles: OPS,
    summary:
      "A template update for a client agent: base, client and template bundles and the merge's conflicts",
    params: IdParams,
    response: MergeInputs.extend({
      /** The template the update comes from. */
      template: AgentSummary,
    }),
  }),
  opsUpdate: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/update",
    auth: "session",
    roles: OPS,
    summary:
      "Apply a template update: the merge with every conflict resolved, saved as the client agent's draft",
    params: IdParams,
    body: z.strictObject({
      resolutions: z.array(ResolutionSchema).max(500),
      changeNote: Note.optional(),
    }),
    response: z.object({ version: VersionSummary }),
  }),
  opsPromotePreview: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/promote-preview",
    auth: "session",
    roles: OPS,
    summary:
      "Promote a client agent's changes: base, template and stripped client bundles, what stays with the client",
    params: IdParams,
    query: z.object({ version: ApiId.optional() }),
    response: MergeInputs.extend({
      template: AgentSummary,
      /** The client version promoted (its bundle, stripped, is `theirs.bundle`). */
      client: VersionSummary,
      /** Client-specific values left out: the stripped bundle against the client version. */
      leftOut: z.array(BundleChangeSchema),
    }),
  }),
  opsPromote: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/promote",
    auth: "session",
    roles: OPS,
    summary: "Promote a client agent's changes (all or selected) into a new template draft",
    params: IdParams,
    body: z.strictObject({
      versionId: ApiId.optional(),
      /** Ids from core's `selectableBetween(base, stripped)`; omitted: every change. */
      changes: z.array(z.string().max(2000)).max(1000).optional(),
      resolutions: z.array(ResolutionSchema).max(500),
      changeNote: Note.optional(),
      releaseNote: Note.optional(),
    }),
    response: z.object({ template: AgentSummary, version: VersionSummary }),
  }),
  opsDetach: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/detach",
    auth: "session",
    roles: OPS,
    summary: "Detach a client agent from its template: it keeps its history, takes no updates",
    params: IdParams,
    response: z.object({ agent: AgentSummary }),
  }),
  opsRelink: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/relink",
    auth: "session",
    roles: OPS,
    summary: "Re-link a client agent to a published template version as its new base",
    params: IdParams,
    body: z.strictObject({ templateVersionId: ApiId }),
    response: z.object({ agent: AgentSummary, version: VersionSummary }),
  }),
  opsRunAgent: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/run",
    auth: "session",
    roles: OPS,
    summary: "Start a manual or command workflow of an active client agent",
    params: IdParams,
    body: z.strictObject({ workflow: z.string().min(1), input: z.unknown().optional() }),
    response: z.object({ runId: z.string() }),
  }),
  opsTestRun: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/versions/:vid/test-run",
    auth: "session",
    roles: OPS,
    summary:
      "Test-run a version (never writes): a client agent on its client's data, a template as its test copy in the Sandbox client or in a chosen client it serves",
    params: AgentVersionParams,
    body: z.strictObject({
      workflow: z.string().min(1),
      payload: z.unknown().optional(),
      /** A template only: the served client whose data it runs on (default: the Sandbox). */
      clientId: ApiId.optional(),
      /**
       * A test of some of the steps (docs/plan.md §1.185): the first and last top-level step to
       * run, and what the steps before the first are taken to have produced, by step id.
       */
      range: z
        .strictObject({
          from: z.string().min(1).max(100).optional(),
          to: z.string().min(1).max(100).optional(),
          given: z.record(z.string().min(1).max(100), z.unknown()).optional(),
        })
        .optional(),
      /**
       * A client agent only: the run is a sandbox run (docs/plan.md §1.243), listed in the client's
       * sandbox on both sides, with what it would have changed and sent.
       */
      sandbox: z.literal(true).optional(),
      /**
       * Owner, 2026-11-27: the people in the test. `ask_me` (the Sandbox only): every message goes
       * to the operator who started it (or the Sandbox's delivery setting), and the run waits for
       * their answers, approvals and decisions; approved writes are still never made. `skip`
       * (default): messages are composed and not sent, and approvals read as given.
       */
      people: z.enum(["ask_me", "skip"]).optional(),
      /**
       * Owner, 2026-12-04: the run's test people, in any client: people from the client's list or
       * one-off testers for this run. Its emails, texts and calls go out only to them; anyone else
       * is held. An external person needs their own `confirmExternal: true` (422 without it).
       */
      testPeople: z.array(TestPersonPick).max(TEST_PEOPLE_MAX).optional(),
    }),
    // For a template, the run belongs to its test copy: agentId and versionId name that copy.
    response: z.object({
      runId: z.string(),
      agentId: z.string(),
      versionId: z.string(),
      /** Owner, 2026-12-04: who the run may reach (absent: nobody, it sends nothing). */
      mayReach: MayReach.optional(),
    }),
  }),
  opsClientEvents: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/events",
    auth: "session",
    roles: OPS,
    summary:
      "A client's most recent events of one type, newest first, to use as a test run's trigger payload (never a test run's)",
    params: IdParams,
    query: z.object({
      type: z.string().trim().min(1).max(200),
      limit: z.coerce.number().int().min(1).max(50).optional(),
    }),
    response: z.object({ events: z.array(RecentEvent) }),
  }),
  // Audit 4.6: events set aside after failing to dispatch, and giving them back to the sweep.
  opsSetAsideEvents: defineRoute({
    method: "GET",
    path: "/api/ops/clients/:id/events/set-aside",
    auth: "session",
    roles: OPS,
    summary:
      "A client's events set aside after failing to dispatch: how many, the oldest, and the 50 set aside last with their error",
    params: IdParams,
    response: z.object({
      count: z.number().int(),
      oldest: NullableTimestamp,
      events: z.array(
        z.object({
          id: z.string(),
          type: z.string(),
          createdAt: Timestamp,
          setAsideAt: Timestamp,
          attempts: z.number().int(),
          error: z.string().nullable(),
        }),
      ),
    }),
  }),
  opsRetrySetAsideEvents: defineRoute({
    method: "POST",
    path: "/api/ops/clients/:id/events/set-aside/retry",
    auth: "session",
    roles: OPS,
    summary:
      "Give a client's set-aside events back to the dispatcher (the ones named, or the 100 set aside first); their runs start once per event",
    params: IdParams,
    body: z.strictObject({ eventIds: z.array(ApiId).min(1).max(100).optional() }),
    response: z.object({ retried: z.number().int() }),
  }),
  opsEventCatalog: defineRoute({
    method: "GET",
    path: "/api/ops/catalog/events",
    auth: "session",
    roles: OPS,
    summary: "Event types a trigger can name, with sample payloads",
    response: z.object({
      events: z.array(
        z.object({
          type: z.string(),
          description: z.string(),
          subjectType: z.string().nullable(),
          /** The payload's JSON Schema: what `{{trigger.…}}` can reference. */
          payload: JsonSchema,
          sample: z.unknown(),
          /**
           * The connector that emits it (`zoho_crm`), so the builder offers it only where that
           * connector is connected; null or absent for the platform's own events.
           */
          connector: z.string().nullable().optional(),
        }),
      ),
    }),
  }),
  opsBuilderCatalog: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/builder-catalog",
    auth: "session",
    roles: OPS,
    summary: "What the workflow builder needs for an agent: skills with schemas, tools, connectors",
    params: IdParams,
    response: BuilderCatalog,
  }),
  // Step model (docs/step-model-plan.md §10c, §13c; stream B): the actions a Do step's Uses picker
  // offers, grouped by connector and by area, with each action's kind and fields.
  opsActionCatalog: defineRoute({
    method: "GET",
    path: "/api/ops/agents/:id/action-catalog",
    auth: "session",
    roles: OPS,
    summary: "The actions a step can use, by connector and by area (the Uses picker)",
    params: IdParams,
    response: ActionCatalog,
  }),
  // Step model (docs/step-model-plan.md §5, "Suggest"): the AI icon on a step's form and beside each
  // field. Wave 1 fixes the call's shape; the answer is wave 2's (stream F), so the server returns
  // the step unchanged and says so.
  opsStepSuggest: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/suggest",
    auth: "session",
    roles: OPS,
    summary:
      "Suggest a step's settings: from what you tell it, the default, or a fix for what is flagged",
    params: IdParams,
    body: StepSuggestRequest,
    response: StepSuggestion,
  }),
  // Step model, stream F (docs/step-model-plan.md §5): rules and AI written in a step are stored
  // behind it as the agent's skill when the workflow is saved; Save as skill names them.
  opsStepSkillsStore: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/step-skills",
    auth: "session",
    roles: OPS,
    summary: "Store the rules and the AI written in a workflow's steps behind them, as skills",
    params: IdParams,
    body: StepSkillsStoreRequest,
    response: StepSkillsStored,
  }),
  // One checker (staging, 2026-11-28): the step builder asks the server what would stop its draft
  // publishing, rather than checking it in the browser with what the browser loaded. Read only.
  opsWorkflowCheck: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/workflow-check",
    auth: "session",
    roles: OPS,
    summary: "What would stop a workflow's unsaved draft publishing, as a save would say it",
    params: IdParams,
    body: WorkflowCheckRequest,
    response: z.object({ errors: z.array(ValidationErrorSchema) }),
    readOnly: true,
  }),
  opsStepSaveAsSkill: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/save-as-skill",
    auth: "session",
    roles: OPS,
    summary: "Save a step's rules or AI as a skill in the library; the step then uses it",
    params: IdParams,
    body: StepSaveAsSkillRequest,
    response: StepSavedAsSkill,
  }),
  // The builder on one screen, F7 (docs/plan.md §1.170): an automation opens in the same builder.
  opsAutomationBuilderCatalog: defineRoute({
    method: "GET",
    path: "/api/ops/automations/:id/builder-catalog",
    auth: "session",
    roles: OPS,
    summary:
      "What the builder needs for an automation's steps: skills with schemas, tools, connectors",
    params: IdParams,
    response: BuilderCatalog,
  }),
  opsRuns: defineRoute({
    method: "GET",
    path: "/api/ops/runs",
    auth: "session",
    roles: OPS,
    summary: "Runs across the clients served",
    // v0.12 W1-E: RunFilter as query parameters, `perDay=1`, `groupBy=error` (docs/plan.md §1.40).
    query: OpsRunsQuery,
    response: z.object({
      runs: z.array(OpsRun),
      agents: z.array(OpsAgentRef),
      perDay: RunsPerDay.optional(),
      groups: z.array(RunErrorGroup).optional(),
      /** R2: the records `about` names, by what their runs kept ("Acme Supply"). */
      about: z.array(RunAboutName).optional(),
      /** Paging: pass as `before` for the next page; null on the last one. */
      next: z.string().nullable().optional(),
    }),
  }),
  opsRun: defineRoute({
    method: "GET",
    path: "/api/ops/runs/:id",
    auth: "session",
    roles: OPS,
    summary: "A run: steps, tool calls, changes to tools, inbox items, cost",
    params: IdParams,
    response: z.object({
      run: OpsRun,
      steps: z.array(OpsStep),
      toolCalls: z.array(OpsToolCall),
      actions: z.array(OpsAction),
      inbox: z.array(OpsInboxItem),
      agent: OpsAgentRef.nullable(),
      /** The version's number and the workflow that ran (its steps name the run's nodes). */
      version: z.number().int().nullable(),
      workflow: z
        .object({ slug: z.string(), name: z.string(), definition: z.unknown() })
        .nullable(),
      // v0.13 W2-I: the run's oversight decisions, oldest first (ARCHITECTURE §10.11).
      oversight: z.array(OversightDecisionView).optional(),
      /** The records the steps cite (`sources`), by id: "Northline Panel Supply · 20418". */
      sourceNames: SourceNames.optional(),
      // Wave 6 (§1.86 "Run audit (wave 6)"): the owner's check on each attempt at a v4 read,
      // skill or write step, by node then attempt (match a step by `nodeId`); none for v3 runs.
      ownerChecks: z.array(OwnerCheckView).optional(),
      /** Wave 6: the run's place in the audit queue and its marks, newest first. */
      audit: RunAuditState.optional(),
      // Skill model (2026-11-10), wave A: each step's skill kind and write label, by step id.
      stepFacts: z.record(z.string(), StepModelFacts).optional(),
      // Hand off (2026-11-11): the run that handed this one off.
      handedOffFrom: RunHandoffView.optional(),
      // Owner, 2026-11-28: the area owner the run was watched by (the "Agent run" tab).
      owner: RunOwnerView.nullable().optional(),
      /** Owner, 2026-12-04: a test run's test people, who it may reach; absent: it sends nothing. */
      mayReach: MayReach.optional(),
    }),
  }),
  // Speed run 6.2: what a run page polls; it reloads the full view (`opsRun`) only on a change.
  opsRunStatus: defineRoute({
    method: "GET",
    path: "/api/ops/runs/:id/status",
    auth: "session",
    roles: OPS,
    summary:
      "A run's status and a key that changes when anything its page shows changes, for polling",
    params: IdParams,
    response: OpsRunStatus,
  }),
  // Wave 6 (§1.86 "Run audit (wave 6)"): one run's whole trail as one file for an auditor.
  opsRunExport: defineRoute({
    method: "GET",
    path: "/api/ops/runs/:id/export",
    auth: "session",
    roles: OPS,
    summary:
      "A run's whole trail as one file: printable HTML or JSON; AI calls' prompts and answers only with modelCalls=1",
    params: IdParams,
    query: RunExportQuery,
    response: RunExportFile,
  }),
  opsInbox: defineRoute({
    method: "GET",
    path: "/api/ops/inbox",
    auth: "session",
    roles: OPS,
    summary: "The operator inbox (or every item of the clients served)",
    query: z.object({
      client: ApiId.optional(),
      status: InboxStatusSchema.default("open"),
      assigned: z.enum(["operator", "all"]).default("operator"),
    }),
    response: z.object({
      items: z.array(OpsInboxItem),
      agents: z.array(OpsAgentRef),
      /** S5.6: the records the items cite (`sources`), by id, so a receipt reads as its name. */
      sourceNames: SourceNames.optional(),
    }),
  }),
  opsSkills: defineRoute({
    method: "GET",
    path: "/api/ops/skills",
    auth: "session",
    roles: OPS,
    summary: "The skills library: built-in, shared and the clients' own skills, with used-by",
    query: z.object({ client: ApiId.optional() }),
    response: z.object({
      skills: z.array(SkillListItem),
      /** What the skill editor picks tools from, grouped under the connectors. */
      tools: z.array(ToolSpec),
      connectors: z.array(z.object({ id: z.string(), name: z.string() })),
    }),
  }),
  opsCreateSkill: defineRoute({
    method: "POST",
    path: "/api/ops/skills",
    auth: "session",
    roles: OPS,
    summary: "A new operator skill (shared, or for one client) with its v1 draft",
    body: z.strictObject({
      clientId: ApiId.optional(),
      definition: z.unknown(),
      changeNote: Note.optional(),
    }),
    response: z.object({ skill: SkillListItem, version: SkillVersionView }),
  }),
  opsCloneSkill: defineRoute({
    method: "POST",
    path: "/api/ops/skills/:id/clone",
    auth: "session",
    roles: OPS,
    summary:
      "Clone a skill (a built-in by its id, an operator skill by its row) into a new operator skill draft",
    // A built-in is addressed by its skill id (`docs.extract`), an operator skill by its row id.
    params: z.object({ id: z.string().min(1).max(200) }),
    body: z.strictObject({ clientId: ApiId.optional() }),
    response: z.object({ skill: SkillListItem, version: SkillVersionView }),
  }),
  opsSkill: defineRoute({
    method: "GET",
    path: "/api/ops/skills/:id",
    auth: "session",
    roles: OPS,
    summary: "An operator skill with its versions and the agents that use it",
    params: IdParams,
    response: z.object({
      skill: SkillListItem,
      versions: z.array(SkillVersionView),
      usedBy: z.array(SkillUse),
    }),
  }),
  opsSaveSkillVersion: defineRoute({
    method: "POST",
    path: "/api/ops/skills/:id/versions",
    auth: "session",
    roles: OPS,
    summary: "Save a new draft version of an operator skill",
    params: IdParams,
    body: z.strictObject({
      definition: z.unknown(),
      parentVersionId: ApiId.optional(),
      changeNote: Note.optional(),
    }),
    response: z.object({ version: SkillVersionView }),
  }),
  opsPublishSkill: defineRoute({
    method: "POST",
    path: "/api/ops/skills/:id/versions/:vid/publish",
    auth: "session",
    roles: OPS,
    summary: "Publish a skill version: agents that name the skill without a version use it",
    params: z.object({ id: ApiId, vid: ApiId }),
    response: z.object({ version: SkillVersionView }),
  }),
  opsRollbackSkill: defineRoute({
    method: "POST",
    path: "/api/ops/skills/:id/rollback",
    auth: "session",
    roles: OPS,
    summary: "Roll a skill back: an older version copied as a new one and published",
    params: IdParams,
    body: z.strictObject({ versionId: ApiId }),
    response: z.object({ version: SkillVersionView }),
  }),
  opsDraftAgent: defineRoute({
    method: "POST",
    path: "/api/ops/agents/draft",
    auth: "session",
    roles: OPS,
    summary: "The Builder drafts a new template (or a client agent) from a description",
    body: z.strictObject({
      description: z.string().trim().min(1).max(4000),
      clientId: ApiId.optional(),
      name: z.string().max(200).optional(),
      role: z.string().max(200).optional(),
      /**
       * docs/plan.md §1.165: a draft that runs as it is. Where the catalog lacks a part, a person
       * does it in this version (a person step, never a missing step), and the part is a gap.
       */
      worksFirst: z.boolean().optional(),
      /** Documents the Builder reads with the description (`DraftFiles`), never stored. */
      files: DraftFiles.optional(),
    }),
    response: BuilderOutcome.extend({
      agent: AgentSummary,
      version: VersionSummary,
      /** A template that already does most of the job, when the Builder found one. */
      startFromTemplate: z
        .object({ id: z.string(), slug: z.string(), name: z.string() })
        .nullable(),
      /** docs/builder-plan.md §4: the decisions the Builder made to draft it, for its build. */
      decisions: z.array(DecisionDraft).optional(),
      /**
       * F-C (docs/builder-plan.md §12.4): for each of `gaps`, in order, the draft's step the
       * Builder said stands for it, or null.
       */
      gapSteps: z.array(z.string().nullable()).optional(),
      ...BuilderOffers,
    }),
  }),
  opsReviseAgent: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/revise",
    auth: "session",
    roles: OPS,
    summary: "The Builder revises an agent from an instruction or a client's request",
    params: IdParams,
    body: z
      .strictObject({
        instruction: z.string().trim().min(1).max(4000).optional(),
        /** Default: the agent's latest version. */
        fromVersionId: ApiId.optional(),
        /** A client's change request handed to the Builder. */
        requestId: ApiId.optional(),
      })
      .refine((b) => b.instruction !== undefined || b.requestId !== undefined, {
        message: "give an instruction or a request",
      }),
    response: BuilderOutcome.extend({
      version: VersionSummary,
      diff: BundleDiff,
      /** v0.19 (§10.15): the draft's class by code: `never` loosens or widens. */
      changeClass: z
        .object({ class: z.enum(["none", "process", "never"]), reasons: z.array(z.string()) })
        .optional(),
      ...BuilderOffers,
    }),
  }),
  opsDiscardAgent: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/discard",
    auth: "session",
    roles: OPS,
    summary: "Discard an agent that was never published (e.g. an unwanted Builder draft)",
    params: IdParams,
    response: z.object({ agent: AgentSummary }),
  }),
  opsRestoreAgent: defineRoute({
    method: "POST",
    path: "/api/ops/agents/:id/restore",
    auth: "session",
    roles: OPS,
    summary: "Bring a discarded draft back",
    params: IdParams,
    response: z.object({ agent: AgentSummary }),
  }),
  opsResolveInbox: defineRoute({
    method: "POST",
    path: "/api/ops/inbox/:id/resolve",
    auth: "session",
    roles: OPS,
    summary: "Resolve an operator item (or a delegated approval); resumes the waiting run",
    params: IdParams,
    body: ResolveBody,
    response: z.object({ item: OpsInboxItem }),
  }),
} as const;

export const portalRoutes = {
  portalOverview: defineRoute({
    method: "GET",
    path: "/api/overview",
    auth: "session",
    roles: CLIENT,
    summary: "Your services, what needs you, recent runs",
    response: z.object({
      client: z.object({ id: z.string(), name: z.string() }),
      services: z.array(ServiceSummary),
      needsYou: z.object({ inbox: z.number().int() }),
      recentRuns: z.array(PortalRunSummary),
      /** The supervisor's latest summary and its open findings for the client admin (§1.28). */
      health: PortalHealth.default({ summary: null, findings: [] }),
    }),
  }),
  portalInbox: defineRoute({
    method: "GET",
    path: "/api/inbox",
    auth: "session",
    roles: CLIENT,
    summary: "Your inbox (client users: items assigned to them)",
    query: z.object({
      status: InboxStatusSchema.default("open"),
      kind: InboxKindSchema.optional(),
      // v0.12 W1-D: open items leave "waiting" while snoozed; `snoozed` lists them.
      view: z.enum(["waiting", "snoozed"]).optional(),
    }),
    response: z.object({
      items: z.array(PortalInboxItem),
      /** S5.6: the records the items cite (`sources`), by id, so a receipt reads as its name. */
      sourceNames: SourceNames.optional(),
    }),
  }),
  portalResolveInbox: defineRoute({
    method: "POST",
    path: "/api/inbox/:id/resolve",
    auth: "session",
    roles: CLIENT,
    summary: "Approve, reject or answer an item; resumes the waiting run",
    params: IdParams,
    body: ResolveBody,
    response: z.object({ item: PortalInboxItem }),
  }),
  portalRuns: defineRoute({
    method: "GET",
    path: "/api/runs",
    auth: "session",
    roles: CLIENT,
    summary: "Runs of your services (never test runs)",
    // v0.12 W1-E: RunFilter without the back office's keys (docs/plan.md §1.40).
    query: PortalRunsQuery,
    response: z.object({
      runs: z.array(PortalRunSummary),
      perDay: RunsPerDay.optional(),
      /** R2: the records `about` names, from the rows the client's timeline shows. */
      about: z.array(RunAboutName).optional(),
    }),
  }),
  portalRun: defineRoute({
    method: "GET",
    path: "/api/runs/:id",
    auth: "session",
    roles: CLIENT,
    summary: "A run's client timeline: visible steps, approvals, changes to your tools",
    params: IdParams,
    response: z.object({
      run: PortalRunSummary,
      steps: z.array(TimelineStep),
      /** The records the steps cite (`sources`), by id: "Northline Panel Supply · 20418". */
      sourceNames: SourceNames.optional(),
      approvals: z.array(
        z.object({
          id: z.string(),
          title: z.string(),
          status: InboxStatusSchema,
          approved: z.boolean().nullable(),
          by: z.object({ id: z.string(), name: z.string().nullable() }).nullable(),
          resolvedAt: NullableTimestamp,
          // P-6: we stepped in on the client's behalf (docs/plan.md §1.68).
          steppedIn: SteppedIn.nullable().optional(),
        }),
      ),
      actions: z.array(
        z.object({
          id: z.string(),
          tool: z.string(),
          description: z.string(),
          display: ChangeDisplayView.nullable().optional(),
          status: z.string(),
          // S4.5: not made because nobody answered its approval in time (`rejected`, by no one).
          expired: z.boolean().optional(),
          executedAt: NullableTimestamp,
          // Step panel (§1.95): the step that made it, and the record before and the change (the
          // signer's edit when there was one), as the Inbox shows them.
          stepRunId: z.string().nullable().optional(),
          before: z.unknown().optional(),
          input: z.unknown().optional(),
        }),
      ),
    }),
  }),
  // Speed run 6.2: what a run page polls; it reloads `portalRun` only when `changeKey` changes.
  portalRunStatus: defineRoute({
    method: "GET",
    path: "/api/runs/:id/status",
    auth: "session",
    roles: CLIENT,
    summary: "A run's status and when it last changed, for a run page to poll",
    params: IdParams,
    response: z.object({
      id: z.string(),
      status: RunStatusSchema,
      waitingOnYou: z.boolean(),
      /** The latest time anything on the run's page moved (its steps, items, changes, talks). */
      updatedAt: Timestamp,
      /** Changes whenever anything the run page shows changes, timestamps or not. */
      changeKey: z.string(),
    }),
  }),
  portalConnections: defineRoute({
    method: "GET",
    path: "/api/connections",
    auth: "session",
    roles: CLIENT,
    summary: "Offered tools, their connections, what agents may do in each, who uses them",
    response: z.object({ connections: z.array(PortalConnection) }),
  }),
  portalTightenPermissions: defineRoute({
    method: "PATCH",
    path: "/api/connections/:id/permissions",
    auth: "session",
    roles: ["client_admin"],
    summary: "Tighten what agents may do in a connected tool (never loosen)",
    params: IdParams,
    body: MatrixEdit,
    response: z.object({ connection: PortalConnection }),
  }),
  portalAuthorize: defineRoute({
    method: "POST",
    path: "/api/connections/:connector/authorize",
    auth: "session",
    roles: ["client_admin", "client_user"],
    summary:
      "Sign in to an offered tool: connects it, or answers where the provider's sign-in starts (a URL, or a link widget to open)",
    params: z.object({ connector: ConnectorId }),
    query: PortalAuthorizeQuery,
    response: z.object({
      connection: PortalConnection,
      redirectUrl: z.string().nullable(),
      // v0.12 bankfeed: Plaid Link, opened in the page, in place of a redirect.
      link: LinkStartView.nullable().optional(),
    }),
  }),
  portalAuthorizeCallback: defineRoute({
    method: "POST",
    path: "/api/connections/:connector/callback",
    auth: "session",
    roles: ["client_admin", "client_user"],
    summary:
      "Finish signing in to a tool: the provider's callback parameters, checked against the state",
    params: z.object({ connector: ConnectorId }),
    body: OAuthCallbackBody,
    response: z.object({ connection: PortalConnection }),
  }),
  portalWebhook: defineRoute({
    method: "GET",
    path: "/api/connections/:id/webhook",
    auth: "session",
    roles: ["client_admin"],
    summary: "A webhook connection's hooks with their URLs, and where outbound events go",
    params: IdParams,
    response: PortalWebhookSetup,
  }),
  portalWebhookAddHook: defineRoute({
    method: "POST",
    path: "/api/connections/:id/webhook/hooks",
    auth: "session",
    roles: ["client_admin"],
    summary: "Make an inbound hook: a URL with its own secret to paste into a Zap",
    params: IdParams,
    body: z.strictObject({ name: z.string().trim().min(1).max(80) }),
    response: PortalWebhookSetup,
  }),
  portalWebhookRemoveHook: defineRoute({
    method: "DELETE",
    path: "/api/connections/:id/webhook/hooks/:hookId",
    auth: "session",
    roles: ["client_admin"],
    summary: "Remove an inbound hook: deliveries to it are refused from now on",
    params: z.object({ id: ApiId, hookId: ApiId }),
    response: PortalWebhookSetup,
  }),
  portalWebhookOutbound: defineRoute({
    method: "PUT",
    path: "/api/connections/:id/webhook/outbound",
    auth: "session",
    roles: ["client_admin"],
    summary: "Set (or clear) the https URL outbound events are sent to, e.g. a Zap's catch hook",
    params: IdParams,
    body: z.strictObject({ url: z.string().max(2048).nullable() }),
    response: PortalWebhookSetup,
  }),
  portalUploads: defineRoute({
    method: "POST",
    path: "/api/uploads",
    auth: "session",
    roles: CLIENT,
    summary:
      "Upload files (multipart, field `files`): PDFs and images become documents, a CSV of purchases becomes transactions; `for=chat` keeps PDFs and images quiet for a message (§1.110), `for=try` for a test in the sandbox",
    query: z.object({ for: z.enum(["chat", "try"]).optional() }),
    response: z.object({ results: z.array(UploadResult) }),
  }),
  portalDocuments: defineRoute({
    method: "GET",
    path: "/api/documents",
    auth: "session",
    roles: CLIENT,
    summary: "Recent documents: uploaded and forwarded",
    query: z.object({ limit: z.coerce.number().int().min(1).max(200).optional() }),
    response: z.object({ documents: z.array(DocumentSummary) }),
  }),
  portalDocument: defineRoute({
    method: "GET",
    path: "/api/documents/:id",
    auth: "session",
    roles: CLIENT,
    summary: "A document: a 5-minute link to the file and its latest extraction",
    params: IdParams,
    response: DocumentDetail,
  }),
  portalForwarding: defineRoute({
    method: "GET",
    path: "/api/connections/upload/forwarding",
    auth: "session",
    roles: CLIENT,
    summary: "Your private forwarding address, who may forward to it, and what arrived",
    response: z.object({ forwarding: ForwardingView }),
  }),
  portalForwardingSenders: defineRoute({
    method: "PUT",
    path: "/api/connections/upload/senders",
    auth: "session",
    roles: ["client_admin"],
    summary: "Set who may forward to your address: email addresses or domains",
    body: z.strictObject({ allowed: z.array(z.string().min(1).max(254)).max(100) }),
    response: z.object({ forwarding: ForwardingView }),
  }),
  portalDisconnect: defineRoute({
    method: "DELETE",
    path: "/api/connections/:id",
    auth: "session",
    roles: ["client_admin", "client_user"],
    summary: "Disconnect a tool: agents can no longer use it; its permissions are kept",
    params: IdParams,
    response: z.object({ connection: PortalConnection }),
  }),
  portalGmailTestSend: defineRoute({
    method: "POST",
    path: "/api/connections/gmail/test-send",
    auth: "session",
    roles: CLIENT,
    summary:
      "Send one test email from the connected Gmail to that same mailbox (the client admin, or the person who connected it); at most one a minute",
    // Nothing to choose: the recipient is always the connection's own address. Strict, so a body
    // that tries to name one (or anything else) is refused.
    body: GmailTestSendBody,
    response: z.object({ to: z.string(), sentAt: Timestamp }),
  }),
} as const;

/** Every route the API serves through the contract (ARCHITECTURE §14); later milestones add theirs. */
export const routes = {
  health: defineRoute({
    method: "GET",
    path: "/api/health",
    auth: "public",
    roles: [],
    summary: "Liveness",
    response: HealthResponse,
  }),
  ready: defineRoute({
    method: "GET",
    path: "/api/ready",
    auth: "public",
    roles: [],
    summary:
      "Readiness: the database answers through the Worker's own connection, and the deployed commit",
    response: ReadyResponse,
  }),
  session: defineRoute({
    method: "GET",
    path: "/api/session",
    auth: "session",
    roles: ROLES,
    summary: "The signed-in user, their clients and the active one",
    response: SessionResponse,
  }),
  inboundHook: defineRoute({
    method: "POST",
    path: "/api/hooks/:tenantId/:hookId",
    auth: "public",
    roles: [],
    summary:
      "A delivery to a client's inbound hook (Zapier, Make, n8n): JSON or a form, with the hook's token or signature",
    params: z.object({ tenantId: ApiId, hookId: ApiId }),
    response: InboundHookResponse,
  }),
  connectors: defineRoute({
    method: "GET",
    path: "/api/connectors",
    auth: "session",
    roles: ROLES,
    summary: "The connectors this deployment offers, with the tools each gives agents",
    response: z.object({ connectors: z.array(ConnectorInfo) }),
  }),
  documentFile: defineRoute({
    method: "GET",
    path: "/api/files/:token",
    auth: "public",
    roles: [],
    summary:
      "A document's bytes through a signed, 5-minute link (where object storage can't sign its own); not JSON",
    params: z.object({ token: z.string().min(10).max(2000) }),
    response: z.unknown(),
  }),
  ...authRoutes,
  ...opsRoutes,
  ...portalRoutes,
  ...feedbackRoutes,
  ...complianceRoutes,
  // docs/plan.md §1.243: lockdown
  ...lockdownRoutes,
  ...exportRoutes,
  ...onboardingRoutes,
  // docs/plan.md §1.122: the back office's Users screen
  ...operatorRoutes,
  ...requestRoutes,
  ...languageRoutes,
  ...usageRoutes,
  ...recordRoutes,
  ...approverRuleRoutes,
  // §1.215: a client's saved match rules
  ...matchRuleRoutes,
  ...messagingRoutes,
  // docs/plan.md §1.98: signing up for texts
  ...textSignupRoutes,
  // §1.150: Sloan by email and text
  ...sloanReachRoutes,
  // docs/plan.md §1.101: Reggie, the operator's account agent
  ...reggieRoutes,
  // docs/plan.md §1.108: builds, from intake to go-live
  ...buildRoutes,
  // docs/plan.md §1.109: voice typing
  ...voiceRoutes,
  // docs/plan.md §1.121: forms, "Request info"
  ...formRoutes,
  // docs/plan.md §1.124: back office work
  ...dealRoutes,
  ...knowledgeRoutes,
  ...callRoutes,
  ...billingRoutes,
  ...reachRoutes,
  ...accessRoutes,
  ...browserRoutes,
  // Wave 4 (docs/plan.md §1.86 "Scripts (wave 4)")
  ...browserScriptRoutes,
  ...directoryRoutes,
  ...supervisorRoutes,
  ...qboRoutes,
  // v0.14 W4-B: Zoho CRM notifications
  ...zohoRoutes,
  // v0.12 bankfeed: Plaid's webhook
  ...bankfeedRoutes,
  // v0.12 W1-G: people (autonomy).
  ...peopleRoutes,
  ...voiceSampleRoutes,
  // v0.12 W1-E
  ...runControlRoutes,
  // v0.12 W1-A: go-live stages and client controls
  ...lifecycleRoutes,
  // docs/setup-plan.md (§1.206)
  ...gettingStartedRoutes,
  // docs/plan.md §1.243: a client's sandbox
  ...sandboxRoutes,
  // Owner, 2026-11-27: the Sandbox's sample company
  ...sampleCompanyRoutes,
  // docs/test-data-plan.md: test data on staging
  ...seedingRoutes,
  // v0.12 W1-B: notifications, the Table and the Weekly Table
  ...notifyRoutes,
  // §1.116: the phone app
  ...mobileRoutes,
  ...tableRoutes,
  // v0.12 W1-D: the Desk
  ...deskRoutes,
  // v0.12 W2-B: automations
  ...automationRoutes,
  // v0.12 W1-C
  ...threadRoutes,
  // v0.12 W2-D: Sloan, the account agent
  ...accountRoutes,
  // v0.12 W2-G: KPIs and the client view, credits running out, the client's audit export
  ...clientViewRoutes,
  // v0.12 W2-C: the test bench, skill tests and the agent lab
  ...testbenchRoutes,
  // v0.12 W2-F: the command center, search and plain-words questions
  ...commandCenterRoutes,
  // v0.12 W2-A: the connectors catalog
  ...connectorRoutes,
  // v0.12 W2-E
  ...triggerRoutes,
  // v0.13 W2-H: models for task skills and skill steps.
  ...modelRoutes,
  // v0.13 W2-I: run oversight decisions for the agent lab.
  ...oversightRoutes,
  // v0.19: area owners (ARCHITECTURE §10.15)
  ...ownerRoutes,
  // v0.12 W3-A: the Builder as a conversation.
  ...builderRoutes,
  // v0.14 W4-E: Google Chat
  ...gchatRoutes,
  // v0.14 W4-D: Google Sheets' picking
  ...gsheetsRoutes,
  // v0.14 W4-C: the Slack channel picker.
  ...slackRoutes,
  // §1.114: Microsoft Teams.
  ...teamsRoutes,
  // §1.114: Excel's picking.
  ...excelRoutes,
  // v0.14 capture: WhatsApp conversations and their capture.
  ...conversationRoutes,
  // v0.14 W4-A: WhatsApp through Meta (the webhook and the groups setting).
  ...whatsappMetaRoutes,
  // P-1: packs (the Purchasing area's Materials pack), docs/plan.md §1.63.
  ...packRoutes,
  // The back office's chart of accounts (docs/plan.md §1.79).
  ...ledgerRoutes,
  // Books health (docs/plan.md §1.216).
  ...booksHealthRoutes,
  // P-6: the client runs it, we step in (docs/plan.md §1.68).
  ...stepInRoutes,
  // P-7: message translation (docs/plan.md §1.69).
  ...translationRoutes,
  // P-8: US texting registration (docs/plan.md §1.70)
  ...a2pRoutes,
  // §1.100: a second factor by authenticator app, text or WhatsApp.
  ...secondFactorRoutes,
  ...phoneApprovalRoutes,
  // R4: business hours, person hours and channels (docs/plan.md §1.86).
  ...hoursRoutes,
  // R8: the Library (docs/plan.md §1.86).
  ...libraryRoutes,
  // R5: the Undo a late no is offered (docs/plan.md §1.86).
  ...undoRoutes,
  // Wave 6: the audit queue, marks, stats and sampling settings (docs/plan.md §1.86).
  ...runAuditRoutes,
  // The skill model (owner, 2026-11-10): moving a step to another version of its skill.
  ...skillModelRoutes,
  // What a skill step's model is sent, before any run (owner, 2026-11-21; docs/plan.md §1.180).
  ...promptPreviewRoutes,
  // Reshape data (owner, 2026-11-11): propose a Reshape step's mapping, and its sample values.
  ...reshapeRoutes,
  // Data in and out of files (owner, 2026-11-20): a Read table step's sample-file check.
  ...readTableRoutes,
  // Collect reports (owner, 2026-11-24): a report's sample file.
  ...collectRoutes,
  // Step model §10f: record types and custom fields.
  ...recordTypeRoutes,
  // File and email intake (owner, 2026-11-22; docs/plan.md §1.213): report profiles.
  ...intakeReportRoutes,
  // docs/plan.md §1.124: back office work
  ...workRoutes,
  // docs/plan.md §1.124.3: Your call
  ...todoRoutes,
  // docs/plan.md §1.124.4: Reggie and Autopilot
  ...autopilotRoutes,
  // docs/plan.md §1.149: onboarding v1's routes are served beside the registry (all-routes.ts).
} as const;
export type Routes = typeof routes;
