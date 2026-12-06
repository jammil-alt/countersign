// The runtime's dependencies and the per-step context every tool call carries.

import {
  type ConnectionRef,
  type ConnectorServices,
  type CredentialsAccessor,
  type Logger,
  memoryCredentials,
  noopLogger,
} from "@countersign/connectors";
import type { Approval, JsonObject, Locale } from "@countersign/core";
import type { LlmTransport } from "@countersign/llm";
import type { SkillCatalog } from "../registry/skills";
import type { ToolRegistry } from "../registry/tools";
import type { AskAnswer, AskInput, RunMode } from "../tools/types";
import type { PinnedAgent, RuntimePorts } from "./ports";

export interface RuntimeDeps {
  ports: RuntimePorts;
  tools: ToolRegistry;
  catalog: SkillCatalog;
  /** The model transport (live, record/replay, or a FakeModel in tests). */
  transport: LlmTransport;
  /**
   * A connection's credentials for connector calls. apps/api passes the encrypted accessor;
   * the default has none, which is all `auth: 'none'` connectors need.
   */
  credentials?: (connection: ConnectionRef) => CredentialsAccessor;
  /** Platform services for connector calls (e.g. contacts and consent); apps/api passes them. */
  services?: (connection: ConnectionRef) => ConnectorServices;
  logger?: Logger;
  now?: () => Date;
  /**
   * The platform's data-handling policy (apps/api: a client's HIPAA mode, docs/plan.md §1.35): a
   * reason to refuse this tool call for this client, or null. Absent: nothing is refused.
   */
  policy?: ToolPolicy;
  // P-1: passed through to pack tools as `ToolInvocation.packServices` (apps/api: db, transport).
  packServices?: Readonly<Record<string, unknown>>;
  /**
   * Skill model (2026-11-10): a tool that doesn't declare `usesModel` made a model call (its
   * cost reached the step). The call is still recorded, so no cost is lost; this says it
   * happened. Tests throw here, so a tool that calls a model without saying so fails its test;
   * apps/api logs it. Absent: a warning on the logger.
   */
  onUndeclaredModelCall?: (toolId: string) => void;
}

export interface ToolPolicy {
  refuseTool(call: {
    tenantId: string;
    toolId: string;
    /** The tool's connector, or null for a platform or pack tool. */
    connectorId: string | null;
  }): Promise<string | null> | string | null;
}

/** One step of one run, for one client agent version. */
export interface StepContext {
  tenantId: string;
  agent: PinnedAgent;
  runId: string;
  stepRunId: string;
  /** The workflow step id (or a command's id): part of each external action's idempotency key. */
  stepId: string;
  mode: RunMode;
  /** The step's approval setting; absent means required (approval is on by default). */
  approval?: Approval | undefined;
  /**
   * Signed record saves: `approval` is the step's own approval check (an approver the operator
   * added), not a default filled in for a step with none. Only then does a save to our records
   * from an agent that acts and is live wait for a person.
   */
  ownApproval?: boolean | undefined;
  /**
   * An action step's input as written in the agent's version, before templates: the gate checks a
   * tool's fixed inputs (ToolSpec `fixedInputs`) against it. Absent when a model wrote the call
   * (skills, agent mode), so such tools are refused there.
   */
  literalInput?: unknown;
  threadId?: string | undefined;
  // P-1: the resolved settings of the skill the step runs, handed to its tools.
  settings?: Readonly<Record<string, unknown>> | undefined;
  /** Counts external calls in this step, for `<run id>:<step id>:<index>` keys. */
  externalIndex: { next: number };
  /**
   * An asked agent (`agents.ask`, docs/plan.md §1.28): only tools that read (`sideEffect: none`)
   * run, and a connection that needs a person's release refuses rather than asks for one.
   */
  readOnly?: boolean | undefined;
  /** How this step asks another agent of the client; absent inside an ask and in action steps. */
  ask?: ((input: AskInput) => Promise<AskAnswer>) | undefined;
  /** The client's language, for tools that write words a client reads. */
  language?: Locale | undefined;
  // v0.12 W1-E
  /**
   * A retry's step: the failed run it repeats. A write the same step proposed there, approved and
   * not done, with the same input, is carried under its original key (ARCHITECTURE §10.10).
   */
  retryOf?: string | undefined;
  /**
   * Follow-up 3: set once this try's model asked for a change the step already had under that key
   * with another input. Every write it proposes from then on waits for a person (only tightens).
   */
  signAllWrites?: boolean;
  /** Why `signAllWrites` was set, and the change to check first (shown on the card). */
  signedBecause?: {
    code: "retry_reworded" | "retry_unconfirmed";
    actionId: string;
    runId: string | null;
  };
  /**
   * §10.26 (v0.26): the run continues on a version that isn't the agent's live one (a draft fix):
   * `signAllWrites` is set from the step's start, and the card says why (`draft`).
   */
  onDraft?: boolean;
  /**
   * A test run's action step whose input reads what an earlier write the test never made would
   * have returned (`ActionStepRequest.afterUnwritten`): its write is proposed without reading its
   * record's current state from the client's tool. Ignored outside a test run.
   */
  afterUnwritten?: boolean;
}

/** Every later write of this try waits for a person, for `why` (only tightens, invariant 8). */
export function signAllWrites(step: StepContext, why: NonNullable<StepContext["signedBecause"]>) {
  step.signAllWrites = true;
  // The first reason stands: it names the change that started it.
  step.signedBecause ??= why;
}

/**
 * What a connector call runs with. `agentId` is the client agent the call is for, when there is
 * one: a messaging connector sends from that agent's own number (docs/plan.md §1.160).
 */
export function connectionContext(
  deps: RuntimeDeps,
  tenantId: string,
  connection: ConnectionRef,
  agentId?: string | null,
  // Owner, 2026-12-04: the run, so a send's check lets that test run's own test people through.
  runId?: string | null,
) {
  return {
    tenantId,
    connection,
    ...(agentId ? { agentId } : {}),
    ...(runId ? { runId } : {}),
    credentials: deps.credentials?.(connection) ?? memoryCredentials(null),
    logger: deps.logger ?? noopLogger,
    now: deps.now ?? (() => new Date()),
    ...(deps.services ? { services: deps.services(connection) } : {}),
  };
}

/** `<run id>:<step id>:<index>` (docs/plan.md §1.2 "External actions"). */
export function idempotencyKey(step: StepContext): string {
  const key = nextIdempotencyKey(step);
  step.externalIndex.next += 1;
  return key;
}

/** The key the step's next external call will take, without taking it. */
export function nextIdempotencyKey(step: StepContext): string {
  return `${step.runId}:${step.stepId}:${step.externalIndex.next}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Assignee = {
  assigneeRole: "operator" | "client_admin" | "client_user" | null;
  assigneeUserId: string | null;
};

/**
 * Who approves a step's write: the step's approver, else the agent's (its definition, then the
 * client agent's override), else the client's setting, else the client admin (ARCHITECTURE §4, §10.1).
 */
export function resolveApprover(candidates: readonly (string | null | undefined)[]): Assignee {
  for (const c of candidates) {
    if (!c) continue;
    if (UUID.test(c)) return { assigneeRole: null, assigneeUserId: c };
    if (c === "operator" || c === "client_admin" || c === "client_user") {
      return { assigneeRole: c, assigneeUserId: null };
    }
  }
  return { assigneeRole: "client_admin", assigneeUserId: null };
}

export function asJsonObject(value: unknown): JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : { value: value as JsonObject[string] };
}
