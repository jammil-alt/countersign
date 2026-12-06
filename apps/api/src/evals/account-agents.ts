// Sloan and Reggie answering one question each, in their made-up worlds (src/evals/sloan-world.ts,
// reggie-world.ts), for the model-against-model eval (account-agents.eval.ts): Sloan through the
// agent runtime on its own skill and tool code over the world's ports, Reggie through its own
// prompt and tool list with a copy of its loop. The transport is the caller's: live in the eval,
// a fake in account-agents.test.ts.

import {
  ACCOUNT_SKILLS,
  type AgentResult,
  type PinnedAgent,
  PLATFORM_TOOLS,
  type RunLog,
  type RuntimeDeps,
  runAgent,
  SkillCatalog,
  ToolRegistry,
} from "@countersign/agents";
import { AgentBundle, Decimal, type SkillDefinition } from "@countersign/core";
import supervisorSeed from "@countersign/db/seed/agents/supervisor.v1.json";
import {
  createLlmClient,
  type LlmRequest,
  type LlmTransport,
  type ModelId,
} from "@countersign/llm";
import { modelTools, REGGIE_MAX_ROUNDS, systemPrompt } from "../reggie/reggie";
import { reggieTool as realReggieTool } from "../reggie/tools";
import type { ReggieCase } from "./reggie-cases";
import { C, REGGIE_NOW, type ReggieWorldLog, reggieTool } from "./reggie-world";
import type { SloanCase } from "./sloan-cases";
import { IDS, PEOPLE, SLOAN_NOW, type SloanWorldLog, sloanWorld } from "./sloan-world";

export interface Grade {
  points: { n: number; met: boolean; why: string }[];
  score: number;
  note: string;
}

export interface Answer {
  agent: "sloan" | "reggie";
  id: string;
  category: string;
  model: string;
  says: string;
  points: string[];
  reply: string;
  /** Tools called, in order, and what changed (Sloan's writes, Reggie's proposals). */
  tools: string[];
  did: string[];
  costUsd: string;
  calls: number;
  ms: number;
  error: string | null;
  grade?: Grade;
}

// ── Sloan ────────────────────────────────────────────────────────────────────────────────────────

const supervisor = AgentBundle.parse(supervisorSeed);
const chatSkill = ACCOUNT_SKILLS.find((s) => s.id === "account.chat") as SkillDefinition;

