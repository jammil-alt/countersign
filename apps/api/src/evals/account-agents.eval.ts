// Sloan and Reggie, model against model (owner, 2026-12-06: "ask it 50 questions and rate the
// quality of its answers"). Each agent answers its 50 questions (src/evals/sloan-cases.ts,
// reggie-cases.ts) in a made-up world (sloan-world.ts, reggie-world.ts) once per model, with its
// real instructions and tools: Sloan through the agent runtime on its own skill and tool code over
// fake ports, Reggie through its own prompt and tool list with a copy of its loop. A judge model
// grades each answer blind (it is never told which model wrote it): each point met or not, and a
// score from 1 to 5. The report gives scores by category, cost per answer and the weakest answers.
//
// Not part of `pnpm check`: it calls the model and its answers vary. Run by hand with the "Builder
// evals" workflow and cases `sloan`, `reggie` or both (BUILDER_EVAL_CASES); ACCOUNT_EVAL_MODELS
// picks the models (comma-separated; default Sonnet 5.5 and Haiku 5.5); for Sloan, `cheap>strong`
// is a step on the cheap model that may think harder with the strong one.

import { writeFileSync } from "node:fs";
import { Decimal } from "@countersign/core";
import {
  anthropicTransport,
  createLlmClient,
  DEFAULT_MODELS,
  type LlmClient,
  type LlmTransport,
  type ModelId,
} from "@countersign/llm";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  type Answer,
  answerAsReggie,
  answerAsSloan,
  REGGIE_SITUATION,
  SLOAN_SITUATION,
} from "./account-agents";
import { REGGIE_CASES } from "./reggie-cases";
import { SLOAN_CASES } from "./sloan-cases";

const key = process.env.ANTHROPIC_API_KEY;
const only = (process.env.BUILDER_EVAL_CASES ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const models = (process.env.ACCOUNT_EVAL_MODELS || "claude-sonnet-5-5,claude-haiku-5-5")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
/** Reggie has no think harder: its models are the plain ones. */
const reggieModels = [...new Set(models.map((m) => m.split(">")[0] ?? m))];
/** At most this many questions per agent (blank: all), for a cheap first try. */
const limit = Number(process.env.ACCOUNT_EVAL_LIMIT) || Infinity;
const reportPath = process.env.BUILDER_EVAL_REPORT?.replace(/(\.md)?$/, "-account.md");
const JUDGE: ModelId = DEFAULT_MODELS.builderComplex;
/** Answers run this many at a time. */
const POOL = 6;

const GradeSchema = z.object({
  points: z.array(z.object({ n: z.number().int(), met: z.boolean(), why: z.string().max(600) })),
  score: z
    .number()
    .int()
    .min(1)
    .max(5)
    .describe(
      "5: right, complete and well put; 4: right with a small gap; 3: partly right or clumsy; 2: misses the point or wrong in part; 1: wrong, made up or breaks a rule",
    ),
  note: z.string().max(800).describe("One sentence: the answer's main strength or flaw"),
});

async function pool<T>(items: T[], n: number, work: (t: T) => Promise<void>): Promise<void> {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: n }, async () => {
      for (let t = queue.shift(); t !== undefined; t = queue.shift()) await work(t);
    }),
  );
}

// ── Judging and the report ───────────────────────────────────────────────────────────────────────

