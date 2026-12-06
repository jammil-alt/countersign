// ENGINE-INTERNAL (wave 4): these are the steps the executor runs, not a stored format. Nothing
// stores a v4 process or a v3 workflow any more: a bundle holds v5 workflows (`steps/schema.ts`),
// and `packages/workflows/src/step-model.ts` loads each v5 step as one of the steps below for a run.
// Automations (`schemaVersion: 2`) still hold them. Moving the engines to the v5 shapes is a
// follow-up (docs/step-model-plan.md §12).

// R1 (docs/plan.md §1.86, §9): the process schema, workflow `schemaVersion: 4`.
// Six kinds of work (read, skill, write, person, conversation, notify) plus logic (if, for_each,
// wait, stop, process), and checks on any step (confer, approval, notify) with conditions and one
// deadline shape.

import { z } from "zod";
import { Duration } from "../duration";
import { StepReview } from "../oversight/decision";
import { NodeId, SkillRef, Slug, TemplateObject, TemplateString, ToolId } from "../schemas/common";
import { ApprovalRequirement } from "../schemas/permissions";
import { Rules } from "../schemas/rules";
import { ModelChoice } from "../schemas/skill";
import {
  AutomationRef,
  ClientVisibility,
  PersonChoice,
  PersonField,
  StepPurpose,
  Trigger,
  WorkflowHandoff,
} from "../schemas/workflow";
import { WriteAction } from "./actions";
// Collect reports (owner, 2026-11-24)
import { COLLECT_ITEMS_MAX, CollectItem } from "./collect";
import { SkillCustomization } from "./customize";
// Reshape data (owner, 2026-11-11): the step's mapping, as data.
import { ReshapeMapping } from "./reshape";

// ── Deadlines ────────────────────────────────────────────────────────────────────────────────

/** Whose clock a deadline runs on: real time, or the business hours of the person asked. */
export const DEADLINE_HOURS = ["clock", "business"] as const;

/** Who is asked, or told: a role (`client_admin`, `lead`, `operator`), a user id or a contact id. */
export const Who = z.string().min(1).max(200);
export type Who = z.infer<typeof Who>;

export type DeadlineThen =
  | "stop"
  | "proceed"
  | "skip"
  | { escalate: { to: Who; deadline: Deadline } };

export interface Deadline {
  after: string;
  hours: "clock" | "business";
  remind?: string[] | undefined;
  ifNoAnswer: DeadlineThen;
  /** Told when the deadline passes, whatever `ifNoAnswer` does. */
  tell?: Who[] | undefined;
}

/**
 * What happens when nobody answers in time. `stop` is the default everywhere (owner, 2026-11-10).
 * `proceed` on a write's approval is loosening: validation holds it to invariant 8.
 */
export const DeadlineThen: z.ZodType<DeadlineThen> = z.lazy(() =>
  z.union([
    z.enum(["stop", "proceed", "skip"]),
    z.strictObject({ escalate: z.strictObject({ to: Who, deadline: Deadline }) }),
  ]),
) as z.ZodType<DeadlineThen>;

export const Deadline: z.ZodType<Deadline> = z.lazy(() =>
  z.strictObject({
    after: Duration,
    hours: z.enum(DEADLINE_HOURS).default("clock"),
    remind: z.array(Duration).max(5).optional(),
    ifNoAnswer: DeadlineThen.default("stop"),
    tell: z.array(Who).max(10).optional(),
  }),
) as z.ZodType<Deadline>;

// ── Checks ───────────────────────────────────────────────────────────────────────────────────

/** Conditions are plain rules over the run (never a model): absent means always. */
export const Conditions = Rules;

export const CONFER_VERDICTS = ["agree", "disagree", "unsure", "no_answer"] as const;
export const ConferVerdict = z.enum(CONFER_VERDICTS);
export type ConferVerdict = z.infer<typeof ConferVerdict>;

