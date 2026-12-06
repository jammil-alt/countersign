// v0.13 W2-I: run oversight (ARCHITECTURE §10.11; docs/plan.md §1.54).
//
// The client agent that owns a workflow looks at a step that went wrong and decides what happens
// next, inside the plan: try again, try again with a corrected input, ask a person, or stop. Its
// answer is one of the decisions below, given through `finish`. Nothing here can add, skip or edit a
// step, or change an approval, a matrix, a grant, a mode or a stage: the schema has no field for
// any of them (CLAUDE.md invariants 3, 4, 8).

import { z } from "zod";
import { Duration, parseDuration } from "../duration";
import { DecimalString } from "../money";
import type {
  ConversationStep,
  SkillStep as ProcessSkillStep,
  Step as ProcessStep,
  ReadStep,
  WriteStep,
} from "../process/schema";
import { type Approval, DEFAULT_APPROVAL } from "../schemas/approval";
import { ModelChoice } from "../schemas/skill";
import { VerifyMode } from "./verify";
import type { AnomalySignal } from "./watch";

// Round 4 D (docs/plan.md §1.211): the verifier before a write, exported with the decisions.
export * from "./verify";
// R6: the owner's cheap watch (its anomaly signals), exported with the decisions.
export * from "./watch";

// ── Settings ────────────────────────────────────────────────────────────────────────────────────

/** What the agent reviews: nothing, failed steps, also checkpoints, or every skill and action step. */
export const OVERSIGHT_REVIEWS = ["off", "failures", "checkpoints", "all"] as const;
export const OversightReview = z.enum(OVERSIGHT_REVIEWS);
export type OversightReview = z.infer<typeof OversightReview>;

/** A step's own setting: follow the agent (`auto`, the default), never, or always. */
export const STEP_REVIEWS = ["auto", "off", "always"] as const;
export const StepReview = z.enum(STEP_REVIEWS);
export type StepReview = z.infer<typeof StepReview>;

/** The content review of a run's result (`OversightSettings.conclusion`). */
export const CONCLUSION_REVIEWS = ["auto", "always", "off"] as const;
export type ConclusionReview = (typeof CONCLUSION_REVIEWS)[number];
/** An agent's first live runs whose result the supervisor reads under `auto` ("hyper care"). */
export const HYPER_CARE_RUNS = 100;
/** The node id a run's conclusion is recorded under (on the run's last step row). */
export const CONCLUSION_NODE = "run:conclusion";

/**
 * Whether the supervisor reads this run's result: `always`, or under `auto` while the agent has
 * finished fewer than HYPER_CARE_RUNS live runs before this one. `off`, or oversight off, never.
 */
export function conclusionReviewDue(
  settings: Pick<OversightSettings, "review" | "conclusion"> | undefined,
  liveRunsBefore: number,
): boolean {
  if (!settings || settings.review === "off") return false;
  const mode = settings.conclusion ?? "auto";
  if (mode === "off") return false;
  return mode === "always" || liveRunsBefore < HYPER_CARE_RUNS;
}

/** Interventions per step: past two, the step fails as it would without oversight. */
export const OVERSIGHT_MAX_PER_STEP = 2;
export const OVERSIGHT_DEFAULT_MAX_PER_RUN = 3;
export const OVERSIGHT_DEFAULT_MAX_COST_USD = "0.25";
/** A `retry` without `after` waits this long; `after` is at most an hour. */
export const OVERSIGHT_RETRY_AFTER: Duration = "30 seconds";
export const OVERSIGHT_RETRY_AFTER_MAX_MS = 3_600_000;

/** `definition.oversight` (ARCHITECTURE §9.1, §10.11). Absent on a definition means `off`. */
export const OversightSettings = z
  .strictObject({
    review: OversightReview,
    /** What oversight reasons on; default the agent's own model. */
    model: ModelChoice.optional(),
    maxPerRun: z.number().int().min(0).max(10).default(OVERSIGHT_DEFAULT_MAX_PER_RUN),
    /** On top of the agent's budget: the decisions' cost in one run. */
    maxCostUsd: DecimalString.default(OVERSIGHT_DEFAULT_MAX_COST_USD),
    /**
     * Round 4 D (§1.211): `writes` checks every write the agent proposes against the run's sources
     * before it reaches a person or goes ahead. Absent (every agent before) is `off`.
     */
    verify: VerifyMode.optional(),
    /**
     * Supervisor audit (owner, 2026-12-06): the content review of each run's result. `auto` (and
     * absent) reviews it on the agent's first HYPER_CARE_RUNS live runs ("hyper care"), `always`
     * on every run, `off` never. The outcome check runs on every run whatever this says.
     */
    conclusion: z.enum(CONCLUSION_REVIEWS).optional(),
  })
  .meta({ id: "OversightSettings" });