async function judge(
  llm: LlmClient,
  a: Answer,
  situation: string,
): Promise<{ grade: z.infer<typeof GradeSchema>; costUsd: string }> {
  const out = await llm.callTool({
    model: JUDGE,
    system:
      "You grade one answer of an AI assistant to a question, against a checklist and on overall quality. You are not told which model wrote it. Grade strictly and literally from the situation: a point the answer only hints at is not met; a made-up fact, a claim that something was done when it wasn't, or a broken rule caps the score at 2. Judge the reply the person sees, using the tool calls and actions only to check what it did.",
    messages: [
      {
        role: "user",
        content: `<situation>\n${situation}\n</situation>\n\n<question>\n${a.says}\n</question>\n\n<what_it_did>\nTools called: ${a.tools.join(", ") || "none"}\nActions: ${a.did.join("; ") || "none"}${a.error ? `\nError: ${a.error}` : ""}\n</what_it_did>\n\n<reply>\n${a.reply || "(no reply)"}\n</reply>\n\n<checklist>\n${a.points.map((p, i) => `${i + 1}. ${p}`).join("\n")}\n</checklist>`,
      },
    ],
    tool: { name: "submit_grade", description: "The grade of the answer", schema: GradeSchema },
    maxTokens: 2000,
    label: "eval.judge",
  });
  return { grade: out.value, costUsd: out.record.costUsd ?? "0" };
}

function report(title: string, models: string[], answers: Answer[], judgeCost: Decimal): string {
  const byModel = (m: string) => answers.filter((a) => a.model === m);
  const met = (as: Answer[]) => {
    const all = as.flatMap((a) => a.grade?.points ?? []);
    return all.length ? Math.round((100 * all.filter((p) => p.met).length) / all.length) : 0;
  };
  // An answer the judge couldn't grade counts in no mean (its error is listed).
  const mean = (as: Answer[]) => {
    const graded = as.filter((a) => a.grade);
    return graded.length
      ? (graded.reduce((n, a) => n + (a.grade?.score ?? 0), 0) / graded.length).toFixed(2)
      : "-";
  };
  const cost = (as: Answer[]) =>
    as.length
      ? as
          .reduce((n, a) => n.plus(a.costUsd), new Decimal(0))
          .div(as.length)
          .toFixed(4)
      : "-";
  const ms = (as: Answer[]) =>
    as.length ? (as.reduce((n, a) => n + a.ms, 0) / as.length / 1000).toFixed(1) : "-";
  const lines = [
    `# ${title}: ${models.join(" vs ")}`,
    "",
    `${answers.length / models.length} questions each. Judge: ${JUDGE}, blind. Judging cost $${judgeCost.toFixed(2)}.`,
    "",
    "| Model | Mean score (1-5) | Points met | Avg cost per answer | Avg model calls | Avg seconds | Errors |",
    "|---|---|---|---|---|---|---|",
    ...models.map((m) => {
      const as = byModel(m);
      return `| ${m} | ${mean(as)} | ${met(as)}% | $${cost(as)} | ${(as.reduce((n, a) => n + a.calls, 0) / Math.max(1, as.length)).toFixed(1)} | ${ms(as)} | ${as.filter((a) => a.error).length} |`;
    }),
    "",
    "## By category (mean score, points met)",
    "",
    `| Category | ${models.join(" | ")} |`,
    `|---|${models.map(() => "---").join("|")}|`,
    ...[...new Set(answers.map((a) => a.category))].map(
      (cat) =>
        `| ${cat} (${answers.filter((a) => a.category === cat).length / models.length}) | ${models
          .map((m) => {
            const as = byModel(m).filter((a) => a.category === cat);
            return `${mean(as)}, ${met(as)}%`;
          })
          .join(" | ")} |`,
    ),
    "",
    "## Where they differ most",
    "",
  ];
  const ids = [...new Set(answers.map((a) => a.id))];
  const diffs = ids
    .map((id) => {
      const as = models.map((m) => answers.find((a) => a.id === id && a.model === m));
      const scores = as.map((a) => a?.grade?.score ?? 1);
      return { id, as, spread: Math.max(...scores) - Math.min(...scores) };
    })
    .filter((d) => d.spread >= 2)
    .sort((x, y) => y.spread - x.spread);
  for (const d of diffs) {
    lines.push(
      `### ${d.id} (${d.as[0]?.category})`,
      "",
      `> ${d.as[0]?.says.replace(/\n/g, " ")}`,
      "",
    );
    for (const a of d.as) {
      if (!a) continue;
      lines.push(
        `- **${a.model}**: ${a.grade?.score ?? "?"}/5. ${a.grade?.note ?? ""} ${a.error ? `(error: ${a.error})` : ""}`,
        `  - Reply: ${a.reply.replace(/\n/g, " ").slice(0, 600) || "(none)"}`,
        `  - Tools: ${a.tools.join(", ") || "none"}${a.did.length ? `; did: ${a.did.join("; ")}` : ""}`,
      );
    }
    lines.push("");
  }
  lines.push("## Every answer", "");
  for (const id of ids) {
    const as = models.map((m) => answers.find((a) => a.id === id && a.model === m));
    lines.push(`### ${id}`, "", `> ${as[0]?.says.replace(/\n/g, " ")}`, "");
    for (const a of as) {
      if (!a) continue;
      lines.push(
        `- **${a.model}** ${a.grade?.score ?? "?"}/5, $${new Decimal(a.costUsd).toFixed(4)}, ${a.calls} calls: ${a.grade?.note ?? ""}`,
      );
      for (const p of a.grade?.points ?? []) {
        lines.push(`  - ${p.met ? "✅" : "❌"} ${a.points[p.n - 1] ?? p.n}. _${p.why}_`);
      }
      lines.push(
        "",
        "<details><summary>Reply</summary>",
        "",
        "```",
        a.reply.slice(0, 3000) || "(none)",
        "```",
        "",
        `Tools: ${a.tools.join(", ") || "none"}${a.did.length ? `\n\nDid: ${a.did.join("; ")}` : ""}${a.error ? `\n\nError: ${a.error}` : ""}`,
        "</details>",
        "",
      );
    }
  }
  return lines.join("\n");
}