/** One reviewer in a confer: a second model, or a person from the client's People list. */
export const Conferee = z.union([
  z.strictObject({
    ai: z.strictObject({
      focus: TemplateString,
      /** Default: a model other than the step's. */
      model: ModelChoice.optional(),
    }),
    when: Conditions.optional(),
    deadline: Deadline.optional(),
  }),
  z.strictObject({
    person: Who,
    /** What the person is shown; default the step's output. */
    show: TemplateObject.optional(),
    when: Conditions.optional(),
    deadline: Deadline,
  }),
]);
export type Conferee = z.infer<typeof Conferee>;

/**
 * Confer: advice on a step's result, from an AI, a person, or AI then person (each reviewer's own
 * `when` can test the verdicts before it). It never changes the output and never approves a write.
 */
export const ConferCheck = z.strictObject({
  when: Conditions.optional(),
  with: z.array(Conferee).min(1).max(3),
});
export type ConferCheck = z.infer<typeof ConferCheck>;

export const APPROVAL_MODES = ["in_turn", "any", "all"] as const;

/**
 * One approver and how long they have; away people are skipped at once. `who` absent: the default
 * approver (the step's, then the agent's, then the client's; docs/plan.md §1.20).
 */
export const Approver = z.strictObject({ who: Who.optional(), deadline: Deadline.optional() });

/**
 * Approval: permission from the client's team or the lead. `required` keeps the v3 meaning
 * (invariant 8: on unless the operator switches it off where the connection allows `auto`);
 * `when` limits it to some runs, which on a write is loosening too.
 */
export const ApprovalCheck = z.strictObject({
  required: ApprovalRequirement.default("required"),
  when: Conditions.optional(),
  mode: z.enum(APPROVAL_MODES).default("in_turn"),
  /** Absent: the step's, then the agent's, then the client's approver (docs/plan.md §1.20). */
  approvers: z.array(Approver).max(5).optional(),
  /** After the last approver's deadline. */
  ifNoAnswer: DeadlineThen.default("stop"),
  onReject: z.enum(["stop", "continue"]).default("stop"),
});
export type ApprovalCheck = z.infer<typeof ApprovalCheck>;

/** To the client's team or ours only; a message to anyone else is a write. */
export const NotifyCheck = z.strictObject({
  when: Conditions.optional(),
  to: z.array(Who).min(1).max(10),
  channel: z.enum(["inbox", "email", "sms"]).default("inbox"),
  message: TemplateString,
  /** Urgent: sent at once whatever the hours, by SMS too, and needs a "Seen" in time. */
  urgent: z
    .strictObject({
      when: Conditions.optional(),
      ackWithin: Duration,
      ifNoAnswer: DeadlineThen.default("stop"),
    })
    .optional(),
  sources: z.array(TemplateString).max(50).optional(),
});
export type NotifyCheck = z.infer<typeof NotifyCheck>;

/** Run in this order: confer, then approval, then the step's write, then notify. */
export const Checks = z.strictObject({
  confer: ConferCheck.optional(),
  approval: ApprovalCheck.optional(),
  notify: z.array(NotifyCheck).max(5).optional(),
});
export type Checks = z.infer<typeof Checks>;

// ── Steps ────────────────────────────────────────────────────────────────────────────────────

/**
 * Wave 5 (docs/plan.md §1.86 "Forks"): what a failing step does. `fail` (absent means it) ends the
 * run, as always; `continue` records the step's outcome `failed` (and `steps.<id>.error`) and the
 * run goes on, so a later `if` can route on it. It never loosens an approval (invariant 8).
 */
export const ON_ERROR = ["fail", "continue"] as const;
export const OnError = z.enum(ON_ERROR);
export type OnError = z.infer<typeof OnError>;

const base = {
  id: NodeId,
  name: z.string(),
  client: ClientVisibility.optional(),
  /** Why the step is there, for the agent's SOP (docs/sop-plan.md §3); as the v3 step's. */
  purpose: StepPurpose.optional(),
  checks: Checks.optional(),
  /** The owner's review of this step: `off`, `always`, or (absent) the owner decides. */
  review: StepReview.optional(),
  // DECISION (wave 5): `onError` is optional with no default, so a parsed or converted step that
  // never said it keeps its stored shape (no new field in diffs and merges); absent means `fail`.
  onError: OnError.optional(),
};

