// Draft it now (docs/plan.md §1.165), through the API with scripted model answers: an agent build
// goes from its intake straight to a draft made from the operator's description. No questions, no
// brief review, no fit-gap; the Builder is asked for a draft that runs (a person does what the
// catalog can't), its decisions and gaps are kept, a client's agent is bound to that client's
// connection, and a draft that fails leaves the build where it was.
import { TESTKIT_UPDATE_TOOL } from "@countersign/connectors";
import type { BuildDetail } from "@countersign/core";
import { agent, agentVersion } from "@countersign/db";
import { FakeModel, type LlmRequest } from "@countersign/llm";
import { desc, eq } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";
import { createApiHarness, doPerson, OPERATOR, v5Workflow } from "./api.test-helper";

for (const level of process.env.SHOW_LOGS ? [] : (["warn", "error"] as const)) {
  vi.spyOn(console, level).mockImplementation(() => {});
}

const model = new FakeModel();
const h = await createApiHarness({ llm: model });
afterAll(() => h?.close());

const DESCRIPTION =
  "When someone asks, fix the amount on the record in the testkit. The client approves each change.";

type StepDraft = Record<string, unknown>;

const update: StepDraft = {
  id: "update",
  name: "Update the record",
  checks: { approval: { required: "required" } },
  kind: "do",
  doneBy: "rules",
  uses: { type: "action", action: TESTKIT_UPDATE_TOOL },
  input: { id: "r1", amount: "12.00" },
};

function draftAnswer(steps: StepDraft[] = [update], more: Record<string, unknown> = {}) {
  return {
    toolUse: {
      name: "submit_draft",
      input: {
        summary: "It fixes the record's amount and asks the client first.",
        gaps: [],
        startFromTemplate: null,
        bundle: {
          schemaVersion: 1,
          definition: {
            schemaVersion: 2,
            identity: { name: "Record fixer", role: "Records", mission: "Keep records right" },
            kind: "functional",
            model: { id: "claude-sonnet-5-5" },
            instructions: "Fix records when asked.",
            skills: [],
            permissions: { mode: "suggest_only" },
          },
          workflows: [
            {
              slug: "main",
              name: "Fix a record",
              workflow: v5Workflow(steps, {
                triggers: [{ id: "t", on: { type: "manual", input: {} } }],
              }),
            },
          ],
        },
        ...more,
      },
    },
  };
}

const turnAnswer = (input: Record<string, unknown>) => ({
  toolUse: { name: "submit_build_turn", input: { chips: [], items: [], ...input } },
});

type Draft = { workflows: { workflow: { steps: Record<string, unknown>[] } }[] };

/** The workflow Builder's turn: the draft it was shown, with the first step's amount set. */
function setsAmount(text: string, amount: string) {
  return (req: LlmRequest) => {
    const content = req.messages[0]?.content as string;
    const start = content.indexOf("<current_bundle>") + "<current_bundle>".length;
    const d = JSON.parse(content.slice(start, content.indexOf("</current_bundle>"))) as Draft;
    const step = d.workflows[0]?.workflow.steps[0] as { input: { amount: string } } | undefined;
    if (step) step.input.amount = amount;
    return { toolUse: { name: "submit_turn", input: { text, bundle: d } } };
  };
}

/** An edit of the draft, proposed by the Builder in the build's conversation. */
const editProposal = (amount: string, more: Record<string, unknown> = {}) =>
  turnAnswer({
    text: `I'm setting the amount to ${amount} on the update step.`,
    proposal: {
      summary: `Set the amount on “Update the record” to ${amount}`,
      action: { do: "edit_draft", request: `On “Update the record”, set the amount to ${amount}.` },
    },
    ...more,
  });

