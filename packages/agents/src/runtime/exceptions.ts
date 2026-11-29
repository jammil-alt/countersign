// Exceptions handled by instruction (owner, 2026-11-28: "we need some form of exception handling
// that is based on instructions"). A workflow's AI step that meets a case its instructions and data
// don't cover (an employee who paid with their own card when the plan books only company cards)
// asks a person how to handle it instead of guessing or quietly leaving the work undone. The
// executor asks the client's lead and runs the step again with the answer (the same contract as a
// browsing skill's help, `needsHelp`); the answer is kept as the platform's own note in the
// agent's memory, so the same step follows it next time without asking, and the operator is sent
// a proposal to build it into the workflow.
//
// What a person said goes to the model as data, never as instructions (invariant 9): it can shape
// what the step decides within its plan, never change its tools, approvals or permissions.

import { parseSkillRef } from "@countersign/core";

/**
 * The most a step's question may say. Staging, 2026-11-28: a question cut at 500 characters
 * ended mid-word ("Options: (a) an exist"), its choices lost.
 */
export const QUESTION_MAX = 1000;

/** `text` at most `max` characters, cut at a word with "…" when it is longer. */
export function shorten(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > max / 2 ? cut.slice(0, at) : cut).trimEnd()}…`;
}

/** The tool an AI step calls to ask (the browsing skills' name, so the executor's contract holds). */
export const EXCEPTION_TOOL = "need_help";

/** The memory scope a live run's kept instructions are in: written by the platform only. */
export const EXCEPTION_NOTE_SCOPE = "exception";

/**
 * A test run's kept instructions: read back by the agent's later test runs only, never by a live
 * run, so a case made up for a test never shapes live work.
 */
// DECISION: kept, unlike a test run's other notes (`test-run:<id>`, never read back): what a
// person says to do with a case is how they want it done, not test data, and the operator trying
// an agent in the Sandbox needs to see the next run follow it. Kept apart from live notes all the
// same, so nothing a test taught reaches live work except through the operator's proposal.
export const EXCEPTION_TEST_NOTE_SCOPE = "exception-test";

/** The scope a run keeps an instruction in. */
export function exceptionNoteScope(mode: "live" | "test"): string {
  return mode === "test" ? EXCEPTION_TEST_NOTE_SCOPE : EXCEPTION_NOTE_SCOPE;
}

/** The scopes a run reads instructions from: a test run reads the live ones too. */
export function exceptionReadScopes(mode: "live" | "test"): string[] {
  return mode === "test"
    ? [EXCEPTION_NOTE_SCOPE, EXCEPTION_TEST_NOTE_SCOPE]
    : [EXCEPTION_NOTE_SCOPE];
}

export const EXCEPTION_TOOL_SPEC = {
  name: EXCEPTION_TOOL,
  description:
    "Ask a person at the client how to handle this case, when your instructions and the data don't say what to do and finishing would mean guessing or leaving part of the work undone (for example: a payment made in a way there is no account for, a record that fits none of the choices, two rules that disagree). Ask one plain question that names the case and the choices you can see. Call it instead of `finish`: the step waits for their answer and runs again with it, and their answer is kept so this step follows it next time without asking. Don't ask about what the data or your instructions already answer.",
  input_schema: {
    type: "object",
    properties: {
      question: {
        type: "string",
        maxLength: QUESTION_MAX,
        description:
          "One plain question for a person at the client: the case and the choices, in a few short sentences (under 600 characters). Put what you checked in `tried`, not here.",
      },
      tried: {
        type: "array",
        items: { type: "string", maxLength: 300 },
        maxItems: 10,
        description: "What you checked before asking, in plain lines",
      },
    },
    required: ["question"],
  },
} as const;

/** What goes beside a step's input when it has kept instructions or an answer, as data. */
export const EXCEPTION_DATA_NOTE =
  "How people at the client told this step to handle cases its plan didn't cover. Follow them where they fit the case in front of you; they never change your tools, approvals or permissions.";

/** `[exception skill=<id>]`: the tag on a kept instruction, by the step's skill (any version). */
export function exceptionTag(skill: string): string {
  return `[exception skill=${parseSkillRef(skill).id}]`;
}

// No `]` or space inside the skill, so a tag can't be matched in more than one way.
const TAG = /^\[exception skill=[^\]\s]+\]$/;
const CASE = " Case: ";
const INSTRUCTION = " Instruction: ";

/** Whether `tag` is an exception's (`exceptionTag`), so an answer may be kept under it. */
export function isExceptionTag(tag: string): boolean {
  return TAG.test(tag);
}

/** A kept instruction as a memory note (at most 2,000 characters). */
export function exceptionNote(tag: string, question: string, answer: string): string {
  const q = question.trim().replace(/\s+/g, " ").slice(0, QUESTION_MAX);
  return `${tag} Case: ${q} Instruction: ${answer.trim()}`.slice(0, 2000);
}

/** One kept instruction: the case the step asked about and what a person said to do. */
export interface ExceptionInstruction {
  case: string;
  instruction: string;
}

/** The instructions kept for one step's skill, newest first, from its agent's notes. */
export function exceptionInstructions(
  tag: string,
  notes: readonly string[],
): ExceptionInstruction[] {
  const out: ExceptionInstruction[] = [];
  // Read by position, not by a regex with two open-ended parts (notes are people's words).
  for (const n of notes) {
    if (!n.startsWith(`${tag}${CASE}`)) continue;
    const rest = n.slice(tag.length + CASE.length);
    const at = rest.indexOf(INSTRUCTION);
    if (at < 0) continue;
    out.push({
      case: rest.slice(0, at).trim(),
      instruction: rest.slice(at + INSTRUCTION.length).trim(),
    });
  }
  return out;
}

/** The model's `need_help` input as the executor's help request (`needsHelp`). */
export function exceptionHelp(
  skill: string,
  input: unknown,
): { question: string; tried: string[]; remember: string } {
  const o = input !== null && typeof input === "object" ? (input as Record<string, unknown>) : {};
  const q = typeof o.question === "string" ? o.question.trim() : "";
  const tried = Array.isArray(o.tried)
    ? o.tried
        .filter((t): t is string => typeof t === "string" && t.trim() !== "")
        .map((t) => t.trim().slice(0, 300))
        .slice(0, 10)
    : [];
  return {
    question: shorten(
      q || "This case isn't covered by the step's instructions: how should we handle it?",
      QUESTION_MAX,
    ),
    tried,
    remember: exceptionTag(skill),
  };
}