export type OversightSettings = z.infer<typeof OversightSettings>;
export type OversightSettingsInput = z.input<typeof OversightSettings>;

/**
 * What a new agent, a Builder draft or a new template starts with (ARCHITECTURE §10.11).
 */
// DECISION: agents made before v0.13 have no `oversight` and keep running as they did; only new
// drafts start with failures reviewed (docs/plan.md §1.54).
// Round 4 D (§1.211): and with every write verified, as the owner asked (2026-11-22).
export const NEW_AGENT_OVERSIGHT: OversightSettingsInput = { review: "failures", verify: "writes" };

/**
 * Owner, 2026-11-27 (the step builder's Supervisor): the level an agent's owner reviews at, as a
 * run with no area owner of its own reads it: the saved `review`, else the new-agent default.
 */
// DECISION: the builder doesn't load the area owner's own default (`runOwnerOf`), so an agent with
// no `oversight` shows the new-agent default and says it isn't set.
export function oversightReviewOf(
  saved: Pick<OversightSettingsInput, "review"> | undefined,
): OversightReview {
  return saved?.review ?? (NEW_AGENT_OVERSIGHT.review as OversightReview);
}

/**
 * `definition.oversight` with a new `review`: everything else kept as saved (the verifier, the
 * model, the limits), or, when none was saved, the new-agent default with that review.
 */
export function withOversightReview(
  saved: OversightSettings | undefined,
  review: OversightReview,
): OversightSettings {
  return saved ? { ...saved, review } : OversightSettings.parse({ ...NEW_AGENT_OVERSIGHT, review });
}

/** Whether a failure of this step is reviewed: the step's own setting, else the agent's. */
export function reviewsFailures(
  settings: Pick<OversightSettings, "review"> | undefined,
  step: { review?: StepReview | undefined },
): boolean {
  if (step.review === "off") return false;
  if (step.review === "always") return true;
  return settings !== undefined && settings.review !== "off";
}

/**
 * v0.13 M32: whether the step is reviewed after it succeeds: `always` on the step, `all` on the
 * agent, or `checkpoints` when the step is one (computed, `workflowCheckpoints`). `off` on the step
 * wins, and `failures` never reviews a step that succeeded.
 */
export function reviewsAfterSuccess(
  settings: Pick<OversightSettings, "review"> | undefined,
  step: { review?: StepReview | undefined },
  checkpoint: boolean,
): boolean {
  return successReviewDue(settings, step, checkpoint) !== null;
}

/**
 * Wave 6: why a step that succeeded is reviewed whatever its result (`reviewsAfterSuccess`'s
 * rule, by its reason): `always` on the step, `all` on the agent, or a `checkpoint` under
 * `checkpoints`. Null when it isn't (a signal may still send it, `ownerReviewsSuccess`).
 */
export const OWNER_REVIEW_DUES = ["checkpoint", "all", "always"] as const;
export type OwnerReviewDue = (typeof OWNER_REVIEW_DUES)[number];

export function successReviewDue(
  settings: Pick<OversightSettings, "review"> | undefined,
  step: { review?: StepReview | undefined },
  checkpoint: boolean,
): OwnerReviewDue | null {
  if (step.review === "off") return null;
  if (step.review === "always") return "always";
  if (settings?.review === "all") return "all";
  return settings?.review === "checkpoints" && checkpoint ? "checkpoint" : null;
}

// ── Decisions ───────────────────────────────────────────────────────────────────────────────────

