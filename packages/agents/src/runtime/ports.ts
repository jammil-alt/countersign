// What the runtime needs from storage, as interfaces. The runtime itself never imports the database
// (CLAUDE.md invariant 2): src/registry/ implements the reads and src/log/ the writes
// (`createDbPorts`), and tests may pass in-memory ones. Every method names its client: each call is
// one short transaction scoped to that client (withTenant), never held across a model call.

import type { ConnectionRef } from "@countersign/connectors";
import type {
  AgentBundle,
  ApproverRule,
  ClientGovernance,
  GrantLimits,
  JsonObject,
  PermissionLevel,
  ReachChannel,
  TestReach,
  WriteThreshold,
} from "@countersign/core";
import type { ModelCallPort } from "../log/model-calls";
import type { ResolvedSkill } from "../registry/skills";
// v0.12 W2-D
import type { AccountPort } from "../tools/account";
// v0.12 W2-E
import type { InboundPort } from "../tools/inbound";
// B3 (docs/builder-plan.md §8, tier 3)
import type { ManualsPort } from "../tools/manual";
// §1.77
import type { MatchRulesPort, ReconciliationsPort } from "../tools/reconcile";
import type { RecordsPort } from "../tools/records";
import type { ThreadsPort } from "../tools/threads";
// P-7
import type { TranslationPort } from "../tools/translate";
import type {
  DirectoryPort,
  DocumentsPort,
  FindingsPort,
  HealthPort,
  KnowledgePort,
  LedgerPort,
  PlatformStore,
  RunMode,
} from "../tools/types";
import type { WebResearchPort } from "../tools/web";

export interface PinnedAgent {
  agentId: string;
  agentVersionId: string;
  tenantId: string;
  slug: string;
  version: number;
  bundle: AgentBundle;
  /** connector id → connection id. */
  bindings: Record<string, string>;
  // v0.14 W4-A
  /** The agent's own channels (`whatsapp` → connection id): picks among connectors of a shared id. */
  channels?: Record<string, string>;
  /** The client agent's approver override (null: the client's setting). */
  approver: "client_admin" | "operator" | null;
  // B6 (docs/builder-plan.md §8): the area the operator set on the agent, over its definition's.
  /** `agent.area`; absent or null: the definition's `area`, else `general`. */
  area?: string | null;
}

export interface ApprovalRouting {
  rules: ApproverRule[];
  revision: number;
  clientDefault: string | null;
  members: ReadonlySet<string>;
  /** v0.12 W1-D: the client's viewers (`membership.can_sign` false): never assigned anything. */
  viewers?: ReadonlySet<string>;
  /**
   * Round 4 D (§1.211): the client's dollar thresholds (`tenant.settings.write_thresholds`): a
   * write at or over one waits for a person. Absent: none.
   */
  thresholds?: readonly WriteThreshold[];
}

export interface MemoryNoteRecord {
  id: string;
  note: string;
  scope: string;
  createdAt: Date;
}

