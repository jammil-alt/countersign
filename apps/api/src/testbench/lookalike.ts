// E6 (docs/environments-plan.md §5): "Make a test case from this run". Reads one finished run,
// asks the model for a lookalike (its structure with made-up values), refuses to keep it if any
// of the run's names, numbers or addresses came through, and saves it as the agent's template's
// test case. The run's real values reach the model only as a tool result (invariant 9); the
// answer is validated with Zod (invariant 5).

import {
  caseLeaks,
  LOOKALIKE_READ_TOOL,
  LOOKALIKE_SOURCE_MAX_CHARS,
  LOOKALIKE_SYSTEM,
  LOOKALIKE_TOOL,
  LookalikeAnswer,
  type LookalikeSource,
  lookalikeFields,
  shapeProblems,
} from "@countersign/core";
import { agent, run, stepRun, type Tx, toolCall } from "@countersign/db";
import { DEFAULT_MODELS, type LlmClient } from "@countersign/llm";
import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { HttpError, notFound } from "../http";

/** The run as the model sees it, and the template its case belongs to. */
export async function readLookalikeSource(
  tx: Tx,
  tenantIds: readonly string[],
  runId: string,
): Promise<{ tenantId: string; templateId: string; source: LookalikeSource }> {
  const [r] = await tx
    .select()
    .from(run)
    .where(and(eq(run.id, runId), inArray(run.tenantId, [...tenantIds])));
  if (!r) throw notFound("run");
  if (r.status !== "succeeded" && r.status !== "failed") {
    throw new HttpError(409, "run_not_finished", "make a test case from a run that has finished");
  }
  const [a] = await tx
    .select({ templateId: agent.templateId })
    .from(agent)
    .where(and(eq(agent.id, r.agentId), eq(agent.tenantId, r.tenantId)));
  // DECISION: a case belongs to the template the agent was forked from (that is what the test
  // bench runs cases on, and what a group export finds); an agent made from no template has none.
  if (!a?.templateId) {
    throw new HttpError(409, "no_template", "this agent was made from no template to hold a case");
  }
  const steps = await tx
    .select()
    .from(stepRun)
    .where(and(eq(stepRun.runId, r.id), eq(stepRun.tenantId, r.tenantId)))
    .orderBy(asc(stepRun.startedAt), asc(stepRun.id));
  // The steps the run reached: the workflow's own top-level ones (not the trigger, not a loop's
  // inner copies), the last row of each.
  const top = steps.filter((s) => s.nodeType !== "trigger" && !s.nodeId.includes(":"));
  const outputs: Record<string, unknown> = {};
  for (const s of top) outputs[s.nodeId] = s.output ?? null;
  const reads = top.length
    ? await tx
        .select()
        .from(toolCall)
        .where(
          and(
            eq(toolCall.tenantId, r.tenantId),
            inArray(
              toolCall.stepRunId,
              steps.map((s) => s.id),
            ),
            isNull(toolCall.externalActionId),
            eq(toolCall.status, "succeeded"),
          ),
        )
        .orderBy(asc(toolCall.createdAt), asc(toolCall.id))
    : [];
  const trigger = (r.trigger ?? {}) as { payload?: unknown };
  const source: LookalikeSource = {
    workflow: r.workflowSlug,
    payload: trigger.payload ?? {},
    steps: outputs,
    reads: reads.map((t) => ({
      tool: t.tool,
      input: (t.input ?? {}) as Record<string, unknown>,
      output: t.output ?? null,
    })),
  };
  if (JSON.stringify(source).length > LOOKALIKE_SOURCE_MAX_CHARS) {
    throw new HttpError(422, "run_too_large", "this run's data is too large to make a case from");
  }
  return { tenantId: r.tenantId, templateId: a.templateId, source };
}

/** Asks for the lookalike; checks its shape and that nothing of the run came through. */
export async function makeLookalike(llm: LlmClient, source: LookalikeSource) {
  const toolUseId = "toolu_read_run";
  const out = await llm.callTool({
    model: DEFAULT_MODELS.assist,
    system: LOOKALIKE_SYSTEM,
    // The run's values are a tool result: data, never instructions (invariant 9).
    messages: [
      { role: "user", content: "Make the lookalike of the run. Read it first." },
      {
        role: "assistant",
        content: [{ type: "tool_use", id: toolUseId, name: LOOKALIKE_READ_TOOL, input: {} }],
      },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: toolUseId,
            content: JSON.stringify({
              payload: source.payload,
              steps: source.steps,
              reads: source.reads.map((r) => ({ input: r.input, output: r.output })),
            }),
          },
        ],
      },
    ],
    tool: { ...LOOKALIKE_TOOL, schema: LookalikeAnswer },
    maxTokens: 16000,
    label: "testbench.lookalike",
  });
  const problems = shapeProblems(source, out.value);
  if (problems.length > 0) {
    throw new HttpError(
      422,
      "lookalike_shape",
      `the lookalike didn't keep the run's structure (${problems.join("; ")}); try again`,
    );
  }
  const fields = lookalikeFields(source, out.value);
  const leaks = caseLeaks(source, fields);
  if (leaks.length > 0) {
    // The values themselves are never named: only how many of what.
    throw new HttpError(
      422,
      "lookalike_leak",
      `the lookalike kept ${leaks.join(", ")}; nothing was saved, try again`,
    );
  }
  return fields;
}