export const OVERSIGHT_CAUSES = ["failed", "checkpoint"] as const;
export type OversightCause = (typeof OVERSIGHT_CAUSES)[number];
export const OVERSIGHT_ACTIONS = [
  "continue",
  "retry",
  "retry_with",
  "ask",
  "stop",
  // v0.26 (§10.26): the owner corrects the step's own result for the rest of the run.
  "correct",
  // v0.25 (§10.26): the owner proposes one of the agent's writes, which a person approves, so a
  // plan step can finish (an account the step needs and nobody made).
  "change",
  // v0.26 (§10.26, build stage 3): when no move inside the plan can reach the run's goal, the
  // owner drafts a fix to the workflow through the Builder, and the run finishes on the draft.
  "fix_flow",
  // v0.25 (§10.26, build stage 4): the owner calls another of the client's processes that accepts
  // the call, waits for that run to end and reviews the step again with what came of it.
  "call",
] as const;
export type OversightActionName = (typeof OVERSIGHT_ACTIONS)[number];

/** Which decisions each cause allows (ARCHITECTURE §10.11's table). */
export const OVERSIGHT_ALLOWED: Record<OversightCause, readonly OversightActionName[]> = {
  failed: ["retry", "retry_with", "ask", "stop", "change", "fix_flow", "call"],
  // DECISION (v0.26): `correct` only at a checkpoint: a step that failed handed nothing on to
  // correct. The review narrows it further (never on a step that writes).
  checkpoint: ["continue", "retry_with", "ask", "stop", "correct", "change", "fix_flow", "call"],
};

/**
 * The decisions a review offers only when it is given what they need: `change` needs the
 * agent's writes it may propose (`OverseeRequest.changes`); `fix_flow` needs the executor's offer
 * of a draft fix (`OverseeRequest.flowFix`: at most one per run, after a failure or on a result
 * about to end the run short of its goal); `call` needs the processes it may call
 * (`OverseeRequest.calls`: another of the client's agents whose workflow accepts the call). Left
 * out of a review's choices by default, so every review without them is asked exactly as before.
 */
export const OVERSIGHT_OFFERED_ONLY: readonly OversightActionName[] = [
  "change",
  "fix_flow",
  "call",
];

/** The decisions a cause allows by default: `OVERSIGHT_ALLOWED` less the ones offered only. */
export function oversightDefaults(cause: OversightCause): readonly OversightActionName[] {
  return OVERSIGHT_ALLOWED[cause].filter((a) => !OVERSIGHT_OFFERED_ONLY.includes(a));
}

/** The most changes the owner proposes in one run (ARCHITECTURE §10.26's limits). */
export const OWNER_CHANGES_PER_RUN = 3;

/**
 * The most moves the owner's loop makes in one run (§10.26's limits): each decision, each
 * lookup and each change counts one. `maxPerRun` still limits how many steps it steps into.
 */
export const OWNER_MOVES_PER_RUN = 12;

/** What the owner's loop may spend on model calls in one run, its first reviews included. */
export const OWNER_LOOP_MAX_COST_USD = "1.00";

/** How long a person has to answer the owner's question when the step gives no deadline. */
export const OWNER_ASK_DEADLINE = { after: "2 days", hours: "business" } as const;

/**
 * v0.25 (§10.26, build stage 4): the most processes the owner calls in its loop. Each call is one
 * of the run's moves too (`OWNER_MOVES_PER_RUN`).
 */
// DECISION: counted per run, as changes are: a run has one loop at a time (§10.26), and the moves
// that bound the loop are counted per run.
export const OWNER_CALLS_PER_LOOP = 3;

/** v0.26 (§10.26): the most draft fixes to the flow in one run. */
export const FLOW_FIXES_PER_RUN = 1;

/** v0.26: the most a draft fix's words may say (what to change in the workflow, and why). */
export const FLOW_FIX_MAX = 2000;

export const OVERSIGHT_NOTE_MAX = 2000;

/** A lasting fix in plain words, for the operator to apply in the builder (never applied here). */
// DECISION: `change` is plain words (what to change and where), not a bundle patch: nothing applies
// a proposal on its own, the operator does it in the builder (docs/plan.md §1.54).
export const OversightProposal = z.strictObject({
  summary: z.string().trim().min(1).max(300),
  change: z.string().trim().min(1).max(2000),
});
export type OversightProposal = z.infer<typeof OversightProposal>;

/** v0.19 (§10.15): memory notes an area owner may save from one decision, and their length. */
export const OWNER_REMEMBER_MAX = 2;
export const OWNER_REMEMBER_NOTE_MAX = 300;

/** Something an area owner wants to know next time; saved by code as its memory note. */
export const OwnerRemember = z.strictObject({
  note: z.string().trim().min(1).max(OWNER_REMEMBER_NOTE_MAX),
});
export type OwnerRemember = z.infer<typeof OwnerRemember>;