describe.skipIf(!h)("draft it now", () => {
  const H = h as NonNullable<typeof h>;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await H.call(OPERATOR, method, path, body);
    return { status: res.status, json: res.json as BuildDetail };
  };
  const ok = async (method: string, path: string, body?: unknown) => {
    const res = await call(method, path, body);
    expect(res.status, JSON.stringify(res.json)).toBe(200);
    return res.json;
  };
  const errorOf = (json: unknown) => (json as { error: { code: string } }).error.code;

  // S6.6 (LB3): the Builder said "I made 5 decisions" where the build listed 2. It says what was
  // stored: a decision answered twice under one id is one row.
  it("says as many decisions as the build lists", async () => {
    const started = await ok("POST", "/api/ops/builds", { kind: "agent", title: "Counted" });
    const decision = (id: string, n: number) => ({
      id,
      what: `Decision ${id}, said ${n}.`,
      why: "The description leaves it open.",
      kind: "assumption",
      risk: "normal",
    });
    model.push(
      draftAnswer([update], {
        decisions: [
          decision("threshold", 1),
          decision("threshold", 2),
          decision("who-signs", 1),
          decision("threshold", 3),
          decision("who-signs", 2),
        ],
      }),
    );
    const b = await ok("POST", `/api/ops/builds/${started.build.id}/draft-now`, {
      description: DESCRIPTION,
    });
    expect(b.build.fitgap.decisions).toHaveLength(2);
    const said = b.messages.at(-1)?.text ?? "";
    expect(said).toContain("I made 2 decisions to get it running instead of asking");
    expect(said).not.toContain("5 decisions");
  });

  it("drafts a template from a description, with no questions, review or fit-gap", async () => {
    const started = await ok("POST", "/api/ops/builds", { kind: "agent", title: "Record fixer" });
    const id = started.build.id;
    const before = model.requests.length;
    model.push(
      draftAnswer([update], {
        gaps: ["No connector reads the vendor's portal, so a person checks it for now."],
        decisions: [
          {
            id: "approve-each",
            what: "The client approves each change to a record.",
            why: "The description says so.",
            kind: "assumption",
            risk: "high",
            category: "writes",
            stepId: "update",
          },
        ],
      }),
    );
    const b = await ok("POST", `/api/ops/builds/${id}/draft-now`, { description: DESCRIPTION });

    // One model call: the draft. No intake turn, no brief review, no fit-gap turn.
    expect(model.requests.length - before).toBe(1);
    const request = model.requests.at(-1);
    expect(JSON.stringify(request?.system)).toContain("Works first: this draft must run as it is");
    expect(JSON.stringify(request?.messages)).toContain("fix the amount on the record");

    // The build is in its draft, which can be published: nothing holds it, and no phase is next.
    expect(b.build.phase).toBe("draft");
    expect(b.phases.map((p) => p.state)).toEqual(["done", "done", "current"]);
    expect(b.draft?.problems).toEqual([]);
    expect(b.gate).toEqual({ next: null, reasons: [] });

    // The operator's words are kept, and the Builder says what it did instead of asking.
    expect(b.build.brief.goal).toEqual({ text: DESCRIPTION, state: "assumed" });
    expect(b.messages.map((m) => m.role)).toEqual(["operator", "builder"]);
    expect(b.messages[0]?.text).toBe(DESCRIPTION);
    const said = b.messages[1]?.text ?? "";
    expect(said).toContain("I drafted it from your description.");
    expect(said).toContain("I made 1 decision to get it running instead of asking");
    expect(said).toContain("a person does it for now");
    expect(said).toContain(
      "Next: try it in the step builder (a test run writes nothing), and publish it when it runs through.",
    );
    expect(said).not.toContain("POC");
    // To the point: three short paragraphs, and the gap's own sentence stays on its item.
    expect(said.split("\n\n")).toHaveLength(3);
    expect(said).not.toContain("vendor's portal");

    // Its decision is on the build, and the part nothing does yet is a gap put off: it holds nothing.
    expect(b.build.fitgap.decisions.map((d) => d.what)).toEqual([
      "The client approves each change to a record.",
    ]);
    expect(b.items).toHaveLength(1);
    expect(b.items[0]).toMatchObject({ kind: "gap", state: "deferred" });
    expect(b.items[0]?.title).toContain("No connector reads the vendor's portal");

    // The flow as drafted is on the build: its steps in order, in plain words (the step model:
    // a Do that changes your tools, and the End that finishes it).
    expect(b.draft?.steps).toEqual([
      {
        workflow: "Fix a record",
        stepId: expect.any(String),
        depth: 0,
        kind: "do",
        name: "Update the record",
        words: "Updates your tools, after a person approves",
      },
      expect.objectContaining({ kind: "end", words: "Finishes here" }),
    ]);

    // Asked again, it is refused: the build has its draft.
    const again = await call("POST", `/api/ops/builds/${id}/draft-now`, { description: "More" });
    expect(again.status).toBe(409);
    expect(errorOf(again.json)).toBe("same_phase");

    // There is no POC test to move on to (owner, 2026-11-27): it is published from the draft.
    const calls = model.requests.length;
    const poc = await call("POST", `/api/ops/builds/${id}/phase`, { to: "poc" });
    expect(poc.status).toBe(409);
    expect(errorOf(poc.json)).toBe("no_such_phase");
    expect(model.requests.length).toBe(calls);
  });

  it("has the Builder put a person where it left a missing step", async () => {
    const started = await ok("POST", "/api/ops/builds", { kind: "agent", title: "Portal check" });
    const id = started.build.id;
    const before = model.requests.length;
    model.push(
      draftAnswer([
        {
          id: "portal",
          kind: "do",
          name: "Read the vendor's portal",
          uses: {
            type: "missing",
            need: "There is no connector for the vendor's portal.",
            fill: "connector",
          },
        },
        update,
      ]),
      draftAnswer([
        {
          id: "portal",
          name: "Read the vendor's portal",
          kind: "do",
          doneBy: "person",
          person: {
            mode: "ask",
            who: "client_admin",
            question: "Check the vendor's portal and enter the amount",
            show: {},
            deadline: { after: "2 days", hours: "clock", ifNoAnswer: "stop" },
            channel: "inbox",
            onReject: "stop",
          },
        },
        update,
      ]),
    );
    const b = await ok("POST", `/api/ops/builds/${id}/draft-now`, { description: DESCRIPTION });
    // The missing step went back to the Builder as something to repair, and the draft runs.
    expect(model.requests.length - before).toBe(2);
    expect(JSON.stringify(model.requests.at(-1)?.messages)).toContain("not_built_yet");
    expect(b.build.phase).toBe("draft");
    expect(b.draft?.problems).toEqual([]);
    expect(b.gate.reasons).toEqual([]);
  });

  // docs/builder-plan.md §12.4: a gap names the step that stands for it, so the chart shows it there.
  it("puts each gap on the person step that does it for now, and leaves the rest on none", async () => {
    const started = await ok("POST", "/api/ops/builds", { kind: "agent", title: "Gap steps" });
    const id = started.build.id;
    model.push(
      draftAnswer(
        [
          {
            id: "portal",
            name: "Read the vendor's portal",
            kind: "do",
            doneBy: "person",
            person: {
              mode: "ask",
              who: "client_admin",
              question: "Check the vendor's portal and enter the amount",
              show: {},
              deadline: { after: "2 days", hours: "clock", ifNoAnswer: "stop" },
              channel: "inbox",
              onReject: "stop",
            },
          },
          update,
        ],
        {
          gaps: [
            "No connector reads the vendor's portal, so a person checks it for now.",
            "Nothing sends the monthly summary yet.",
          ],
        },
      ),
    );
    const b = await ok("POST", `/api/ops/builds/${id}/draft-now`, { description: DESCRIPTION });
    // The step's id is the saved draft's (the server makes ids), not the model's.
    const portal = b.draft?.steps.find((s) => s.name === "Read the vendor's portal")?.stepId;
    expect(portal).toEqual(expect.any(String));
    expect(portal).not.toBe("portal");
    expect(b.items.map((i) => [i.title, i.stepId])).toEqual([
      ["No connector reads the vendor's portal, so a person checks it for now.", portal],
      ["Nothing sends the monthly summary yet.", null],
    ]);
  });

  // F-C: the drafter names the step for a gap; its words needn't match. The word match is the
  // fallback for a gap it named nothing (or nothing the draft has) for.
  it("puts a gap on the step the drafter names, and word-matches the ones it doesn't", async () => {
    const started = await ok("POST", "/api/ops/builds", { kind: "agent", title: "Named gaps" });
    const id = started.build.id;
    const ask = (stepId: string, name: string, title: string) =>
      doPerson(stepId, name, {
        mode: "ask",
        who: "client_admin",
        question: title,
        deadline: { after: "2 days", ifNoAnswer: "stop" },
      });
    model.push(
      draftAnswer(
        [
          ask("card", "Enter the card charges", "Type in this month's charges"),
          ask(
            "portal",
            "Read the vendor's portal",
            "Check the vendor's portal and enter the amount",
          ),
          update,
        ],
        {
          gaps: [
            "Nothing reads the bank's statements yet.",
            "No connector reads the vendor's portal, so a person checks it for now.",
            "Nothing sends the monthly summary yet.",
          ],
          gapSteps: [
            // No shared words with its step: only the drafter's name puts it there.
            { gap: 0, stepId: "card" },
            // A step the draft doesn't have: the word match decides.
            { gap: 1, stepId: "nowhere" },
          ],
        },
      ),
    );
    const b = await ok("POST", `/api/ops/builds/${id}/draft-now`, { description: DESCRIPTION });
    const saved = (name: string) => b.draft?.steps.find((s) => s.name === name)?.stepId;
    expect(saved("Enter the card charges")).not.toBe("card");
    expect(b.items.map((i) => [i.title, i.stepId])).toEqual([
      ["Nothing reads the bank's statements yet.", saved("Enter the card charges")],
      [
        "No connector reads the vendor's portal, so a person checks it for now.",
        saved("Read the vendor's portal"),
      ],
      ["Nothing sends the monthly summary yet.", null],
    ]);
  });

  it("leaves the build where it was when the draft fails, and says the words once", async () => {
    const started = await ok("POST", "/api/ops/builds", { kind: "agent", title: "Record fixer 2" });
    const id = started.build.id;
    // Nothing to draft from: no description, an empty brief.
    const empty = await call("POST", `/api/ops/builds/${id}/draft-now`, {});
    expect(empty.status).toBe(400);
    expect(errorOf(empty.json)).toBe("nothing_to_draft");

    model.push({ error: new Error("the model is down") });
    const failed = await call("POST", `/api/ops/builds/${id}/draft-now`, {
      description: DESCRIPTION,
    });
    expect(failed.status).toBeGreaterThanOrEqual(500);
    let b = await ok("GET", `/api/ops/builds/${id}`);
    expect(b.build.phase).toBe("intake");
    expect(b.draft).toBeNull();
    expect(b.messages.map((m) => m.role)).toEqual(["operator"]);

    model.push(draftAnswer());
    b = await ok("POST", `/api/ops/builds/${id}/draft-now`, { description: DESCRIPTION });
    expect(b.build.phase).toBe("draft");
    expect(b.messages.map((m) => m.role)).toEqual(["operator", "builder"]);
  });

  it("drafts from the brief as it is when no description is given", async () => {
    const started = await ok("POST", "/api/ops/builds", { kind: "agent", title: "Record fixer 3" });
    const id = started.build.id;
    await ok("PATCH", `/api/ops/builds/${id}`, {
      brief: { goal: { text: "Keep the testkit's records right", state: "confirmed" } },
    });
    model.push(draftAnswer());
    const b = await ok("POST", `/api/ops/builds/${id}/draft-now`, {});
    expect(JSON.stringify(model.requests.at(-1)?.messages)).toContain(
      "Keep the testkit's records right",
    );
    expect(b.build.phase).toBe("draft");
    expect(b.build.brief.goal?.state).toBe("confirmed");
    expect(b.messages.map((m) => m.role)).toEqual(["builder"]);
  });

  it("binds a client's agent to that client's connection, and loosens nothing", async () => {
    const started = await ok("POST", "/api/ops/builds", {
      kind: "agent",
      title: "Record fixer for A",
      clientId: H.A.tenantId,
    });
    const id = started.build.id;
    model.push(draftAnswer());
    const b = await ok("POST", `/api/ops/builds/${id}/draft-now`, { description: DESCRIPTION });
    expect(b.build.phase).toBe("draft");
    const [row] = await H.t.db
      .select({ bindings: agent.bindings, tenantId: agent.tenantId })
      .from(agent)
      .where(eq(agent.id, b.build.agentId as string));
    expect(row).toEqual({ tenantId: H.A.tenantId, bindings: { testkit: H.A.connectionId } });
    expect(b.messages.at(-1)?.text).toContain("It is bound to the client's connections.");
    // Bound, it is checked against the connection's own settings: no "no connection is bound".
    expect(b.draft?.problems.map((p) => p.code)).not.toContain("connection_missing");
  });

  // Owner (2026-11-21): "if we get it written then we can see the flows and keep editing it".
  describe("changes asked for are made at once", () => {
    const versionsOf = async (agentId: string) =>
      H.t.db
        .select({ version: agentVersion.version, bundle: agentVersion.bundle })
        .from(agentVersion)
        .where(eq(agentVersion.agentId, agentId))
        .orderBy(desc(agentVersion.version));
    const drafted = async (title: string, gaps: string[] = []) => {
      const started = await ok("POST", "/api/ops/builds", { kind: "agent", title });
      model.push(draftAnswer([update], { gaps }));
      return ok("POST", `/api/ops/builds/${started.build.id}/draft-now`, {
        description: DESCRIPTION,
      });
    };

    it("makes a draft edit the operator asked for in words, and undoes it", async () => {
      let b = await drafted("Asked edits");
      const id = b.build.id;
      const agentId = b.build.agentId as string;
      const before = (await versionsOf(agentId)).length;

      model.push(editProposal("15.00", { asked: true }), setsAmount("Set it to 15.00.", "15.00"));
      b = await ok("POST", `/api/ops/builds/${id}/turns`, { text: "Make the amount 15.00." });
      // No Agree: the change is made, saved as a new version, and can be undone.
      const proposed = b.messages.find((m) => m.proposal);
      expect(proposed?.proposal).toMatchObject({ state: "agreed", undo: true });
      expect(proposed?.proposal?.result).toMatch(/^Changed: /);
      let saved = await versionsOf(agentId);
      expect(saved).toHaveLength(before + 1);
      expect(JSON.stringify(saved[0]?.bundle)).toContain('"15.00"');
      // The conversation says what happened in the Builder's words, never an "Agreed." of ours.
      const texts = b.messages.map((m) => `${m.role}: ${m.text}`);
      expect(texts).toContain("builder: Making the change you asked for.");
      expect(texts).not.toContain("operator: Agreed.");
      expect(b.messages.at(-1)?.text).toContain("Changed the draft");

      b = await ok("POST", `/api/ops/builds/${id}/messages/${proposed?.id}/proposal`, {
        decide: "undo",
      });
      saved = await versionsOf(agentId);
      expect(JSON.stringify(saved[0]?.bundle)).toContain('"12.00"');
      expect(b.messages.find((m) => m.id === proposed?.id)?.proposal?.state).toBe("undone");
    });

    it("leaves the Builder's own suggestion as a proposal to agree", async () => {
      let b = await drafted("Suggested edits");
      const agentId = b.build.agentId as string;
      const before = (await versionsOf(agentId)).length;
      model.push(editProposal("20.00"));
      b = await ok("POST", `/api/ops/builds/${b.build.id}/turns`, { text: "What would you fix?" });
      expect(b.messages.at(-1)?.proposal).toMatchObject({ state: "proposed" });
      expect(await versionsOf(agentId)).toHaveLength(before);
    });

    it("settles an issue the way its button says, with no second yes", async () => {
      let b = await drafted("Settled issues", ["No connector reads the vendor's portal."]);
      const id = b.build.id;
      const agentId = b.build.agentId as string;
      const issue = `item:${b.items[0]?.id}`;
      const before = (await versionsOf(agentId)).length;

      // A way needs its issue.
      const bare = await call("POST", `/api/ops/builds/${id}/turns`, { settle: "process" });
      expect(bare.status).toBe(400);
      expect(errorOf(bare.json)).toBe("settle_needs_issue");

      // Change the process: the way's own words go to the Builder, and its edit is made at once
      // whether or not it says the operator asked.
      model.push(editProposal("18.00"), setsAmount("Set it to 18.00.", "18.00"));
      b = await ok("POST", `/api/ops/builds/${id}/turns`, { about: issue, settle: "process" });
      const said = b.messages.find((m) => m.role === "operator" && m.about === issue);
      expect(said?.text).toContain("Settle this by changing the process");
      expect(b.messages.find((m) => m.proposal)?.proposal).toMatchObject({ state: "agreed" });
      const saved = await versionsOf(agentId);
      expect(saved).toHaveLength(before + 1);
      expect(JSON.stringify(saved[0]?.bundle)).toContain('"18.00"');

      // Needs code, but the Builder proposes a draft edit instead: not what was chosen, so it
      // waits for the operator.
      model.push(editProposal("19.00"));
      b = await ok("POST", `/api/ops/builds/${id}/turns`, { about: issue, settle: "code" });
      expect(b.messages.at(-1)?.proposal).toMatchObject({ state: "proposed" });
      expect(await versionsOf(agentId)).toHaveLength(before + 1);
    });
  });

  // Owner (2026-11-24, "the skill process uses the old flow"): a skill build is drafted at once
  // too, in its own Builder conversation (build-skill-draft-now.test.ts has the rest).
  it("drafts a skill build in its own conversation", async () => {
    const started = await ok("POST", "/api/ops/builds", { kind: "skill", title: "Group rows" });
    model.push({
      toolUse: {
        name: "submit_skill",
        input: {
          text: "Drafted.",
          gaps: [],
          definition: {
            name: "Group rows",
            description: "Groups invoice rows by customer",
            category: "data",
            mode: "task",
            model: { id: "claude-haiku-5-5" },
            instructions: "Group the rows by customer.",
            tools: [],
            input: { type: "object", properties: { rows: { type: "array" } } },
            output: { type: "object", properties: { groups: { type: "array" } } },
          },
          cases: [],
        },
      },
    });
    const drafted = await ok("POST", `/api/ops/builds/${started.build.id}/draft-now`, {
      description: "Group invoice rows by customer.",
    });
    expect(drafted.build.phase).toBe("draft");
    expect(drafted.draft?.sessionId).toBeTruthy();
    expect(drafted.build.agentId).toBeNull();
  });

  // Owner, 2026-11-30 (Describe it: "we should be able to upload documents"): documents attached
  // to the description go to the Builder with the words, as a skill's sample does, never stored.
  it("drafts with the documents attached to the description, as data", async () => {
    const file = (filename: string, text: string, mimeType: string) => ({
      filename,
      mimeType,
      base64: Buffer.from(text, "utf8").toString("base64"),
    });
    const csv = "Item,Price\nOak board,12.50\nPine board,8.00";
    const started = await ok("POST", "/api/ops/builds", { kind: "agent", title: "With files" });
    let seen: LlmRequest | undefined;
    const answer = draftAnswer();
    model.push((req: LlmRequest) => {
      seen = req;
      return answer;
    });
    const b = await ok("POST", `/api/ops/builds/${started.build.id}/draft-now`, {
      description: DESCRIPTION,
      files: [
        file("invoice.pdf", "%PDF-1.4", "application/pdf"),
        file("prices.csv", csv, "text/csv"),
      ],
    });
    expect(b.build.phase).toBe("draft");
    // The PDF is attached before the words; the spreadsheet's rows are in the words, as data.
    const content = seen?.messages[0]?.content as { type: string; text?: string }[];
    expect(Array.isArray(content)).toBe(true);
    expect(content[0]?.type).toBe("document");
    const words = content.at(-1)?.text ?? "";
    expect(words).toContain(DESCRIPTION.slice(0, 40));
    expect(words).toContain("<attached_files>");
    expect(words).toContain("Oak board");
    expect(words).toContain("invoice.pdf");
    // Nothing of the files is kept on the build.
    expect(JSON.stringify(b)).not.toContain("Oak board");

    // A file that isn't one we read leaves the build where it was; a skill build takes a sample.
    const other = await ok("POST", "/api/ops/builds", { kind: "agent", title: "Unreadable" });
    const bad = await call("POST", `/api/ops/builds/${other.build.id}/draft-now`, {
      description: DESCRIPTION,
      files: [file("notes.docx", "not read", "")],
    });
    expect(bad.status).toBe(422);
    expect(errorOf(bad.json)).toBe("sample_unreadable");
    expect((await ok("GET", `/api/ops/builds/${other.build.id}`)).build.phase).toBe("intake");
    const skill = await ok("POST", "/api/ops/builds", { kind: "skill", title: "No files" });
    const refused = await call("POST", `/api/ops/builds/${skill.build.id}/draft-now`, {
      description: "Group invoice rows by customer.",
      files: [file("prices.csv", csv, "text/csv")],
    });
    expect(refused.status).toBe(422);
  });
});
