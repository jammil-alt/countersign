// A step's address (owner, 2026-11-30): something to bring to Claude Code and find exactly. Made of
// codes, never names, so two agents both called "Orders" can't be confused: the client's and the
// agent's codes (`C-`, `A-` and the last 6 hex characters of the id, as a run's `R-` is), the
// version, and the step's number as the chart and the SOP show it ("5 A1", "6.2"; ./numbers.ts).
//
//   A-9b1c3e/5A1          the step as it is live in that agent (a client's agent or a template)
//   A-9b1c3e/W2/3         an agent with more than one workflow: its 2nd, step 3
//   A-9b1c3e/v7/5A1       pinned to version 7 (read; nothing writes it)
//   R-1a2b3c/5A1          that step in run R-1a2b3c (the run pins its version)
//
// Owner, 2026-11-30: no client part. An agent's id is unique and it belongs to one client, so its
// code says which client; `C-<code>/` before it is still read, and must agree.
//
// DECISION: a step's number moves when a step is added before it, so an address names the step in
// one version; the lookup turns it into the step's own id, which never changes, before anything is
// edited.

import { loopStepNumber, pathLetter, pathStepNumber } from "./numbers";

/** A client's code: `C-` and the last 6 hex characters of its id. */
export function clientCode(id: string): string {
  return `C-${tail(id)}`;
}

/** An agent's (or a template's) code: `A-` and the last 6 hex characters of its id. */
export function agentCode(id: string): string {
  return `A-${tail(id)}`;
}

function tail(id: string): string {
  return id.replace(/-/g, "").slice(-6).toLowerCase();
}

/** Whether `id` has this code's 6 hex characters (`C-…`, `A-…` or `R-…`, or bare). */
export function codeMatches(code: string, id: string): boolean {
  return code.replace(/^[a-z]-/i, "").toLowerCase() === tail(id);
}

interface NumberedStep {
  id: string;
  kind: string;
  steps?: unknown;
  paths?: unknown;
  otherwise?: unknown;
}

/**
 * Every step of a workflow by its number, in run order, as the chart numbers it: top-level steps
 * 1, 2, …; a fork's paths lettered A, B, … then Otherwise ("5 A1"); a loop's steps "6.2". A
 * workflow's closing End has no number, as on the chart.
 */
export function stepNumbers(workflow: { steps?: unknown }): { number: string; id: string }[] {
  const out: { number: string; id: string }[] = [];
  const visit = (step: NumberedStep, number: string) => {
    out.push({ number, id: step.id });
    if (step.kind === "fork" || step.kind === "if") {
      const paths = Array.isArray(step.paths) ? (step.paths as { steps?: unknown }[]) : [];
      paths.forEach((p, i) => {
        listOf(p.steps).forEach((c, j) => {
          visit(c, pathStepNumber(number, pathLetter(i), j));
        });
      });
      const other = (step.otherwise as { steps?: unknown } | undefined)?.steps;
      listOf(other).forEach((c, j) => {
        visit(c, pathStepNumber(number, pathLetter(paths.length), j));
      });
    } else if (step.kind === "for_each" || step.kind === "repeat") {
      listOf(step.steps).forEach((c, j) => {
        visit(c, loopStepNumber(number, j));
      });
    }
  };
  const top = listOf(workflow.steps);
  const counted = top.at(-1)?.kind === "end" ? top.slice(0, -1) : top;
  counted.forEach((s, i) => {
    visit(s, String(i + 1));
  });
  return out;
}

function listOf(v: unknown): NumberedStep[] {
  return Array.isArray(v)
    ? (v.filter((s) => s && typeof s === "object" && typeof s.id === "string") as NumberedStep[])
    : [];
}

/** A step number as an address writes it: no spaces ("5 A1" → "5A1"), upper-case letters. */
export function compactNumber(number: string): string {
  return number.replace(/\s+/g, "").toUpperCase();
}

/** The step with this number (either form) in a workflow, or null. */
export function stepAt(workflow: { steps?: unknown }, number: string): string | null {
  const want = compactNumber(number);
  return stepNumbers(workflow).find((s) => compactNumber(s.number) === want)?.id ?? null;
}

/** The number of a step (by id) in a workflow, or null. */
export function numberOf(workflow: { steps?: unknown }, stepId: string): string | null {
  return stepNumbers(workflow).find((s) => s.id === stepId)?.number ?? null;
}

export interface StepAddress {
  agentId: string;
  /** Left out: the agent's latest version. */
  version?: number;
  /** The workflow's position from 1; only when the agent has more than one. */
  workflow?: number;
  /** The step's number ("5 A1"); left out: the agent itself. */
  step?: string;
}

/** `A-9b1c3e/5A1` (with `v7/` before the step when a version is given). */
export function formatAddress(a: StepAddress): string {
  return [
    agentCode(a.agentId),
    ...(a.version !== undefined ? [`v${a.version}`] : []),
    ...(a.workflow !== undefined ? [`W${a.workflow}`] : []),
    ...(a.step ? [compactNumber(a.step)] : []),
  ].join("/");
}

/** A run's step as people see it: `R-1a2b3c/5A1`. */
export function formatRunStep(shortRunId: string, number: string, workflow?: number): string {
  return [
    shortRunId,
    ...(workflow !== undefined ? [`W${workflow}`] : []),
    compactNumber(number),
  ].join("/");
}

export type ParsedAddress =
  | {
      kind: "step";
      /** The client's code's 6 hex characters; null for a template. */
      client: string | null;
      agent: string;
      version: number | null;
      workflow: number | null;
      step: string | null;
    }
  | { kind: "run"; run: string; workflow: number | null; step: string | null };

const HEX6 = /^[0-9a-f]{6}$/;
const STEP = /^\d+(?:(?:[A-Z]+\d+)|(?:\.\d+))*$/;

/** Reads an address or a run step reference; null when it is neither. Case and spaces don't count. */
export function parseAddress(text: string): ParsedAddress | null {
  const parts = text
    .trim()
    .split("/")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const code = (p: string | undefined, letter: string) => {
    const m = new RegExp(`^${letter}-([0-9a-f]{6})$`, "i").exec(p ?? "");
    return m?.[1] && HEX6.test(m[1].toLowerCase()) ? m[1].toLowerCase() : null;
  };
  let i = 0;
  const run = code(parts[0], "R");
  let client: string | null = null;
  let agent: string | null = null;
  if (run) {
    i = 1;
  } else {
    client = code(parts[0], "C");
    if (client) i = 1;
    agent = code(parts[i], "A");
    if (!agent) return null;
    i += 1;
  }
  let version: number | null = null;
  let workflow: number | null = null;
  let step: string | null = null;
  for (; i < parts.length; i++) {
    const p = parts[i] as string;
    const v = /^v(\d{1,6})$/i.exec(p);
    const w = /^w(\d{1,3})$/i.exec(p);
    if (v && !run && version === null && workflow === null && step === null) version = Number(v[1]);
    else if (w && workflow === null && step === null) workflow = Number(w[1]);
    else if (step === null && STEP.test(compactNumber(p))) step = compactNumber(p);
    else return null;
  }
  return run
    ? { kind: "run", run, workflow, step }
    : { kind: "step", client, agent: agent as string, version, workflow, step };
}