const common = {
  /** The agent's diagnosis: operator only, never shown to the client. */
  note: z.string().trim().min(1).max(OVERSIGHT_NOTE_MAX),
  /** Record ids the decision relied on (invariant 10). */
  sources: z.array(z.string().trim().min(1).max(200)).max(50).default([]),
  proposal: OversightProposal.optional(),
  /** v0.19: an area owner's notes for next time (offered only to area owners' reviews). */
  remember: z.array(OwnerRemember).max(OWNER_REMEMBER_MAX).optional(),
};

/**
 * The most the owner's question to a person may say. Staging, 2026-11-30: at 500 a question that
 * set out its options lost the last of them, and nobody could read them anywhere. 2,000 as an
 * agent's own question (`ASK_QUESTION_MAX`); the card cuts it with Show all, and its title is the
 * question's first sentence (`askItemTitle`).
 */
export const OVERSIGHT_QUESTION_MAX = 2000;

/**
 * Staging, 2026-11-29 (R-bc155c): a question over the limit (570 characters) threw the whole
 * decision away and the run went on unreviewed. It is cut at a word, as a person would read it.
 */
// DECISION: cut, not refused: the question is shown to a person, not acted on, and the finish
// schema stays as it is so recorded reviews keep their hashes.
function clipQuestion(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return raw;
  const q = (raw as { question?: unknown }).question;
  if (typeof q !== "string" || q.trim().length <= OVERSIGHT_QUESTION_MAX) return raw;
  const text = q.trim();
  const room = text.slice(0, OVERSIGHT_QUESTION_MAX - 1);
  const space = room.lastIndexOf(" ");
  const cut = (space > OVERSIGHT_QUESTION_MAX / 2 ? room.slice(0, space) : room).trimEnd();
  return { ...raw, question: `${cut}…` };
}

/** The longest title an inbox item takes. */
const ITEM_TITLE_MAX = 200;

/**
 * An owner's question's card title: the prefix ("Before we go on from "Code each receipt"") and the
 * question's first sentence, cut at a word with "…" when it is long. The whole question is the
 * card's Question; a title cut mid-word read as broken (staging, 2026-11-30).
 */
export function askItemTitle(prefix: string, question: string): string {
  const text = question.trim().replace(/\s+/g, " ");
  const first = /^(.+?[.?!])(\s|$)/.exec(text)?.[1] ?? text;
  const whole = `${prefix}: ${first}`;
  if (whole.length <= ITEM_TITLE_MAX) return whole;
  const room = whole.slice(0, ITEM_TITLE_MAX - 1);
  const space = room.lastIndexOf(" ");
  return `${(space > ITEM_TITLE_MAX / 2 ? room.slice(0, space) : room).trimEnd()}…`;
}

/** The most an instruction to a step may say. */
export const OVERSIGHT_INSTRUCTION_MAX = 1000;

/**
 * v0.25 (§10.26): what the step should do differently when it runs again, from what a person
 * answered or what the owner looked up. An AI step gets it beside its input, as data (`help`).
 */
const Instruction = z.string().trim().min(1).max(OVERSIGHT_INSTRUCTION_MAX);

export const OversightDecision = z
  .discriminatedUnion("action", [
    z.strictObject({ action: z.literal("continue"), ...common }),
    z.strictObject({
      action: z.literal("retry"),
      after: Duration.optional(),
      instruction: Instruction.optional(),
      ...common,
    }),
    z.strictObject({
      action: z.literal("retry_with"),
      /** The whole corrected input: checked against the step's own input schema before it runs. */
      input: z.record(z.string(), z.unknown()),
      instruction: Instruction.optional(),
      ...common,
    }),
    z.strictObject({
      action: z.literal("ask"),
      question: z.string().trim().min(1).max(OVERSIGHT_QUESTION_MAX),
      ...common,
    }),
    z.strictObject({
      action: z.literal("correct"),
      /**
       * v0.26: the step's whole corrected result, for the rest of this run: checked against the
       * step's declared output before the run goes on with it.
       */
      output: z.record(z.string(), z.unknown()),
      ...common,
    }),
    z.strictObject({
      action: z.literal("change"),
      /**
       * v0.25: one of the agent's writes (a tool it is bound to and offered), as an external
       * action with approval required: a person approves it before anything is written.
       */
      tool: z.string().trim().min(1).max(200),
      /** The tool's whole input: checked against the tool's own input schema first. */
      input: z.record(z.string(), z.unknown()),
      ...common,
    }),
    z.strictObject({
      action: z.literal("fix_flow"),
      /**
       * v0.26 (§10.26): what to change in the workflow so this run can reach its goal, and why,
       * in plain words with the evidence: the Builder's instruction. It changes nothing alone:
       * code checks the draft against the agent's charter, a second model reviews it, it is
       * test-run, and only the operator makes it the agent's version.
       */
      fix: z.string().trim().min(1).max(FLOW_FIX_MAX),
      ...common,
    }),
    z.strictObject({
      action: z.literal("call"),
      /**
       * v0.25 (§10.26, build stage 4): one of the processes the review was shown it may call
       * (`<agent slug>/<workflow slug>`). It runs as its own run under its own rules.
       */
      process: z.string().trim().min(1).max(200),
      /** What the called process is given: it reads it as a hand-off's `trigger.output`. */
      input: z.record(z.string(), z.unknown()),
      ...common,
    }),
    z.strictObject({ action: z.literal("stop"), ...common }),
  ])
  .meta({ id: "OversightDecision" });