/** Reads (src/registry/runtime-store.ts). */
export interface RuntimeStore {
  /** A client agent's version, as pinned by the run. Templates are never loaded for a run. */
  loadAgentVersion(tenantId: string, agentVersionId: string): Promise<PinnedAgent>;
  /** A `custom:` skill reference, resolved for this client. Built-ins come from the catalog. */
  resolveCustomSkill(tenantId: string, ref: string): Promise<ResolvedSkill | null>;
  /**
   * The client agent's live memory notes, newest first (never another agent's or client's; no
   * test notes): its own (`agent`, what the model reads as memory), or those of another scope the
   * runtime keeps for itself (v0.16: a browsing skill's paths, `browse`).
   */
  memoryNotes(
    tenantId: string,
    agentId: string,
    limit: number,
    scope?: string,
  ): Promise<MemoryNoteRecord[]>;
  connection(tenantId: string, connectionId: string): Promise<ConnectionRef | null>;
  /**
   * Step model E: the operator's switches for a built-in connector's actions (Web), read fresh for
   * every call. Optional: a store without it switches nothing off.
   */
  actionSwitches?(connectorId: string): Promise<Record<string, boolean> | null>;
  /**
   * The client agent's grant on a connection (docs/plan.md §1.26), read fresh for every call so a
   * client's tightening or revoke applies at once; null = no narrowing.
   */
  grant(tenantId: string, agentId: string, connectionId: string): Promise<GrantLimits | null>;
  // v0.12 W1-G: the recipient's autonomy (docs/plan.md §1.42).
  /**
   * The autonomy for `channel` of the client's contact at this address (an email address or an
   * E.164 number), read fresh for every send; null when the contact has none set or isn't one of
   * the client's. Optional: a store without it narrows nothing.
   */
  contactAutonomy?(
    tenantId: string,
    recipient: { channel: ReachChannel; to: string },
  ): Promise<PermissionLevel | null>;
  /**
   * The address for `channel` of the client's contact with this id (an email address or an E.164
   * number); null when it isn't one of the client's or has none. A send whose recipient is a
   * contact id goes to it. Optional: a store without it leaves the id as given.
   */
  contactAddress?(
    tenantId: string,
    input: { channel: ReachChannel; contactId: string },
  ): Promise<string | null>;
  // v0.12 W1-A: go-live stages
  /**
   * The client agent's go-live stage (ARCHITECTURE §10.9), read fresh at every write decision like
   * the matrix, so a stage change applies mid-run; null when it has none.
   */
  agentStage(tenantId: string, agentId: string): Promise<string | null>;
  /**
   * docs/plan.md §1.124: whether the client agent is on a safety hold, read fresh at every write
   * decision like the stage. While held, every write waits for a person. Optional: a store without
   * it holds nothing.
   */
  agentHold?(tenantId: string, agentId: string): Promise<boolean>;
  /**
   * What decides who approves a write, read fresh for every proposal so a client's tightening
   * applies at once: the client's approver rules (`tenant.settings.approver_rules`), its default
   * (`tenant.settings.approvals.external_actions`) and its client users' ids.
   */
  approvalRouting(tenantId: string): Promise<ApprovalRouting>;
  /**
   * `testReach` (owner, 2026-11-27; every client, 2026-12-04): a test run with people in it, where
   * its messages may go (core `testReachOf`): its test people, and in the Sandbox its stand-in and
   * personas. Read from the run's row and its client each time. Absent anywhere else.
   */
  run(
    tenantId: string,
    runId: string,
  ): Promise<{
    mode: RunMode;
    agentId: string;
    testReach?: TestReach | undefined;
  } | null>;
  /**
   * Another client agent of the same client that `agents.ask` may run: its live version and
   * name; null when there is none (another client's agent, a template, a test copy, retired or
   * discarded, or no live version).
   */
  askTarget(
    tenantId: string,
    agentId: string,
  ): Promise<{ agentId: string; agentVersionId: string; name: string } | null>;
  // §1.77: a monthly cap per client agent
  /**
   * What the client agent's runs (live and test) have cost since `since`, a decimal string. Read at
   * the start of each model step against `budgets.maxMonthlyCostUsd`. Optional: a store without it
   * caps nothing.
   */
  agentCostSince?(tenantId: string, agentId: string, since: Date): Promise<string>;
  // B6 (docs/builder-plan.md §8): governance tiers 1 and 2, the client's part.
  /**
   * The client's confirmed charter (its latest confirmed version) and its tagged policies, read at
   * the start of each model step so a confirmation applies to the next one. Optional: a store
   * without it reads only the Mezonas guardrails and standard policies.
   */
  governance?(tenantId: string): Promise<ClientGovernance>;
}

export type StepStatus = "running" | "waiting" | "succeeded" | "failed" | "cancelled";
export type ToolCallStatus = "running" | "succeeded" | "failed" | "refused" | "awaiting_approval";

export interface UsageDelta {
  costUsd: string;
  tokensIn: number;
  tokensOut: number;
}

/** Writes about what ran (src/log/run-log.ts). */
export interface RunLog {
  /**
   * A test run for an ask (`agents.ask`, docs/plan.md §1.28): the asked agent's live version, in
   * the same client, with the asking run in its trigger. Returns the run id.
   */
  startAskRun(
    tenantId: string,
    input: { agentId: string; agentVersionId: string; askedBy: { agentId: string; runId: string } },
  ): Promise<string>;
  finishAskRun(
    tenantId: string,
    runId: string,
    result: { status: "succeeded" | "failed"; error?: string },
  ): Promise<void>;
  startStepRun(
    tenantId: string,
    input: {
      runId: string;
      nodeId: string;
      nodeType: string;
      skillRef: string | null;
      agentVersionId: string;
      input: unknown;
    },
  ): Promise<string>;
  finishStepRun(
    tenantId: string,
    stepRunId: string,
    result: { status: StepStatus; output?: unknown; summary?: string | null; error?: unknown },
  ): Promise<void>;
  /** Adds one model call's cost and tokens to the step run and its run (at write time). */
  addUsage(
    tenantId: string,
    ids: { runId: string; stepRunId: string },
    usage: UsageDelta,
  ): Promise<void>;
  startToolCall(
    tenantId: string,
    input: { stepRunId: string; tool: string; input: unknown },
  ): Promise<string>;
  finishToolCall(
    tenantId: string,
    toolCallId: string,
    result: {
      status: ToolCallStatus;
      output?: unknown;
      durationMs: number;
      externalActionId?: string | null;
    },
  ): Promise<void>;
}

