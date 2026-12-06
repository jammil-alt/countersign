// v0.13 W2-I: run oversight as the back office and the portal see it (ARCHITECTURE §10.11, §5.6;
// docs/plan.md §1.54). The back office's run view and the agent lab show each decision with the
// agent's note, the input change, the model and the cost; the portal's timeline shows only the
// platform's words for each decision, in the client's language (invariant 11).

import {
  CONCLUSION_NODE,
  changedFields,
  fieldLabel,
  findAnyStep,
  type OversightDecisionView,
  oversightLine,
  ownerDid,
  parseSkillRef,
  steps,
  storedDecisionAction,
} from "@countersign/core";
import {
  appUser,
  areaOwner,
  areaOwnerVersion,
  inboxItem,
  OVERSIGHT_CAUSES,
  oversightDecision,
  run,
  stepRun,
  type Tx,
} from "@countersign/db";
import { and, asc, eq, inArray, ne } from "drizzle-orm";
import type { Platform } from "../platform";
import { tenantLocale } from "../routes/language";

type DecisionRow = typeof oversightDecision.$inferSelect;

export function decisionView(row: DecisionRow): OversightDecisionView {
  const proposal = row.proposal as { summary?: unknown; change?: unknown } | null;
  return {
    id: row.id,
    runId: row.runId,
    stepRunId: row.stepRunId,
    nodeId: row.nodeId,
    seq: row.seq,
    // Reviews only: the queries below keep to their causes (v0.17's choices are read apart).
    cause: row.cause as OversightDecisionView["cause"],
    // v0.26: a draft fix to the flow is kept as a `change` with its proposal; read back as one.
    action: storedDecisionAction(row.action, row.proposal) as OversightDecisionView["action"],
    inputBefore: row.inputBefore ?? null,
    inputAfter: row.inputAfter ?? null,
    note: row.note,
    proposal:
      proposal && typeof proposal.summary === "string"
        ? { summary: proposal.summary, change: proposal.change ?? null }
        : null,
    inboxItemId: row.inboxItemId,
    sources: Array.isArray(row.sources) ? row.sources : [],
    model: row.model,
    costUsd: row.costUsd,
    tokensIn: row.tokensIn,
    tokensOut: row.tokensOut,
    agentVersionId: row.agentVersionId,
    createdAt: row.createdAt.toISOString(),
  };
}

/** A run's decisions, oldest first, for the back office's run view. */
export async function runOversight(
  tx: Tx,
  tenantId: string,
  runId: string,
): Promise<OversightDecisionView[]> {
  const rows = await tx
    .select()
    .from(oversightDecision)
    .where(
      and(
        eq(oversightDecision.tenantId, tenantId),
        eq(oversightDecision.runId, runId),
        inArray(oversightDecision.cause, [...OVERSIGHT_CAUSES]),
      ),
    )
    .orderBy(asc(oversightDecision.createdAt), asc(oversightDecision.seq));
  return rows.map(decisionView);
}

/** The step a durable name stands for: its own id, or the last part inside a loop. */
function baseStepId(nodeId: string): string {
  const afterSlash = nodeId.split("/").at(-1) ?? nodeId;
  return afterSlash.split(":").at(-1) ?? afterSlash;
}

/**
 * The portal timeline's oversight lines, by step_run id: one per decision, in the platform's words
 * and the client's language. A corrected input names its field by the step's input schema (`title`,
 * else the field's name in words), never by anything the model wrote; an ask names the person.
 */