export type OversightDecision = z.infer<typeof OversightDecision>;

export type ParsedDecision =
  | { ok: true; decision: OversightDecision }
  | { ok: false; reason: string };

/**
 * The agent's answer, checked: the schema, the decisions its cause allows and `after`'s bounds.
 * A refusal means no intervention: the step fails (or goes on) as it would without oversight.
 */
export function parseOversightDecision(
  raw: unknown,
  cause: OversightCause,
  // v0.13 M32: narrower, for a step that can't run again (its write reached the client's tool).
  allowed: readonly OversightActionName[] = oversightDefaults(cause),
): ParsedDecision {
  const r = OversightDecision.safeParse(clipQuestion(raw));
  if (!r.success) return { ok: false, reason: `invalid decision: ${z.prettifyError(r.error)}` };
  const decision = r.data;
  if (!OVERSIGHT_ALLOWED[cause].includes(decision.action)) {
    return { ok: false, reason: `${decision.action} is not allowed after a ${cause} step` };
  }
  if (!allowed.includes(decision.action)) {
    return { ok: false, reason: `${decision.action} is not allowed for this step` };
  }
  if (decision.action === "retry" && decision.after !== undefined) {
    if (parseDuration(decision.after) > OVERSIGHT_RETRY_AFTER_MAX_MS) {
      return { ok: false, reason: "a retry waits at most an hour" };
    }
  }
  return { ok: true, decision };
}

/**
 * The `finish` tool's input schema: one flat object, so every provider takes it. The answer is
 * then checked with OversightDecision (one validator, invariant 5).
 */