export type ExternalActionStatus =
  | "proposed"
  | "approved"
  | "rejected"
  | "executing"
  | "done"
  | "failed";

export interface ExternalActionRecord {
  id: string;
  tenantId: string;
  connectionId: string;
  tool: string;
  runId: string | null;
  stepRunId: string | null;
  agentVersionId: string | null;
  input: JsonObject;
  idempotencyKey: string;
  status: ExternalActionStatus;
  inboxItemId: string | null;
  approvedBy: string | null;
  result: unknown;
  error: unknown;
  before: unknown;
  // v0.12 W1-D: the signer's edit before signing (ARCHITECTURE §11.1). `input` stays the agent's;
  // execution uses the edit when there is one.
  editedInput?: JsonObject | null;
  // R5 (docs/plan.md §1.86, §9): the record as the write left it, read with the tool's own `before`
  // right after writing, so an undo can tell whether anyone changed it since. Absent or null: not
  // kept (the store doesn't keep it, the tool can't be taken back, or the read failed).
  after?: unknown;
}

/** R5: a person's undo of a done write, recorded approved by them (ExternalActionStore.proposeUndo). */
export interface ProposeUndoInput {
  /** The write being taken back. */
  original: ExternalActionRecord;
  /** The tool that takes it back: the write's own (restore) or its declared reverse. */
  tool: string;
  input: JsonObject;
  /** The record as it is now, read right before the undo (what the undo replaces). */
  before: unknown;
  /** The person whose press approves it. */
  approvedBy: string;
  /** The undo's own key (`undoKey(original.id)`): one undo per write. */
  idempotencyKey: string;
}

export interface ProposeActionInput {
  connectionId: string;
  tool: string;
  runId: string;
  stepRunId: string;
  agentVersionId: string;
  input: JsonObject;
  idempotencyKey: string;
  before: unknown;
  /** `proposed` waits for a person; `approved` is the automatic path (approved by the system). */
  status: "proposed" | "approved";
  /** The approval card, created with the action in one transaction; none for test runs. */
  inbox: {
    title: string;
    agentId: string;
    assigneeRole: "operator" | "client_admin" | "client_user" | null;
    assigneeUserId: string | null;
    payload: JsonObject;
    /** v0.12 W1-D: `<run id>:<top step id>`, shared by the items one step proposes. */
    batchKey?: string | null;
  } | null;
}

/**
 * External actions (src/log/external-actions.ts): every write to a client's tool, proposed or
 * approved, then executed once by idempotency key.
 */
export interface ExternalActionStore {
  /**
   * Inserts the action (and its inbox item) unless one with the same idempotency key exists, in
   * which case that one is returned unchanged: a retried step never proposes twice.
   */
  propose(
    tenantId: string,
    input: ProposeActionInput,
  ): Promise<{ action: ExternalActionRecord; created: boolean }>;
  get(tenantId: string, actionId: string): Promise<ExternalActionRecord | null>;
  /** The action proposed under this idempotency key, if any (a retried step finds its own). */
  byKey(tenantId: string, idempotencyKey: string): Promise<ExternalActionRecord | null>;
  /**
   * Moves `approved` → `executing` and returns the action, or returns it as it is (done, failed,
   * executing, proposed, rejected) for the caller to decide. An approved action whose inbox item is
   * still inside its undo window (`deliver_after` in the future) is not claimed (v0.12 W1-D).
   * Audit 3.2: only one caller claims it; an `executing` action is claimed again only once its
   * caller's lease has run out (a crash), and then `retaken` says an earlier try may have written.
   */
  claim(tenantId: string, actionId: string): Promise<ActionClaim>;
  /**
   * Review of audit 3.8: the actions of this run on this connection already done, oldest first,
   * so a run's second change to a record is not taken for a stale one. Absent: none are known,
   * and the stale-write check compares with the proposal alone.
   */
  doneInRun?(
    tenantId: string,
    runId: string,
    connectionId: string,
  ): Promise<ExternalActionRecord[]>;
  /** Audit 3.2: records the write of an `executing` action; any other is returned as it is. */
  complete(
    tenantId: string,
    actionId: string,
    // R5: `after`, the record as the write left it, where the store keeps it (`keepsAfter`).
    result: { output: unknown; before: unknown; after?: unknown },
    /** Follow-up 4: the claim it was executed under (`ActionClaim.claim`): only then is it done. */
    options?: { claim?: string | null },
  ): Promise<ExternalActionRecord>;
  /**
   * R5: whether `complete` keeps the after state. Only then does a write read its record again
   * after writing (one more read of the client's tool), since an undo needs it to run.
   */
  keepsAfter?: boolean;
  /**
   * R5: records a person's undo of a done write as an approved action under its own key
   * (`input.idempotencyKey`), on the original's run but with no step and no agent version (a
   * person's write, like a signed write), unless one exists under that key: then that one is
   * returned unchanged, so a second press never writes twice. Absent: this store records no undo.
   */
  proposeUndo?(
    tenantId: string,
    input: ProposeUndoInput,
  ): Promise<{ action: ExternalActionRecord; created: boolean }>;
  /**
   * Marks an `executing` action failed (audit 3.2: any other is returned as it is, nothing
   * opened). With `inbox`, an item for a person to look at is opened in the same transaction (a
   * write that may have happened: UnconfirmedWriteError).
   */
  fail(
    tenantId: string,
    actionId: string,
    error: unknown,
    /** Follow-up 4: `claim`, the claim it was executed under: only then does it fail. */
    options?: { inbox?: FailureInboxItem; claim?: string | null },
  ): Promise<ExternalActionRecord>;
  /**
   * Audit 3.5: marks an `approved` action, not yet claimed, `rejected` with `error` (the gate
   * refused it as it was about to be executed). Any other is returned as it is: one claimed
   * meanwhile is its caller's to settle.
   */
  refuse(tenantId: string, actionId: string, error: unknown): Promise<ExternalActionRecord>;
}