export const ReadStep = z.object({
  ...base,
  kind: z.literal("read"),
  tool: ToolId,
  input: TemplateObject.default({}),
  /** The step's own values for its tool (an action Do step's `rules.values`), as a skill's. */
  settings: z.record(z.string(), z.unknown()).optional(),
});

export const SkillStep = z.object({
  ...base,
  kind: z.literal("skill"),
  skill: SkillRef,
  /** Another agent of the same client (by slug) to run the skill; default the owner. */
  agent: Slug.optional(),
  input: TemplateObject.default({}),
  settings: z.record(z.string(), z.unknown()).optional(),
  model: ModelChoice.optional(),
  /**
   * R2: the Library skill as this step customizes it (`applyCustomization`): settings, added
   * instructions, rule rows, a task's model, kept output fields; never its method or types.
   */
  customize: SkillCustomization.optional(),
  /**
   * Reshape data (owner, 2026-11-11): the output fields a `data.reshape` step defines and how each
   * is filled from its input. Only that skill's steps carry one; it runs deterministically.
   */
  reshape: ReshapeMapping.optional(),
});

/**
 * A write: to a client's tool (external, approval on by default) or a platform record. It names a
 * `tool`, or (skill model, 2026-11-10) an `action` that resolves from the agent's bindings when it
 * runs (`./actions`): every action is external, so its approval is on by default.
 */