export function oversightFinishSchema(
  cause: OversightCause,
  // v0.13 M32
  allowed: readonly OversightActionName[] = oversightDefaults(cause),
  // v0.19: an area owner's review also offers `remember`. Off for every other review, so their
  // requests (and the recorded answers replayed by their hash) stay exactly as they were.
  options: { remember?: boolean } = {},
): Record<string, unknown> {
  // v0.26: `fix` only where `fix_flow` is offered, so other reviews' requests stay as they were.
  const fixFlow = allowed.includes("fix_flow")
    ? {
        fix: {
          type: "string",
          description:
            "fix_flow only: what to change in the workflow so this run reaches its goal, and why, in plain words with the evidence. The Builder drafts it; this run finishes on the draft, every write signed by a person.",
          maxLength: FLOW_FIX_MAX,
        },
      }
    : {};
  // v0.25 (build stage 4): `process` only where `call` is offered, likewise.
  const call = allowed.includes("call")
    ? {
        process: {
          type: "string",
          description:
            'call only: the process to start, one of those listed under "Processes you may call". It runs under its own rules; you review the step again once it has ended.',
        },
      }
    : {};
  // v0.25: `tool` only where `change` is offered, so other reviews' requests stay as they were.
  const change = allowed.includes("change")
    ? {
        tool: {
          type: "string",
          description:
            'change only: the write to propose, one of the tools listed under "Changes you may propose". A person approves it before anything is written.',
        },
      }
    : {};
  return {
    type: "object",
    properties: {
      ...(options.remember
        ? {
            remember: {
              type: "array",
              maxItems: OWNER_REMEMBER_MAX,
              description:
                "Optional: at most 2 short notes worth knowing next time in this area (a fact about this client's work, not this run), each under 300 characters.",
              items: {
                type: "object",
                properties: { note: { type: "string" } },
                required: ["note"],
              },
            },
          }
        : {}),
      action: { type: "string", enum: [...allowed] },
      note: {
        type: "string",
        description: "Your diagnosis for the operator: what went wrong and why you decided this.",
        maxLength: OVERSIGHT_NOTE_MAX,
      },
      sources: {
        type: "array",
        items: { type: "string" },
        description: "Record ids your decision relied on.",
      },
      after: {
        type: "string",
        description: 'retry only: how long to wait first, e.g. "30 seconds" (at most "1 hour").',
      },
      input: {
        type: "object",
        description: inputWords(Boolean(change.tool), Boolean(call.process)),
      },
      ...change,
      ...call,
      ...fixFlow,
      output: {
        type: "object",
        description:
          "correct only: the step's whole corrected result (every field it gave, with the ones that were wrong fixed). The run goes on with it; the step doesn't run again.",
      },
      instruction: {
        type: "string",
        description:
          "retry or retry_with, an AI step only: what the step should do differently when it runs again, from what the person answered or what you looked up. The step reads it beside its input.",
        maxLength: OVERSIGHT_INSTRUCTION_MAX,
      },
      question: {
        type: "string",
        description: "ask only: the question for the person, in plain words.",
      },
      proposal: {
        type: "object",
        description:
          "Optional: a lasting fix the operator could make so this doesn't happen again.",
        properties: { summary: { type: "string" }, change: { type: "string" } },
        required: ["summary", "change"],
      },
    },
    required: ["action", "note", "sources"],
  };
}

/** The `input` field's words: what it is for each offered decision that takes one. */
function inputWords(change: boolean, call: boolean): string {
  if (!change && !call) return "retry_with only: the whole corrected input for the step.";
  const parts = [
    "retry_with: the whole corrected input for the step",
    ...(change ? ["change: the whole input for the tool"] : []),
    ...(call ? ["call: what the process is given"] : []),
  ];
  return `${parts.join("; ")}.`;
}

// ── R6: the owner (ARCHITECTURE §10.14 "Agents and their owner"; docs/plan.md §1.86, §9) ──────
//
// The owner is v0.13's oversight under its proper name: the same settings, the same decisions and
// the same review. R6 adds which v4 steps it watches and the cheap watch's signals (watch.ts).

/**
 * The steps the owner watches: v3's skill and action steps, and v4's read, skill, write and
 * conversation steps (a v4 step's checks run inside it, so they are watched with it). Person,
 * notify and logic steps are a person's or the plan's, never the owner's.
 */
export const OWNER_WATCHED_KINDS = ["skill", "action", "read", "write", "conversation"] as const;

/** A step the owner watches. */
export type OwnerWatchedStep = ReadStep | ProcessSkillStep | WriteStep | ConversationStep;

/**
 * Supervisor audit (owner, 2026-12-06: "every failure, of any step kind"): a step the owner
 * reviews. A watched step is reviewed as before; any other step (a fork, a for each, a match, a
 * tell, a person, a collect, a hand off, a wait) only when it fails, to say why and what would
 * fix it: its one decision is `stop`, with a note and a proposal for the operator.
 */
export type OwnerReviewedStep = OwnerWatchedStep | ProcessStep;

/** Whether a step under review is one the owner watches (and may correct or run again). */
export function isOwnerWatched(step: OwnerReviewedStep): step is OwnerWatchedStep {
  return ownerWatches(step);
}

/** The decisions a failure of a step the owner doesn't watch allows. */
export const OWNER_UNWATCHED_FAILED: readonly OversightActionName[] = ["stop"];

/**
 * A failure running the step again can't get past: the model refused the file itself, or the file
 * can't be read at all. AP tests, 2026-12-02: on "Could not process image" the owner retried the
 * same file ("Before we try again") and its question to the sender was never sent.
 */
// DECISION: matched on the error's words, as the providers and our documents capability write
// them; anything not listed may still pass, and keeps every decision it had.
const CANNOT_PASS = [
  /could not process image/i,
  /image (?:is )?(?:not supported|too large|invalid)/i,
  /unsupported (?:image|file|media) (?:type|format)/i,
  /(?:pdf|document) (?:is )?(?:password[- ]protected|encrypted|corrupt|damaged)/i,
  /can't be (?:read|extracted)/i,
  /too long to read in one step/i,
];