/** What `claim` found (ExternalActionStore.claim). */
export interface ActionClaim {
  action: ExternalActionRecord;
  claimed: boolean;
  /** Audit 3.2: it was `executing` and its lease had run out: an earlier try may have written. */
  retaken?: boolean;
  /**
   * Follow-up 4: the claim's own token (its `executed_at`, as stored), for `complete` and `fail`.
   * Absent: a store that keeps no claim time (the row is then fenced on its status only).
   */
  claim?: string | null;
  /** Follow-up 1: not claimed, another caller's: when its lease runs out (ISO), by the database. */
  leaseEndsAt?: string | null;
}

/** An inbox item opened with a failed action, for the operator to check what happened. */
export interface FailureInboxItem {
  title: string;
  agentId: string | null;
  payload: JsonObject;
}

/** One call that needs a vault item released by a person (docs/plan.md §1.26 "Human release"). */
export interface ReleaseAsk {
  connection: ConnectionRef;
  agentId: string;
  runId: string;
  stepRunId: string;
  /** The tool the agent tried, for the person's inbox item. */
  toolId: string;
  test: boolean;
}

/** A request made: the code went out and the person's inbox item is open. */
export interface ReleaseRequested {
  releaseId: string;
  inboxItemId: string;
}

/**
 * Human release (apps/api implements it over the database, the client's messaging and Mezonas'
 * sending). The runtime asks only whether a release covers a call and, when none does, for a new
 * request; it never sees a code.
 */
export interface ReleasePort {
  /** Whether a live release lets this agent use the connection in this run now. */
  covers(
    tenantId: string,
    ask: Omit<ReleaseAsk, "stepRunId" | "toolId" | "test">,
  ): Promise<boolean>;
  /**
   * Voids this connection, agent and run's older pending request, sends a new code to the person
   * the setting names and opens their inbox item. `refused` when no code can be sent.
   */
  request(tenantId: string, ask: ReleaseAsk): Promise<ReleaseRequested | { refused: string }>;
}

/**
 * A connection the platform found needing a person (src/log/connection-attention.ts): marks it
 * `error`, logs the change and emits `connection.needs_attention` in one transaction, once.
 */
export interface ConnectionAttentionPort {
  needsAttention(
    tenantId: string,
    input: {
      connectionId: string;
      reason: "signin_expired" | "sync_failed" | "refresh_failing";
      detail: string;
    },
  ): Promise<void>;
}