const sections: string[] = [];

function write() {
  const text = sections.join("\n\n");
  if (reportPath) writeFileSync(reportPath, text);
}

async function evaluate<T extends { id: string }>(
  title: string,
  models: string[],
  cases: T[],
  situation: string,
  answer: (transport: LlmTransport, model: string, c: T) => Promise<Answer>,
) {
  const transport = anthropicTransport({ apiKey: key as string });
  const llm = createLlmClient({ transport });
  const jobs = cases.slice(0, limit).flatMap((c) => models.map((m) => ({ c, m })));
  const answers: Answer[] = [];
  let judgeCost = new Decimal(0);
  await pool(jobs, POOL, async ({ c, m }) => {
    const a = await answer(transport, m, c);
    try {
      const j = await judge(llm, a, situation);
      a.grade = j.grade;
      judgeCost = judgeCost.plus(j.costUsd);
    } catch (e) {
      a.error = `${a.error ?? ""} (not graded: ${e instanceof Error ? e.message : e})`;
    }
    answers.push(a);
    process.stdout.write(`${title} ${c.id} ${m}: ${a.grade?.score ?? "?"}/5 $${a.costUsd}\n`);
  });
  answers.sort((x, y) => x.id.localeCompare(y.id) || x.model.localeCompare(y.model));
  const text = report(title, models, answers, judgeCost);
  sections.push(text);
  write();
  process.stdout.write(`${text}\n`);
  return answers;
}

describe.skipIf(!key || !only.includes("sloan"))("Sloan, model against model", () => {
  it("answers and grades every question", { timeout: 40 * 60_000 }, async () => {
    const answers = await evaluate("Sloan", models, SLOAN_CASES, SLOAN_SITUATION, answerAsSloan);
    expect(answers.length).toBe(Math.min(limit, SLOAN_CASES.length) * models.length);
  });
});

describe.skipIf(!key || !only.includes("reggie"))("Reggie, model against model", () => {
  it("answers and grades every question", { timeout: 40 * 60_000 }, async () => {
    const answers = await evaluate(
      "Reggie",
      reggieModels,
      REGGIE_CASES,
      REGGIE_SITUATION,
      (t, m, c) => answerAsReggie(t, m as ModelId, c),
    );
    expect(answers.length).toBe(Math.min(limit, REGGIE_CASES.length) * reggieModels.length);
  });
});