export function cannotPassByRetrying(error: string): boolean {
  return CANNOT_PASS.some((p) => p.test(error));
}

export function ownerWatches(step: { kind: string }): boolean {
  return (OWNER_WATCHED_KINDS as readonly string[]).includes(step.kind);
}

/** Whether a failure of the step goes to the owner: a watched step whose failures are reviewed. */
export function ownerReviewsFailure(
  settings: Pick<OversightSettings, "review"> | undefined,
  step: { kind: string; review?: StepReview | undefined },
): boolean {
  return ownerWatches(step) && reviewsFailures(settings, step);
}

/**
 * Whether a step that succeeded goes to the owner: v0.13's rule (`reviewsAfterSuccess`), or a
 * signal from the cheap watch while the owner reviews anything at all. `off` on the step wins.
 * With no signals this is exactly `reviewsAfterSuccess` for a watched step.
 */
// DECISION: a signal is reviewed under `failures` too (the cheap watch is there so that an owner
// set to review failures still notices a result that is plainly off); never under `off`.
export function ownerReviewsSuccess(
  settings: Pick<OversightSettings, "review"> | undefined,
  step: { kind: string; review?: StepReview | undefined },
  checkpoint: boolean,
  signals: readonly AnomalySignal[] = [],
): boolean {
  if (!ownerWatches(step)) return false;
  if (reviewsAfterSuccess(settings, step, checkpoint)) return true;
  if (signals.length === 0 || step.review === "off") return false;
  return settings !== undefined && settings.review !== "off";
}

/**
 * A conversation never runs again with a new input: that would start over with the person
 * (docs/plan.md §1.66). Its failed turn may be retried: each message it sent is keyed.
 */
export const OWNER_CONVERSATION_ALLOWED: Record<OversightCause, readonly OversightActionName[]> = {
  failed: ["retry", "ask", "stop"],
  checkpoint: ["continue", "ask", "stop"],
};

/** The decisions the owner may make about this step for this cause. */
export function ownerAllowedActions(
  step: { kind: string },
  cause: OversightCause,
): readonly OversightActionName[] {
  return step.kind === "conversation"
    ? OWNER_CONVERSATION_ALLOWED[cause]
    : oversightDefaults(cause);
}

/**
 * The approval an owner's `ask` follows: who is asked, how long they have, what a "no" does. The
 * step's `checks.approval`, by its first approver.
 */
// DECISION: an ask is one question, so it goes to the first approver and waits on that approver's
// deadline (clock time); `in_turn`, `any` and `all` belong to the step's own approval.
export function ownerStepApproval(step: OwnerWatchedStep): Approval {
  const check = "checks" in step ? step.checks?.approval : undefined;
  const first = check?.approvers?.[0];
  return {
    required: check?.required ?? DEFAULT_APPROVAL.required,
    ...(first?.who ? { approver: first.who } : {}),
    ...(first?.deadline ? { timeout: first.deadline.after } : {}),
    onReject: check?.onReject ?? DEFAULT_APPROVAL.onReject,
  };
}

/** The step's words for people: its client label, else its name (`clientLabel`'s rule, any step). */
export function ownerStepLabel(step: Pick<OwnerWatchedStep, "name" | "client">): string {
  return step.client?.label ?? step.name;
}

// ── Helpers ─────────────────────────────────────────────────────────────────────────────────────

/** Top-level fields whose value differs between two inputs, in the corrected input's order. */
export function changedFields(before: unknown, after: unknown): string[] {
  const a = isRecord(before) ? before : {};
  const b = isRecord(after) ? after : {};
  const keys: string[] = [];
  for (const k of [...Object.keys(b), ...Object.keys(a)]) {
    if (keys.includes(k)) continue;
    if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) keys.push(k);
  }
  return keys;
}

/**
 * The ids a corrected input names that the review was never shown: in each changed field that
 * holds ids (`id`, `…Id`, `…Ids`, `…_id`, or a schema property marked `x-document` or
 * `format: "uuid"`, or a list of them), every value not found word for word in `seen`, the data
 * the review read. Staging, 2026-11-28: a review "corrected" `doc_8f3a1c2e…` into the UUID
 * `8f3a1c2e-7b4d-…` by reformatting it; an id reshaped is a different record or none, so a
 * corrected id must be one the data holds. Empty: the correction invents no id.
 */
