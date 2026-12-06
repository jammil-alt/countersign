// Collect reports (owner, 2026-11-24): a report emailed to its step's address, the agent's own
// address with the step's number, `mae.a1b2c3.1b@` (core `shortStepAddress`), or with `+<step id>` in
// the long form (core `agentStepAddress`). The sender's From address must be the
// contact a link of that step is open for, proven by DMARC or not (the file is marked either way); the files go to that link as if they had been
// uploaded on its page, so the step checks them as it checks any upload, asks again when they
// don't pass, and stops following up when they do. Mail to a step never starts a run.

import {
  acceptsFile,
  type FormDefinition,
  processes,
  stepNumberPart,
  stepNumbers,
  steps,
} from "@countersign/core";
import { formRequest, run, type Tx } from "@countersign/db";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

/** A v5 workflow's Do step that collects reports, as the collect step the engine runs. */
function collectStepOf(step: steps.Step): processes.CollectStep | null {
  if (step.kind !== "do" || step.doneBy !== "person" || step.uses?.type !== "collect") return null;
  const c = step.collect;
  if (!c) return null;
  return { id: step.id, name: step.name, kind: "collect", ...c } as processes.CollectStep;
}

/** The tags of the collect steps in an agent's enabled workflows (`stepTag` of each id). */
export function collectStepTags(bundle: {
  workflows: readonly { enabled: boolean; workflow: unknown }[];
}): Set<string> {
  const out = new Set<string>();
  for (const wf of bundle.workflows) {
    if (!wf.enabled) continue;
    const parsed = steps.Workflow.safeParse(wf.workflow);
    if (!parsed.success) continue;
    steps.eachStep(parsed.data.steps, ({ step }) => {
      if (collectStepOf(step)) out.add(step.id.toLowerCase());
    });
  }
  return out;
}

/**
 * Short addresses (owner, 2026-12-06): the collect step an address's number names in the agent's
 * live version, as its tag (`stepTag`), or null when the number names no collect step. `workflow`
 * is the workflow's position from 1, the first when the address has none.
 */
export function collectTagAtNumber(
  bundle: { workflows: readonly { enabled: boolean; workflow: unknown }[] },
  ref: { workflow: number | null; step: string },
): string | null {
  const wf = bundle.workflows[(ref.workflow ?? 1) - 1];
  if (!wf?.enabled) return null;
  const parsed = steps.Workflow.safeParse(wf.workflow);
  if (!parsed.success) return null;
  const at = stepNumbers(parsed.data).find((n) => stepNumberPart(n.number) === ref.step);
  if (!at) return null;
  const tag = at.id.toLowerCase();
  return collectStepTags({ workflows: [wf] }).has(tag) ? tag : null;
}

/**
 * The address's number for a collect step: its workflow's position from 1 and its number as the
 * chart shows it, in the bundle (the live version), or null when the bundle has no such step.
 */
export function collectStepNumber(
  bundle: { workflows: readonly { workflow: unknown }[] },
  stepId: string,
): { workflow: number; number: string } | null {
  for (const [i, wf] of bundle.workflows.entries()) {
    const parsed = steps.Workflow.safeParse(wf.workflow);
    if (!parsed.success) continue;
    const at = stepNumbers(parsed.data).find((n) => n.id === stepId);
    if (at) return { workflow: i + 1, number: at.number };
  }
  return null;
}

/** Whether a link's node (`<step>:<i>:r<n>:ask`, maybe inside a loop) belongs to the step. */
export function linkOfStep(nodeId: string, tag: string): boolean {
  const segs = nodeId.toLowerCase().split(":");
  const n = segs.length;
  return (
    n >= 4 &&
    segs[n - 1] === "ask" &&
    /^r\d+$/.test(segs[n - 2] as string) &&
    /^\d+$/.test(segs[n - 3] as string) &&
    segs[n - 4] === tag
  );
}

/**
 * The collect steps this contact has a report open on for the agent (as tags), for the short
 * address whose number moved: when it names one, that step takes the mail.
 */
export async function openCollectTags(
  tx: Tx,
  input: {
    tenantId: string;
    agentId: string;
    contactId: string;
    at: Date;
    tags: ReadonlySet<string>;
  },
): Promise<string[]> {
  const rows = await tx
    .select({ nodeId: formRequest.nodeId, dueAt: formRequest.dueAt })
    .from(formRequest)
    .where(
      and(
        eq(formRequest.tenantId, input.tenantId),
        eq(formRequest.agentId, input.agentId),
        eq(formRequest.contactId, input.contactId),
        eq(formRequest.status, "open"),
      ),
    );
  const open = new Set<string>();
  for (const r of rows) {
    if (r.dueAt.getTime() <= input.at.getTime()) continue;
    for (const tag of input.tags) if (linkOfStep(r.nodeId, tag)) open.add(tag);
  }
  return [...open];
}

export interface EmailedFile {
  id: string;
  filename: string;
  mimeType: string;
}

export interface HandedTo {
  formRequestId: string;
  runId: string;
  reachOutId: string | null;
}

type LinkRow = typeof formRequest.$inferSelect;

