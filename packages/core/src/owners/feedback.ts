// Feedback on the owner's work in a run (owner, 2026-11-28: "a UI that allows to audit the decision
// process and even provide feedback that can get added to the memory md of the agent"). The
// operator reads what the area owner did in a run (the back office's "Agent run" tab) and says
// whether a decision was right; the feedback is added to the owner's notes, its Markdown memory
// file (§10.15), as a new version, so every later review reads it as the operator's own words.

import { OWNER_NOTES_MAX } from "./definition";

export const OWNER_FEEDBACK_VERDICTS = ["right", "wrong", "note"] as const;
export type OwnerFeedbackVerdict = (typeof OWNER_FEEDBACK_VERDICTS)[number];

/** The most one piece of feedback may say. */
export const OWNER_FEEDBACK_MAX = 1000;

/** The heading feedback goes under in the owner's notes. */
export const OWNER_FEEDBACK_HEADING = "## Feedback on runs";

const VERDICT_WORDS: Record<OwnerFeedbackVerdict, string> = {
  right: "right call",
  wrong: "wrong call",
  note: "note",
};

/**
 * One line of feedback: "- 2026-11-28, run R-2bd972, Code each receipt (wrong call): Book
 * personally paid receipts as a bill to the employee."
 */
export function ownerFeedbackLine(f: {
  date: string;
  run: string;
  step?: string | null;
  verdict: OwnerFeedbackVerdict;
  text: string;
}): string {
  const where = [f.date, `run ${f.run}`, f.step?.trim() || null].filter(Boolean).join(", ");
  const text = f.text.trim().replace(/\s+/g, " ");
  return `- ${where} (${VERDICT_WORDS[f.verdict]}): ${text}`;
}

/**
 * The owner's notes with one more line of feedback under `OWNER_FEEDBACK_HEADING` (added at the
 * end when the notes have none), or null when they would grow past `OWNER_NOTES_MAX`.
 */
// DECISION: appended under one heading, newest last, never rewritten: the notes are the
// operator's, and each piece of feedback is a new version they can read back or undo by editing.
export function appendOwnerFeedback(notes: string, line: string): string | null {
  const body = notes.trimEnd();
  const at = body.indexOf(OWNER_FEEDBACK_HEADING);
  let next: string;
  if (at < 0) {
    next = `${body ? `${body}\n\n` : ""}${OWNER_FEEDBACK_HEADING}\n\n${line}\n`;
  } else {
    // The end of the feedback section: the next heading of the same or a higher level, else the end.
    const after = at + OWNER_FEEDBACK_HEADING.length;
    const rest = body.slice(after);
    const m = /\n#{1,2} /.exec(rest);
    const end = m ? after + m.index : body.length;
    const section = body.slice(0, end).trimEnd();
    next = `${section}\n${line}\n${end < body.length ? `\n${trimNewlinesStart(body.slice(end))}\n` : ""}`;
  }
  return next.length > OWNER_NOTES_MAX ? null : next;
}

/** `text` without the line breaks it starts with (a loop, not a regex: notes are long). */
function trimNewlinesStart(text: string): string {
  let i = 0;
  while (text[i] === "\n") i++;
  return text.slice(i);
}