export async function timelineOversight(
  tx: Tx,
  tenantId: string,
  runId: string,
  platform: Platform,
  workflow: StepHolder | undefined,
): Promise<Map<string, string[]>> {
  const rows = await tx
    .select({
      stepRunId: oversightDecision.stepRunId,
      nodeId: oversightDecision.nodeId,
      action: oversightDecision.action,
      // v0.26: only to tell a draft fix (kept as a `change`) from a change; never shown.
      proposal: oversightDecision.proposal,
      inputBefore: oversightDecision.inputBefore,
      inputAfter: oversightDecision.inputAfter,
      skillRef: stepRun.skillRef,
      askedId: inboxItem.assigneeUserId,
      askedName: appUser.name,
      askedEmail: appUser.email,
      askedSubject: inboxItem.subjectType,
    })
    .from(oversightDecision)
    .innerJoin(
      stepRun,
      and(
        eq(stepRun.id, oversightDecision.stepRunId),
        eq(stepRun.tenantId, oversightDecision.tenantId),
      ),
    )
    .leftJoin(
      inboxItem,
      and(
        eq(inboxItem.id, oversightDecision.inboxItemId),
        eq(inboxItem.tenantId, oversightDecision.tenantId),
      ),
    )
    .leftJoin(appUser, eq(appUser.id, inboxItem.assigneeUserId))
    .where(
      and(
        eq(oversightDecision.tenantId, tenantId),
        eq(oversightDecision.runId, runId),
        inArray(oversightDecision.cause, [...OVERSIGHT_CAUSES]),
        // Supervisor audit (2026-12-06): the run's conclusion is ours, not a step's line.
        ne(oversightDecision.nodeId, CONCLUSION_NODE),
      ),
    )
    .orderBy(asc(oversightDecision.createdAt), asc(oversightDecision.seq));
  const out = new Map<string, string[]>();
  if (rows.length === 0) return out;
  const locale = await tenantLocale(tx, tenantId);
  // v0.19 (ARCHITECTURE §10.15): the area owner that watched the run, by its name now (a rename
  // shows at once); none for a run from before owners.
  const [owned] = await tx
    .select({ name: areaOwner.name })
    .from(run)
    .innerJoin(
      areaOwnerVersion,
      and(eq(areaOwnerVersion.id, run.ownerVersionId), eq(areaOwnerVersion.tenantId, run.tenantId)),
    )
    .innerJoin(
      areaOwner,
      and(eq(areaOwner.id, areaOwnerVersion.ownerId), eq(areaOwner.tenantId, run.tenantId)),
    )
    .where(and(eq(run.id, runId), eq(run.tenantId, tenantId)));
  for (const r of rows) {
    let field: string | null = null;
    if (r.action === "retry_with") {
      const changed = changedFields(r.inputBefore, r.inputAfter);
      if (changed.length === 1 && changed[0]) {
        field = fieldLabel(inputSchemaOf(r.nodeId, r.skillRef, platform, workflow), changed[0]);
      }
    }
    const askedName =
      r.action === "ask" && r.askedSubject === "oversight_ask" && r.askedId
        ? r.askedName?.trim() || (r.askedEmail?.split("@")[0] ?? null)
        : null;
    const said = oversightLine(locale, {
      action: storedDecisionAction(r.action, r.proposal) as OversightDecisionView["action"],
      field,
      askedName,
    });
    const line = owned?.name ? ownerDid(locale, owned.name, said) : said;
    out.set(r.stepRunId, [...(out.get(r.stepRunId) ?? []), line]);
  }
  return out;
}

/** A workflow, as far as finding a step goes. */
type StepHolder = Parameters<typeof findAnyStep>[0];

/**
 * The step's input schema: its skill's (a built-in), or its action's.
 */
export function inputSchemaOf(
  nodeId: string,
  skillRef: string | null,
  platform: Pick<Platform, "catalog" | "tools">,
  workflow: StepHolder | undefined,
): unknown {
  if (skillRef) return platform.catalog.get(parseSkillRef(skillRef).id)?.input ?? null;
  const step = workflow ? findAnyStep(workflow, baseStepId(nodeId)) : undefined;
  if (step?.kind !== "do" || step.uses?.type !== "action") return null;
  const own = platform.tools.get(step.uses.action);
  if (own) return own.spec.input;
  // A merged action (Email, Accounting) takes its first tool's input.
  const merged = steps.mergedAction(step.uses.action);
  const first = merged ? Object.values(merged.tools)[0] : undefined;
  return (first ? platform.tools.get(first)?.spec.input : undefined) ?? null;
}