export interface RuntimePorts {
  store: RuntimeStore;
  log: RunLog;
  actions: ExternalActionStore;
  platform: PlatformStore;
  /** The documents capability for `docs.*` tools; absent: those tools fail with a reason. */
  documents?: DocumentsPort;
  /** The client's knowledge base for `knowledge.search`; absent: that tool fails with a reason. */
  knowledge?: KnowledgePort;
  /** B3: the client's agents' manuals for `manual.read`; absent: that tool fails with a reason. */
  manuals?: ManualsPort;
  /** The client's directory for `directory.*`; absent: those tools fail with a reason. */
  directory?: DirectoryPort;
  /** B-2: the client's ledger for `ledger.*`; absent: those tools fail with a reason. */
  ledger?: LedgerPort;
  /**
   * Human release; absent: a connection that needs one refuses every call (fails closed), as in a
   * voice call's tool, which can't wait for a code.
   */
  release?: ReleasePort;
  /** The client's health records for `health.*` and the supervisor; absent: those tools fail. */
  health?: HealthPort;
  /** The supervisor's findings and summaries; absent: `supervisor.*` fail. */
  findings?: FindingsPort;
  /** Marks connections that need a person (an expired sign-in); absent: nothing is marked. */
  attention?: ConnectionAttentionPort;
  // v0.12 W1-C
  /** The client's threads for `threads.post` and `threads.read`; absent: an operator note only. */
  threads?: ThreadsPort;
  // v0.12 W2-E
  /** The message behind `inbound.get`; absent: the tool fails. */
  inbound?: InboundPort;
  // v0.12 W1-E
  /** A retry's carried approvals; absent: a retry proposes every write again. */
  carried?: CarriedActionsPort;
  /** Each model call of a run's step, with its request and answer; absent: not kept. */
  modelCalls?: ModelCallPort;
  // v0.12 W2-D
  /** The client's account as the portal shows it, for Sloan's `account.*`; absent: they fail. */
  account?: AccountPort;
  // P-7: message translation (docs/plan.md §1.69)
  /** The client's translations for `comms.translate`; absent: that tool fails with a reason. */
  translation?: TranslationPort;
  // §1.77: web research
  /** `web.search` and `web.fetch`; absent: research is off and they answer `off`. */
  web?: WebResearchPort;
  // Step model §10f: our own records by record type (the standard record actions).
  records?: RecordsPort;
  /** The client's saved match rules for `reconcile.compare`; absent: none are read. */
  matchRules?: MatchRulesPort;
  /** The client's kept reconciliations for `reconcile.keep`; absent: it fails, saying so. */
  reconciliations?: ReconciliationsPort;
  // Round 4 D (§1.211)
  /** The run's sources for the verifier before a write; absent: writes go on unverified. */
  verify?: VerifyPort;
}

// ── Round 4 D: the verifier's sources (docs/plan.md §1.211) ─────────────────────────────────────

/** What the run read and did before a write, all of it this run's own (one client). */
export interface VerifySources {
  /** The run's trigger payload (the document, message or feed line that started it). */
  trigger: unknown;
  /** The run's earlier steps (not the writing step), oldest first. */
  steps: { nodeId: string; output: unknown }[];
  /** The things it read (`run_subject`, role `read`). */
  subjects: {
    id: string;
    kind: string;
    label: string | null;
    number: string | null;
    amount: string | null;
    currency: string | null;
    recordId: string | null;
  }[];
  /** The documents among them, each with its latest reading's header and totals. */
  documents: { documentId: string; filename: string; reading: unknown }[];
}

export interface VerifyPort {
  sources(tenantId: string, input: { runId: string; stepRunId: string }): Promise<VerifySources>;
}

// ── v0.12 W1-E: carried approvals and model calls (ARCHITECTURE §10.10) ─────────────────────────

/** An action a retry may carry: one the same step proposed in the run retried (or before it). */
export interface CarryCandidate {
  id: string;
  tool: string;
  connectionId: string;
  input: unknown;
  idempotencyKey: string;
  status: ExternalActionStatus;
  approvedAt: Date | null;
  /** Who signed it; null when the system approved it (the automatic path). */
  approvedBy: string | null;
  result: unknown;
  error: unknown;
  /**
   * Wave 5 review: its run went on past this write's failure (`onError: continue`; the run's
   * error names another step): never executed again without a new approval (`carryDecision`).
   */
  carriedOn?: boolean;
  /**
   * Audit 3.3: signed after its run had ended (before a resolve refused that): never executed
   * without a new approval (`carryDecision`).
   */
  signedAfterRunEnded?: boolean;
}

/** src/log/carried-actions.ts. */
export interface CarriedActionsPort {
  /** The actions node `nodeId` proposed in `retryOf` and the runs it retried, oldest first. */
  candidates(
    tenantId: string,
    input: { retryOf: string; nodeId: string },
  ): Promise<CarryCandidate[]>;
  /**
   * Makes a carried action executable again under its original key (`failed` → `approved`);
   * true when it now is (approved or executing), false when something else changed it.
   */
  reopen(tenantId: string, actionId: string): Promise<boolean>;
}