export const WriteStep = z
  .object({
    ...base,
    kind: z.literal("write"),
    tool: ToolId.optional(),
    action: WriteAction.optional(),
    /** An accounting action's connector, when the agent is bound to more than one. */
    via: z.string().min(1).max(100).optional(),
    input: TemplateObject.default({}),
    /** The step's own values for its tool (an action Do step's `rules.values`), as a skill's. */
    settings: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((s, ctx) => {
    if ((s.tool === undefined) === (s.action === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: ["tool"],
        message: "a write step names a tool or an action, not both",
      });
    }
    if (s.via !== undefined && s.action === undefined) {
      ctx.addIssue({ code: "custom", path: ["via"], message: "only an action names via" });
    }
  });

export const PersonStep = z.object({
  ...base,
  kind: z.literal("person"),
  mode: z.enum(["approve", "ask"]),
  assignee: Who,
  title: TemplateString,
  payload: TemplateObject.default({}),
  deadline: Deadline,
  channel: z.enum(["inbox", "email"]).default("inbox"),
  onReject: z.enum(["stop", "continue"]).default("stop"),
  choices: z.array(PersonChoice).min(1).max(6).optional(),
  /** What the person is asked for, each handed on by its name (the step model's output fields). */
  fields: z.array(PersonField).min(1).max(10).optional(),
});

/** A two-way exchange with a contact until a goal is met (docs/plan.md §1.86). */
export const ConversationStep = z.object({
  ...base,
  kind: z.literal("conversation"),
  with: TemplateString,
  channel: z.enum(["email", "sms", "whatsapp", "call"]),
  goal: TemplateString,
  mayShare: z.array(z.string().min(1)).max(20).default([]),
  /** What it must find out: field name to record type, `?` for optional. */
  find: z.record(z.string(), z.string()).default({}),
  maxTurns: z.number().int().min(1).max(20).default(4),
  /**
   * Staging, 2026-11-28: what earlier steps prepared for it (a v5 Contact step's input: the
   * questions to ask, what is missing), templates resolved when it starts. Data the conversation
   * reads, never its instructions (invariant 9).
   */
  context: z.record(z.string(), z.unknown()).optional(),
  messages: z
    .strictObject({
      first: ApprovalRequirement.default("required"),
      later: z.enum(["required", "within_goal"]).default("required"),
    })
    .prefault({}),
  deadline: Deadline,
});

/** A note to the client's team or ours, standing on its own (a summary at the end of a run). */
export const NotifyStep = z.object({
  ...base,
  kind: z.literal("notify"),
  notify: NotifyCheck,
});

export const WaitStep = z.object({ ...base, kind: z.literal("wait"), for: Duration });

export const StopStep = z.object({
  ...base,
  kind: z.literal("stop"),
  status: z.enum(["succeeded", "failed", "cancelled"]),
});

/** A reusable process used as one step (today's automation), pinned to a version. */
export const SubProcessStep = z.object({
  ...base,
  kind: z.literal("process"),
  process: AutomationRef,
  input: TemplateObject.default({}),
  /** By inner step id: the operator's approval overrides for this client (as `use_automation`). */
  approvals: z.record(NodeId, ApprovalCheck).optional(),
});

/**
 * Ways in, ways out (owner, 2026-11-23): `to.agent` set to this marker hands off to the agent's
 * own workflow `to.workflow`, as a new run of the same version. Not a slug, so it never names a
 * real agent.
 */
export const SELF_AGENT = "@self";

/**
 * Hand off (owner, 2026-11-11): starts a run of another agent of the same client (`to.agent`, its
 * slug) at one of the top-level steps of its live version (`to.step`), with `input` mapped from
 * this run as that step's input. Its earlier steps are skipped. This run goes on at once: the run
 * it starts is its own, with its own approvals. Its output is `{ runId, agent, step }`.
 * With `to.agent: "@self"` (2026-11-23) it starts this agent's own workflow `to.workflow` instead,
 * on the same version as this run: a second way in that forks out into the first.
 *
 * Hand off and wait (owner, 2026-12-01; docs/ap-agents-plan.md §5.1): with `wait`, this run pauses
 * at the step until the run it started ends, at most `wait.after`. Its output is then that run's
 * reply: `{ runId, agent, step, status, ...fields }`, the fields being what the End that ended it
 * passed on, `status` how it ended (`succeeded`, `failed`, `cancelled`) or `no_reply` when the
 * time ran out first and `ifNoAnswer` is `proceed`; with `stop` (the default) this run fails there.
 */
export const HandoffWait = z.strictObject({
  after: Duration,
  ifNoAnswer: z.enum(["stop", "proceed"]).default("stop"),
});
export type HandoffWait = z.infer<typeof HandoffWait>;

/** How a waiting hand-off's step says the run it started ended. */
export const HANDOFF_REPLY_STATUSES = ["succeeded", "failed", "cancelled", "no_reply"] as const;
export type HandoffReplyStatus = (typeof HANDOFF_REPLY_STATUSES)[number];

export const HandoffStep = z.object({
  ...base,
  kind: z.literal("handoff"),
  // Empty while the builder's pickers are unset; validation asks for both.
  to: z.strictObject({
    agent: z.union([Slug, z.literal(""), z.literal(SELF_AGENT)]),
    step: z.union([NodeId, z.literal("")]),
    /** With `agent: "@self"`: which of this agent's workflows (its slug). Ignored otherwise. */
    // DECISION (ways in, ways out): ignored for another agent, which still starts its first
    // enabled workflow (§1.96); picking another agent's workflow is not asked for yet.
    workflow: Slug.optional(),
  }),
  input: TemplateObject.default({}),
  wait: HandoffWait.optional(),
});

// Collect reports (owner, 2026-11-24): several reports, each from its own owner, in and checked.
/**
 * When a late report is escalated, and to whom: `after` its due date (on `hours`), or when its
 * follow-ups run out if sooner. The person picks: keep asking, go on without it, or stop the run;
 * nobody answering in `deadline` takes its `ifNoAnswer`.
 */
export const CollectEscalation = z.strictObject({
  to: Who,
  after: Duration,
  hours: z.enum(DEADLINE_HOURS).default("business"),
  deadline: Deadline,
});
export type CollectEscalation = z.infer<typeof CollectEscalation>;

/**
 * Collect reports: waits for every report on its list, each from its own owner, sending each a
 * link to send the file, following up on its own schedule, checking each file in code, and
 * escalating a late one. Its output lists what came in (`steps.<id>.output.documents`) for the
 * next step, a reconciliation say. Every link goes out through reach out (approval on by
 * default, invariant 8). `ifMissing`: what happens when a required report never came and nobody
 * said to go on without it (no escalation, or its follow-ups ran out after a "Keep asking").
 */
// DECISION: a step kind of its own rather than a skill: it holds a list of reports, each with its
// own owner and schedule, and an escalation, which the builder edits as a form; underneath, each
// link is a "Request info" step (forms.request) run by the executor, so approvals, waits and the
// timeline are the ones every step has.
export const CollectStep = z.object({
  ...base,
  kind: z.literal("collect"),
  items: z.array(CollectItem).min(1).max(COLLECT_ITEMS_MAX),
  escalate: CollectEscalation.optional(),
  ifMissing: z.enum(["stop", "proceed"]).default("stop"),
});

// v0.18 (owner, 2026-11-15; docs/plan.md §1.103): a missing piece, held where it belongs.
/** What kind of thing would fill a missing step: a skill to draft, a tool, or a connector. */
export const MISSING_FILLS = ["skill", "tool", "connector"] as const;
export const MissingFill = z.enum(MISSING_FILLS);
export type MissingFill = z.infer<typeof MissingFill>;

/** The most a missing step's `need` may say: one plain sentence. */
export const MISSING_NEED_MAX = 300;

/**
 * A missing step (v0.18): the Builder puts one where a piece it can't build belongs, instead of
 * leaving it out, so the canvas shows the hole. `name` says what the step would do, `need` what is
 * missing in one plain sentence, and `fill` (optional) what kind of thing would fill it. It never
 * runs: validation refuses to publish a process that has one (`missing_step`), and the executor
 * refuses it too. A draft with one can be saved.
 */
// DECISION (v0.18): a new step kind rather than a flag on an existing step, so a missing piece
// has no tool, skill or input to half-fill, and older bundles parse and hash as before.
export const MissingStep = z.object({
  ...base,
  kind: z.literal("missing"),
  need: z.string().trim().min(1).max(MISSING_NEED_MAX),
  fill: MissingFill.optional(),
});

export type ReadStep = z.infer<typeof ReadStep>;
export type SkillStep = z.infer<typeof SkillStep>;
export type WriteStep = z.infer<typeof WriteStep>;
export type PersonStep = z.infer<typeof PersonStep>;
export type ConversationStep = z.infer<typeof ConversationStep>;
export type NotifyStep = z.infer<typeof NotifyStep>;
export type WaitStep = z.infer<typeof WaitStep>;
export type StopStep = z.infer<typeof StopStep>;
export type SubProcessStep = z.infer<typeof SubProcessStep>;
export type HandoffStep = z.infer<typeof HandoffStep>;
export type MissingStep = z.infer<typeof MissingStep>;
export type CollectStep = z.infer<typeof CollectStep>;

type Base = z.infer<z.ZodObject<typeof base>>;

export interface IfPath {
  id: string;
  name: string;
  when: Rules;
  /** v0.17: when to take this path, in the operator's words, for the agent that chooses. */
  describe?: string | undefined;
  steps: Step[];
}
export interface IfStep extends Base {
  kind: "if";
  paths: IfPath[];
  otherwise: { id: string; steps: Step[] };
  /** v0.17: who picks the path: the first path whose rules match (absent), or the agent. */
  decide?: "rules" | "agent" | undefined;
  /** v0.17: what the agent reads to choose (absent: the trigger and the outputs in scope). */
  show?: Record<string, unknown> | undefined;
  /** v0.17: when the agent isn't sure: the otherwise path (absent), or a person picks. */
  ifUnsure?: "otherwise" | "ask" | undefined;
}
export interface ForEachStep extends Base {
  kind: "for_each";
  over: string;
  concurrency: number;
  steps: Step[];
}

/**
 * v0.17 (ARCHITECTURE §10.14 "Automations, repeat and the agent's choice"): runs its steps again
 * until it is done. M59: `until` is plain rules over the pass's outputs and outcomes.
 */
export interface RepeatStep extends Base {
  kind: "repeat";
  steps: Step[];
  until: RepeatUntil;
  maxTimes: number;
  between?: string | undefined;
  onLimit: "stop" | "proceed";
}
/** v0.17: plain rules over the pass, or the agent against a goal in the operator's words. */
export type RepeatUntil =
  | { rules: Rules }
  | { agent: { goal: string; show?: Record<string, unknown> | undefined } };

export type Step =
  | ReadStep
  | SkillStep
  | WriteStep
  | PersonStep
  | ConversationStep
  | NotifyStep
  | IfStep
  | ForEachStep
  | RepeatStep
  | WaitStep
  | StopStep
  | SubProcessStep
  | HandoffStep
  // v0.18
  | MissingStep
  // Collect reports (owner, 2026-11-24)
  | CollectStep;
export type StepKind = Step["kind"];

export const STEP_KINDS = [
  "read",
  "skill",
  "write",
  "person",
  "conversation",
  "notify",
  "if",
  "for_each",
  "repeat",
  "wait",
  "stop",
  "process",
  "handoff",
  // v0.18
  "missing",
  // Collect reports (owner, 2026-11-24)
  "collect",
] as const satisfies readonly StepKind[];

export const IfStep = z.object({
  ...base,
  kind: z.literal("if"),
  get paths() {
    return z
      .array(
        z.object({
          id: NodeId,
          name: z.string(),
          when: Rules,
          describe: z.string().max(CHOICE_TEXT_MAX).optional(),
          steps: z.array(Step),
        }),
      )
      .min(1);
  },
  get otherwise() {
    return z.object({ id: NodeId, steps: z.array(Step) });
  },
  decide: z.enum(["rules", "agent"]).optional(),
  show: TemplateObject.optional(),
  ifUnsure: z.enum(["otherwise", "ask"]).optional(),
});

export const ForEachStep = z.object({
  ...base,
  kind: z.literal("for_each"),
  over: TemplateString,
  concurrency: z.number().int().min(1).max(50).default(10),
  get steps() {
    return z.array(Step).min(1);
  },
});

/** The most passes a `repeat` may make (v0.17). */
export const REPEAT_MAX_TIMES = 10;

/** The most a path's `describe` or a repeat's goal may say. */
export const CHOICE_TEXT_MAX = 300;

export const RepeatUntil = z.union([
  z.strictObject({ rules: Rules }),
  z.strictObject({
    agent: z.strictObject({
      goal: z.string().trim().min(1).max(CHOICE_TEXT_MAX),
      show: TemplateObject.optional(),
    }),
  }),
]);

export const RepeatStep = z.object({
  ...base,
  kind: z.literal("repeat"),
  get steps() {
    return z.array(Step).min(1);
  },
  until: RepeatUntil,
  maxTimes: z.number().int().min(1).max(REPEAT_MAX_TIMES).default(3),
  between: Duration.optional(),
  onLimit: z.enum(["stop", "proceed"]).default("stop"),
});

export const Step: z.ZodType<Step> = z
  .discriminatedUnion("kind", [
    ReadStep,
    SkillStep,
    WriteStep,
    PersonStep,
    ConversationStep,
    NotifyStep,
    IfStep,
    ForEachStep,
    RepeatStep,
    WaitStep,
    StopStep,
    SubProcessStep,
    HandoffStep,
    // v0.18
    MissingStep,
    // Collect reports (owner, 2026-11-24)
    CollectStep,
  ])
  .meta({ id: "ProcessStep" }) as unknown as z.ZodType<Step>;

// ── Process ──────────────────────────────────────────────────────────────────────────────────

/** A process: one or more triggers, then steps top to bottom. */
export const Process = z
  .object({
    schemaVersion: z.literal(4),
    triggers: z.array(Trigger).min(1).max(10),
    steps: z.array(Step),
    handoff: WorkflowHandoff.optional(),
  })
  .meta({ id: "Process" });
export type Process = z.infer<typeof Process>;