export function inventedIds(
  before: unknown,
  after: unknown,
  schema: unknown,
  seen: string,
): string[] {
  const b = isRecord(after) ? after : {};
  const props = isRecord(schema) && isRecord(schema.properties) ? schema.properties : {};
  const out: string[] = [];
  for (const key of changedFields(before, after)) {
    if (!isIdField(key, props[key])) continue;
    for (const value of strings(b[key])) {
      if (value.trim() && !seen.includes(value) && !out.includes(value)) out.push(value);
    }
  }
  return out;
}

function isIdField(key: string, prop: unknown): boolean {
  if (key === "id" || /(Id|Ids|_id|_ids)$/.test(key)) return true;
  const marked = (p: unknown) => isRecord(p) && (p["x-document"] === true || p.format === "uuid");
  return marked(prop) || (isRecord(prop) && marked(prop.items));
}

function strings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  return [];
}

/**
 * A field's words for people: its schema `title` when it has one, else its name in words
 * (`vendorName` → "vendor name").
 */
export function fieldLabel(schema: unknown, key: string): string {
  const props = isRecord(schema) && isRecord(schema.properties) ? schema.properties : null;
  const prop = props && Object.hasOwn(props, key) ? props[key] : null;
  const title = isRecord(prop) && typeof prop.title === "string" ? prop.title.trim() : "";
  if (title) return title;
  let out = "";
  for (let i = 0; i < key.length; i++) {
    const c = key.charAt(i);
    if (c === "_" || c === "-" || c === ".") {
      if (!out.endsWith(" ")) out += " ";
    } else if (c >= "A" && c <= "Z") {
      if (out && !out.endsWith(" ")) out += " ";
      out += c.toLowerCase();
    } else {
      out += c;
    }
  }
  return out.trim();
}

/**
 * The step a durable name stands for, without loop indexes: `each:3:check` → `each:check`, so every
 * iteration of a loop shares one proposal.
 */
export function stepPathOf(nodeId: string): string {
  return nodeId
    .split(":")
    .filter((part) => part !== "" && !isDigits(part))
    .join(":");
}

/** Lower case, single spaces: two wordings of the same summary give the same fingerprint. */
function normalise(text: string): string {
  let out = "";
  let space = false;
  for (const c of text.toLowerCase()) {
    if (c === " " || c === "\n" || c === "\t" || c === "\r") {
      space = out.length > 0;
      continue;
    }
    if (space) out += " ";
    space = false;
    out += c;
  }
  return out;
}

/**
 * A proposal's fingerprint (docs/plan.md §1.54): the agent, the workflow and the step, so a step
 * has one open proposal at a time. An owner's suggestion adds its fixed `summary`.
 *
 * DECISION (staging, 2026-12-06: 68 open proposals over 38 steps, 7 for one step from one run in
 * one minute): a run's proposal is not keyed on its summary. The model words the same fix a new
 * way each time, so the summary made every wording a new item; a later proposal for a step whose
 * proposal is still open joins that item.
 */
export function oversightFingerprint(input: {
  agentId: string;
  workflowSlug: string;
  nodeId: string;
  summary?: string;
}): string {
  const parts = ["oversight", input.agentId, input.workflowSlug, stepPathOf(input.nodeId)];
  if (input.summary !== undefined) parts.push(normalise(input.summary));
  return parts.join("|");
}

function isDigits(s: string): boolean {
  if (s.length === 0) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Staging, 2026-11-29 (R-96be18): a person's answer to a step's question, as the step's re-run is
 * handed it (`help`), so the step knows a person said it. The owner's instruction and a
 * continuation's words stay plain text.
 */
export interface PersonAnswer {
  from: "person";
  answer: unknown;
}

export function personAnswer(answer: unknown): PersonAnswer {
  return { from: "person", answer };
}

export function isPersonAnswer(help: unknown): help is PersonAnswer {
  return (
    typeof help === "object" &&
    help !== null &&
    !Array.isArray(help) &&
    (help as { from?: unknown }).from === "person" &&
    Object.hasOwn(help, "answer")
  );
}

/** How the step is told a person answered it. */
export const PERSON_ANSWERED =
  "A person answered your question. Their answer is the client's decision for this case: follow it as far as your tools allow, and say what you couldn't do.";