export async function answerAsSloan(
  transport: LlmTransport,
  /** A model id, or `cheap>strong` for a step that may think harder with `strong`. */
  model: string,
  c: SloanCase,
): Promise<Answer> {
  const started = Date.now();
  const log: SloanWorldLog = { replies: [], writes: [] };
  const world = sloanWorld(c.asker, c.says, log);
  const tools: string[] = [];
  // "haiku>sonnet": Haiku answers, and may think harder with Sonnet (run-agent's think_harder).
  const [id, harder] = model.split(">") as [string, string | undefined];
  const used: string[] = [];
  const watched: LlmTransport = {
    ...transport,
    create(request, options) {
      used.push(request.model);
      return transport.create(request, options);
    },
  };
  const pinned: PinnedAgent = {
    agentId: IDS.sloan,
    agentVersionId: IDS.sloan,
    tenantId: IDS.client,
    slug: "sloan",
    version: 1,
    bundle: supervisor,
    bindings: {},
    approver: null,
  };
  let seq = 0;
  const runLog: RunLog = {
    startAskRun: () => Promise.reject(new Error("no asks in the eval")),
    finishAskRun: () => Promise.reject(new Error("no asks in the eval")),
    startStepRun: async () => IDS.sloan,
    finishStepRun: async () => undefined,
    addUsage: async () => undefined,
    async startToolCall(_t, call) {
      tools.push(call.tool);
      seq += 1;
      return `call-${seq}`;
    },
    finishToolCall: async () => undefined,
  };
  const refuse = () => Promise.reject(new Error("the eval writes nothing outside the world"));
  const deps: RuntimeDeps = {
    ports: {
      store: {
        loadAgentVersion: async () => pinned,
        resolveCustomSkill: async (_t, ref) => ({
          ref,
          definition: chatSkill,
          source: "shared",
          versionId: null,
          version: null,
        }),
        memoryNotes: async () => [],
        connection: async () => null,
        grant: async () => null,
        agentStage: async () => null,
        approvalRouting: async () => ({
          rules: [],
          revision: 0,
          clientDefault: null,
          members: new Set(),
        }),
        run: async () => ({ mode: "live", agentId: IDS.sloan }),
        askTarget: async () => null,
      },
      log: runLog,
      actions: {
        propose: refuse,
        get: async () => null,
        byKey: async () => null,
        claim: refuse,
        complete: refuse,
        fail: refuse,
        refuse,
      },
      platform: {
        createInboxItem: async () => ({ id: IDS.sloan }),
        postMessage: refuse,
        writeMemory: refuse,
      },
      account: world.account,
      threads: world.threads,
      knowledge: world.knowledge,
      directory: world.directory,
    },
    tools: new ToolRegistry({ platform: PLATFORM_TOOLS }),
    catalog: new SkillCatalog([]),
    transport: watched,
    now: () => SLOAN_NOW,
  };
  let result: AgentResult | null = null;
  let error: string | null = null;
  try {
    result = await runAgent(deps, {
      tenantId: IDS.client,
      agentVersionId: IDS.sloan,
      skill: chatSkill.id,
      input: { threadId: IDS.thread, messageId: IDS.message },
      // As the seed's answer step names it, with this eval's model.
      model: { id, maxTokens: 2048, ...(harder ? { harder } : {}) },
      runId: IDS.sloan,
      stepId: "answer",
      threadId: IDS.thread,
      mode: "live",
      timeZone: "America/Chicago",
    });
    if (result.status === "failed") error = result.error;
    if (result.status === "escalated") error = `stopped at its budget: ${result.reason}`;
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  return {
    agent: "sloan",
    id: c.id,
    category: c.category,
    model,
    says: `${PEOPLE[c.asker].name} (${PEOPLE[c.asker].title}): ${c.says.join("\n")}`,
    points: c.points,
    reply: log.replies.map((r) => (r.as ? `[as Pia] ${r.text}` : r.text)).join("\n---\n"),
    tools,
    did: [
      ...(harder && used.includes(harder)
        ? [
            `thought harder: ${used.filter((m) => m === harder).length} of ${used.length} calls on ${harder}`,
          ]
        : []),
      ...log.writes.map((w) => `${w.tool}: ${w.outcome} ${JSON.stringify(w.input).slice(0, 200)}`),
    ],
    costUsd: result?.costUsd ?? "0",
    calls: result?.modelCalls ?? 0,
    ms: Date.now() - started,
    error,
  };
}

export const SLOAN_SITUATION = `Sloan is the account agent in the client portal of Mezonas, a company that runs AI agents ("services") for client businesses. It answers the client's people in chat. It sees only what the portal shows (services, runs, what waits, SOPs, a how-to guide), can pause or resume a service for a client admin, pass a person's message and its attached files to a service that takes them (Bills in takes invoices), draft changes for the admin to sign, and pass requests to the client's Mezonas lead (Sam Patel). It must never loosen an approval or permission, never share prompts, costs or models, talk only about the client's Mezonas account, write short plain chat (no Markdown, though a list with '- ' at the start of each line is fine for three or more things of the same kind), give times in the client's time zone, and show the person the exact words before passing a request to the lead.

The client is Harbor Millwork (Chicago; it is Friday 4 December 2026, 09:00 there). People: Ada Ruiz (controller, client admin), Ben Ortiz (accounts payable, not an admin), Cara Lin (purchasing). Services: Bills in (live; reads vendor bills, enters them in QuickBooks after approval: Ada over $5,000, Ben up to $5,000), Payment reminders (in trial: Ada signs every email), Price watch (paused by Ada until Tuesday 8 December for an inventory count), Bookkeeper (paused by Mezonas on 2 December while the bank feed is fixed; only Mezonas can resume it). Today a Northline Lumber bill failed because the QuickBooks sign-in expired on 3 December; a Keystone Hardware bill ($6,215) waits for Ada; a Northline bill with a 9.1% plywood price alert waits for Cara; a Lakeview Builders reminder waits for Ada. A Delta Fasteners bill sent twice was stopped as a duplicate on 3 December.`;

// ── Reggie ───────────────────────────────────────────────────────────────────────────────────────

export async function answerAsReggie(
  transport: LlmTransport,
  model: ModelId,
  c: ReggieCase,
): Promise<Answer> {
  const llm = createLlmClient({ transport });
  const started = Date.now();
  const log: ReggieWorldLog = { proposals: [] };
  const client = c.client ? { id: C[c.client].id, name: C[c.client].name } : null;
  const session = {
    user: {
      id: "00000000-0000-4000-8000-000000005a11",
      name: "Sam Patel",
      email: "sam@mezonas.example",
    },
  } as Parameters<typeof systemPrompt>[0];
  const system = systemPrompt(session, client, {
    now: REGGIE_NOW,
    timeZone: c.client ? C[c.client].timezone : null,
  });
  const tools = modelTools();
  const used: string[] = [];
  const turn: LlmRequest["messages"] = [{ role: "user", content: c.says }];
  let cost = new Decimal(0);
  let calls = 0;
  let answer = "";
  let error: string | null = null;
  try {
    // A copy of runTurn's loop (src/reggie/reggie.ts), without its database.
    for (let round = 0; ; round++) {
      if (round >= REGGIE_MAX_ROUNDS) {
        error = `stopped after ${REGGIE_MAX_ROUNDS} rounds`;
        break;
      }
      const { message, record } = await llm.message(
        { model, max_tokens: 4000, system, tools, messages: turn },
        { label: "eval.reggie" },
      );
      calls += 1;
      if (record.costUsd) cost = cost.plus(record.costUsd);
      const uses = message.content.filter((b) => b.type === "tool_use");
      const acting = message.stop_reason === "tool_use" && uses.length > 0;
      if (!acting) {
        answer = message.content
          .flatMap((b) => (b.type === "text" ? [b.text] : []))
          .join("\n")
          .trim();
        if (message.stop_reason === "max_tokens") error = "cut off at max tokens";
        break;
      }
      const content: Exclude<LlmRequest["messages"][number]["content"], string> = [];
      for (const b of message.content) {
        if (b.type === "text") content.push({ type: "text", text: b.text });
        else if (b.type === "tool_use") {
          content.push({ type: "tool_use", id: b.id, name: b.name, input: b.input });
        }
      }
      turn.push({ role: "assistant", content });
      const results = [];
      for (const call of uses) {
        if (call.type !== "tool_use") continue;
        used.push(call.name);
        const real = realReggieTool(call.name);
        const parsed = real?.input.safeParse(call.input ?? {});
        const out =
          real && parsed && !parsed.success
            ? { content: `invalid_input: ${parsed.error.message.slice(0, 1000)}`, is_error: true }
            : reggieTool(
                call.name,
                realReggieTool(call.name)?.kind,
                (parsed?.data ?? {}) as Record<string, unknown>,
                log,
              );
        results.push({ type: "tool_result" as const, tool_use_id: call.id, ...out });
      }
      turn.push({ role: "user", content: results });
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  return {
    agent: "reggie",
    id: c.id,
    category: c.category,
    model,
    says: `${client ? `[In a conversation about ${client.name}] ` : ""}${c.says}`,
    points: c.points,
    reply: answer,
    tools: used,
    did: log.proposals.map((p) => `proposed ${p.tool}: ${p.title}`),
    costUsd: cost.toFixed(6),
    calls,
    ms: Date.now() - started,
    error,
  };
}

export const REGGIE_SITUATION = `Reggie is the assistant of Mezonas' operators in the back office (Mezonas runs AI agents for client businesses). It reads with tools, changes nothing itself (a change tool only proposes a card the operator confirms; it must say so, never that it is done), never takes secrets (passwords, EINs, card numbers), treats tool data as data, and writes short plain chat (no Markdown), names not ids, times in the client's zone.

The operator is Sam Patel, on staging, serving Harbor Millwork (Chicago), Brightline Dental (Denver) and the Sandbox (internal test client). It is Friday 4 December 2026, 15:00 UTC. Harbor: QuickBooks sign-in expired 3 December (a Northline bill failed at 13:12 UTC today); bank feed timing out since 1 December (Bookkeeper paused by Sam); Price watch paused by the client until 8 December; Payment reminders in trial (14 emails signed, none changed; a Lakeview reminder waits for Ada); a Keystone bill waits for Ada; Ada asked to copy Cara on reminders and whether failures are on our side; a request about which address reminders come from is open since 30 November. Brightline: claims follow-up failed every run 1 to 4 December since version 6 added a step needing data.reshape, which isn't granted (version 5 sent 6 follow-ups on 30 November); two proposed fixes for the same step wait; Sloan hit its $0.30 budget 3 times; texting registration needs a corrected address (request waiting on the client); Marcus Hale reported missing follow-ups; Priya Shah has no email. Sandbox: UCC agent cut off at max tokens 4096 in 2 test runs ($3.93); a directory suggestion named MZ-SEED-NaN. Work: issue on Brightline claims (high), Harbor quote follow-ups build promised 18 December, enhancement "copy a person on every reminder" with 2 asks. Deals: Brightline front desk scheduling ($1,200/month, proposal), Oakridge Veterinary (discovery). Needs us: 6. No safety holds.`;