/** The step's links open for this contact, due first first. */
export async function openLinks(
  tx: Tx,
  input: { tenantId: string; agentId: string; tag: string; contactId: string; at: Date },
): Promise<LinkRow[]> {
  const rows = await tx
    .select()
    .from(formRequest)
    .where(
      and(
        eq(formRequest.tenantId, input.tenantId),
        eq(formRequest.agentId, input.agentId),
        eq(formRequest.contactId, input.contactId),
        eq(formRequest.status, "open"),
      ),
    )
    .orderBy(asc(formRequest.dueAt));
  return rows.filter(
    (r) => linkOfStep(r.nodeId, input.tag) && r.dueAt.getTime() > input.at.getTime(),
  );
}

/**
 * Gives the files to one of the open links: the one whose report takes every file's format, else
 * the one due first. Null when it was answered or closed meanwhile.
 */
// DECISION: when one owner has two reports open on the step, the files go to the report that takes
// all of them, then to the one due first; a file in the wrong report fails its checks there and
// the owner is asked again with the reason, as with an upload.
export async function handToOpenLink(
  tx: Tx,
  input: {
    open: readonly LinkRow[];
    tenantId: string;
    files: readonly EmailedFile[];
    at: Date;
    messageId: string | null;
    /** Whether DMARC proved the sender; kept on the link's log. */
    proven?: boolean;
  },
): Promise<HandedTo | null> {
  const { open } = input;
  if (open.length === 0 || input.files.length === 0) return null;
  const question = (r: LinkRow) =>
    (r.definition as unknown as FormDefinition).questions.find(
      (q) => q.id === processes.COLLECT_FILE_QUESTION && q.type === "files",
    );
  const takesAll = open.find((r) => {
    const q = question(r);
    return q?.type === "files" && input.files.every((f) => acceptsFile(q, f.mimeType));
  });
  const chosen = takesAll ?? open[0];
  if (!chosen) return null;
  const answer = input.files.map((f) => ({ documentId: f.id, filename: f.filename }));
  const answers = { [processes.COLLECT_FILE_QUESTION]: answer };
  const [updated] = await tx
    .update(formRequest)
    .set({
      status: "submitted",
      answers,
      draft: answers,
      submittedAt: input.at,
      documents: sql`${formRequest.documents} || ${JSON.stringify(input.files.map((f) => f.id))}::jsonb`,
      log: sql`${formRequest.log} || ${JSON.stringify([
        {
          at: input.at.toISOString(),
          kind: "emailed",
          documents: input.files.map((f) => f.id),
          messageId: input.messageId,
          proven: input.proven ?? false,
        },
      ])}::jsonb`,
    })
    .where(
      and(
        eq(formRequest.id, chosen.id),
        eq(formRequest.tenantId, input.tenantId),
        eq(formRequest.status, "open"),
      ),
    )
    .returning({
      id: formRequest.id,
      runId: formRequest.runId,
      reachOutId: formRequest.reachOutId,
    });
  return updated
    ? { formRequestId: updated.id, runId: updated.runId, reachOutId: updated.reachOutId }
    : null;
}

// ── Started by a report (the `report` trigger) ─────────────────────────────────────────────────

/** The collect step a report trigger starts, with its workflow and trigger. */
export interface ReportStart {
  workflowSlug: string;
  triggerId: string;
  step: processes.CollectStep;
}

/** The enabled workflow whose report trigger starts the step this tag names; null for none. */
export function reportStartOf(
  bundle: { workflows: readonly { slug: string; enabled: boolean; workflow: unknown }[] },
  tag: string,
): ReportStart | null {
  for (const wf of bundle.workflows) {
    if (!wf.enabled) continue;
    const parsed = steps.Workflow.safeParse(wf.workflow);
    if (!parsed.success) continue;
    const first = parsed.data.steps[0];
    const collect = first ? collectStepOf(first) : null;
    if (!first || !collect || first.id.toLowerCase() !== tag) continue;
    const trigger = parsed.data.triggers.find(
      (t) => t.on.type === "report" && t.on.step === first.id,
    );
    if (trigger) return { workflowSlug: wf.slug, triggerId: trigger.id, step: collect };
  }
  return null;
}

/** The reports a contact owns on the step: named, or bound to the seat that owns them. */
export function ownedItems(
  step: processes.CollectStep,
  contactId: string,
  people: Readonly<Record<string, { contactIds: readonly string[] }>>,
): processes.CollectItem[] {
  return step.items.filter((item) => {
    const role = processes.seatRoleOf(item.owner);
    return role === null
      ? item.owner === contactId
      : (people[role]?.contactIds ?? []).includes(contactId);
  });
}

/** The report the files are for: the first that takes every file's format, else the first. */
export function pickItem(
  items: readonly processes.CollectItem[],
  files: readonly { mimeType: string }[],
): processes.CollectItem | null {
  const takes = items.find((i) =>
    files.every((f) => {
      const format = processes.reportFormatOf(f.mimeType);
      return format !== null && i.formats.includes(format);
    }),
  );
  return takes ?? items[0] ?? null;
}

/** A live run this agent's report trigger started on the step that is still under way. */
export async function listeningRun(
  tx: Tx,
  input: { tenantId: string; agentId: string; stepId: string },
): Promise<string | null> {
  const [row] = await tx
    .select({ id: run.id })
    .from(run)
    .where(
      and(
        eq(run.tenantId, input.tenantId),
        eq(run.agentId, input.agentId),
        inArray(run.status, ["queued", "running", "waiting"]),
        sql`${run.trigger}->>'type' = 'report'`,
        sql`${run.trigger}->>'step' = ${input.stepId}`,
      ),
    )
    .orderBy(desc(run.createdAt))
    .limit(1);
  return row?.id ?? null;
}
