// The charter check (ARCHITECTURE §10.26, v0.26) on a small receipt-coding workflow: read the
// message, for each receipt read it, code it with AI, and either write the purchase (approval
// required, with a second check) or ask the bookkeeper; then an End with the report.

import { describe, expect, it } from "vitest";
import { cloneJson } from "../json";
import { AgentBundle, type AgentBundleInput } from "../schemas/agent";
import {
  CHARTER_PROBLEM_CODES,
  type CharterActionInfo,
  type CharterCheckInput,
  CharterCheckResult,
  charterCheck,
} from "./charter";

// biome-ignore lint/suspicious/noExplicitAny: the tests edit a copy of the bundle as plain JSON.
type Json = Record<string, any>;

const actions = new Map<string, CharterActionInfo>([
  ["gmail.message.get", { kind: "get", verb: "read" }],
  ["qbo.account.list", { kind: "get", verb: "read" }],
  ["qbo.purchase.create", { kind: "change", verb: "create" }],
  ["qbo.vendor.create", { kind: "change", verb: "create" }],
  ["qbo.purchase.delete", { kind: "change", verb: "delete" }],
  ["gdrive.file.get", { kind: "get", verb: "read" }],
]);

const write = {
  id: "s_write",
  kind: "do",
  name: "Write the purchase",
  doneBy: "rules",
  uses: { type: "action", action: "qbo.purchase.create" },
  input: { account: "{{steps.s_code.output.account}}" },
  checks: {
    approval: { required: "required" },
    confer: { with: [{ ai: { focus: "The amount matches the receipt" } }] },
  },
};

const ask = {
  id: "s_ask",
  kind: "do",
  name: "Ask which account",
  doneBy: "person",
  person: {
    mode: "ask",
    who: "seat:bookkeeper",
    question: "Which account is {{item.name}}?",
    deadline: { after: "2 days" },
  },
};

const receipts = {
  schemaVersion: 5,
  triggers: [{ id: "t_run", on: { type: "manual", input: {} } }],
  outputs: [
    {
      id: "o_coded",
      name: "Receipts coded",
      kind: "report",
      report: { to: ["seat:bookkeeper"], message: "We coded {{steps.s_each.output.count}}" },
    },
  ],
  steps: [
    {
      id: "s_read_msg",
      kind: "do",
      name: "Read the message",
      doneBy: "rules",
      uses: { type: "action", action: "gmail.message.get" },
      input: { id: "{{trigger.messageId}}" },
    },
    {
      id: "s_each",
      kind: "for_each",
      name: "Each receipt",
      over: "{{steps.s_read_msg.output.attachments}}",
      steps: [
        {
          id: "s_read_receipt",
          kind: "do",
          name: "Read the receipt",
          doneBy: "ai",
          uses: { type: "skill", skill: "docs.read-document" },
          input: { documentId: "{{item.id}}" },
        },
        {
          id: "s_code",
          kind: "do",
          name: "Code the receipt",
          doneBy: "ai",
          ai: { text: "Pick the expense account from the chart of accounts." },
          output: [{ name: "account", type: "text", required: true }],
        },
        {
          id: "s_fork",
          kind: "fork",
          name: "Sure of the account?",
          paths: [
            {
              id: "p_sure",
              name: "Sure",
              when: {
                match: "all",
                rules: [{ field: "{{steps.s_code.output.sure}}", op: "=", value: true }],
              },
              steps: [write],
            },
          ],
          otherwise: { id: "p_unsure", steps: [ask] },
        },
      ],
    },
    { id: "s_end", kind: "end", name: "Done", outputs: ["o_coded"] },
  ],
};

const definition = {
  schemaVersion: 2,
  identity: { name: "Clerk", role: "codes receipts", mission: "keep the books right" },
  kind: "functional",
  model: { id: "claude-opus-5-5", maxTokens: 1024 },
  instructions: "Code each receipt.",
  skills: [{ skill: "docs.read-document", settings: {} }],
  extraTools: [],
  canCommand: [],
  permissions: { mode: "suggest_only" },
  budgets: { maxSteps: 12, maxCostUsd: "0.50" },
  memory: { enabled: true },
} satisfies AgentBundleInput["definition"];

const other = {
  slug: "monthly",
  name: "Monthly summary",
  workflow: {
    schemaVersion: 5,
    triggers: [{ id: "t_month", on: { type: "manual", input: {} } }],
    outputs: [],
    steps: [{ id: "m_end", kind: "end", name: "Done", nothingToDo: "nothing yet" }],
  },
};

const raw: Json = {
  schemaVersion: 1,
  definition,
  workflows: [{ slug: "receipts", name: "Code receipts", workflow: receipts }, other],
};
const published = AgentBundle.parse(raw);

/** A draft: a copy of the published version, changed by `edit`. */
function draftWith(edit: (b: Json) => void): Json {
  const b = cloneJson(published) as Json;
  edit(b);
  return b;
}

const wf = (b: Json) => b.workflows[0].workflow;
const body = (b: Json) => wf(b).steps[1].steps; // s_each's steps
const fork = (b: Json) => body(b)[2];
const writeStep = (b: Json) => fork(b).paths[0].steps[0];
const askStep = (b: Json) => fork(b).otherwise.steps[0];

function check(draft: unknown, more: Partial<CharterCheckInput> = {}) {
  return charterCheck({
    published,
    draft,
    workflowSlug: "receipts",
    failingStepIds: ["s_code"],
    actions,
    ...more,
  });
}

const codes = (r: ReturnType<typeof charterCheck>) => [...new Set(r.problems.map((p) => p.code))];

const read = (id: string, action = "qbo.account.list") => ({
  id,
  kind: "do",
  name: `Read ${id}`,
  doneBy: "rules",
  uses: { type: "action", action },
});

describe("the charter check", () => {
  it("passes a draft identical to the published version", () => {
    const r = check(cloneJson(published));
    expect(r).toEqual({ ok: true, problems: [] });
    expect(CharterCheckResult.parse(r)).toEqual(r);
  });

  it("passes a read step added on the failing path", () => {
    const r = check(draftWith((b) => body(b).splice(1, 0, read("s_accounts"))));
    expect(r.problems).toEqual([]);
    expect(r.ok).toBe(true);
  });

  it("passes a fix to the failing step itself, and a move within its For each", () => {
    const r = check(
      draftWith((b) => {
        body(b)[1].ai.text = "Pick the expense account; a fuel receipt is Auto expense.";
        const [first, second] = body(b);
        body(b)[0] = second;
        body(b)[1] = first;
      }),
    );
    expect(r.problems).toEqual([]);
  });

  it("refuses a new write no step of the published version uses", () => {
    const r = check(
      draftWith((b) =>
        body(b).splice(2, 0, {
          ...read("s_vendor", "qbo.vendor.create"),
          checks: { approval: { required: "required" } },
        }),
      ),
    );
    expect(codes(r)).toEqual(["write_added"]);
    expect(r.problems[0]?.stepIds).toEqual(["s_vendor"]);
    expect(r.problems[0]?.words).toContain("qbo.vendor.create");
  });

  it("allows a write the published version already makes, approval on", () => {
    const r = check(
      draftWith((b) =>
        body(b).splice(2, 0, {
          ...read("s_write_again", "qbo.purchase.create"),
          checks: { approval: { required: "required" } },
        }),
      ),
    );
    expect(r.ok).toBe(true);
  });

  it("refuses a delete in any form", () => {
    const r = check(
      draftWith((b) =>
        body(b).splice(2, 0, {
          ...read("s_delete", "qbo.purchase.delete"),
          checks: { approval: { required: "required" } },
        }),
      ),
    );
    expect(codes(r)).toEqual(["write_added"]);
    expect(r.problems[0]?.words).toContain("deleting stays off");
  });

  it("counts an action it doesn't know as a write (fails closed)", () => {
    const r = check(
      draftWith((b) => body(b).splice(1, 0, read("s_sync", "qbo.purchase.sync"))),
      { actions: undefined },
    );
    expect(codes(r)).toEqual(["write_added"]);
    // Without the registry, a read is known by its name.
    const ok = check(
      draftWith((b) => body(b).splice(1, 0, read("s_list"))),
      { actions: undefined },
    );
    expect(ok.ok).toBe(true);
  });

  it("refuses an approval turned to not required", () => {
    const r = check(
      draftWith((b) => {
        writeStep(b).checks.approval.required = "not_required";
      }),
      { failingStepIds: ["s_write"] },
    );
    expect(codes(r)).toEqual(["approval_loosened"]);
    expect(r.problems[0]?.stepIds).toEqual(["s_write"]);
  });

  it("refuses a new write step without its approval required", () => {
    const r = check(
      draftWith((b) =>
        body(b).splice(2, 0, {
          ...read("s_write_again", "qbo.purchase.create"),
          checks: { approval: { required: "not_required" } },
        }),
      ),
    );
    expect(codes(r)).toEqual(["approval_loosened"]);
  });

  it("refuses an approval that goes ahead when nobody answers, or that one person signs alone", () => {
    const r = check(
      draftWith((b) => {
        writeStep(b).checks.approval.ifNoAnswer = "proceed";
        writeStep(b).checks.approval.mode = "any";
      }),
      { failingStepIds: ["s_write"] },
    );
    expect(codes(r)).toEqual(["approval_loosened"]);
    expect(r.problems).toHaveLength(2);
  });

  it("refuses a lower review of a step", () => {
    const r = check(
      draftWith((b) => {
        body(b)[1].review = "off";
      }),
    );
    expect(codes(r)).toEqual(["approval_loosened"]);
  });

  it("refuses a change to the agent's mode", () => {
    const r = check(
      draftWith((b) => {
        b.definition.permissions.mode = "act";
      }),
    );
    expect(codes(r)).toEqual(["approval_loosened"]);
  });

  it("refuses a change to a step not on the failing path", () => {
    const r = check(
      draftWith((b) => {
        wf(b).steps[2].name = "All done";
      }),
    );
    expect(codes(r)).toEqual(["outside_failing_path"]);
    expect(r.problems[0]?.stepIds).toEqual(["s_end"]);
  });

  it("refuses a change in the other branch of the failing step's Fork", () => {
    const r = check(
      draftWith((b) => {
        askStep(b).person.question = "Which account, please?";
      }),
      { failingStepIds: ["s_write"] },
    );
    expect(codes(r)).toEqual(["outside_failing_path"]);
    expect(r.problems[0]?.stepIds).toEqual(["s_ask"]);
  });

  it("refuses a step added off the path (after a failing top-level step)", () => {
    const r = check(
      draftWith((b) => wf(b).steps.splice(3, 0, read("s_after"))),
      { failingStepIds: ["s_read_msg"] },
    );
    expect(codes(r)).toEqual(["outside_failing_path"]);
    expect(r.problems[0]?.stepIds).toEqual(["s_after"]);
  });

  it("refuses a failing step the published workflow doesn't have, or none", () => {
    expect(codes(check(cloneJson(published), { failingStepIds: ["s_nope"] }))).toEqual([
      "outside_failing_path",
    ]);
    expect(codes(check(cloneJson(published), { failingStepIds: [] }))).toEqual([
      "outside_failing_path",
    ]);
  });

  it("refuses more than five steps added or changed", () => {
    const r = check(
      draftWith((b) => {
        for (let i = 0; i < 6; i++) body(b).splice(1, 0, read(`s_r${i}`));
      }),
    );
    expect(codes(r)).toEqual(["too_large"]);
    expect(r.problems[0]?.stepIds).toHaveLength(6);
    expect(
      check(
        draftWith((b) => body(b).splice(1, 0, read("s_a"), read("s_b"))),
        {
          maxChanged: 1,
        },
      ).ok,
    ).toBe(false);
  });

  it("passes exactly five", () => {
    const r = check(
      draftWith((b) => {
        for (let i = 0; i < 5; i++) body(b).splice(1, 0, read(`s_r${i}`));
      }),
    );
    expect(r.ok).toBe(true);
  });

  it("refuses changed triggers", () => {
    const r = check(
      draftWith((b) => {
        wf(b).triggers.push({ id: "t_more", on: { type: "manual", input: {} } });
      }),
    );
    expect(codes(r)).toEqual(["triggers_changed"]);
    const reordered = check(
      draftWith((b) => {
        wf(b).triggers.unshift({ id: "t_more", on: { type: "manual", input: {} } });
        wf(b).triggers.pop();
      }),
    );
    expect(codes(reordered)).toEqual(["triggers_changed"]);
  });

  it("refuses outputs removed, changed or added", () => {
    const changed = check(
      draftWith((b) => {
        wf(b).outputs[0].report.message = "Done";
      }),
    );
    expect(codes(changed)).toEqual(["outputs_changed"]);
    const added = check(
      draftWith((b) => {
        wf(b).outputs.push({ id: "o_more", name: "More", kind: "nothing", fields: [] });
      }),
    );
    expect(codes(added)).toEqual(["outputs_changed"]);
  });

  it("refuses an End's output taken away", () => {
    const r = check(
      draftWith((b) => {
        wf(b).steps[2].outputs = [];
      }),
      { failingStepIds: ["s_end"] },
    );
    expect(codes(r)).toEqual(["check_removed"]);
  });

  it("refuses a new connector", () => {
    const r = check(draftWith((b) => body(b).splice(1, 0, read("s_drive", "gdrive.file.get"))));
    expect(codes(r)).toEqual(["connection_added"]);
    expect(r.problems[0]?.words).toContain("gdrive");
  });

  it("refuses a new skill, agent or record type", () => {
    const r = check(
      draftWith((b) => {
        body(b)[0].uses.skill = "docs.classify";
        body(b)[1].agent = "helper";
      }),
    );
    expect(codes(r)).toEqual(["connection_added"]);
    expect(r.problems).toHaveLength(2);
    const grants = check(
      draftWith((b) => {
        b.definition.data = { grants: [{ recordType: "vendor", read: true }], sets: [] };
      }),
    );
    expect(codes(grants)).toEqual(["connection_added"]);
  });

  it("refuses a new recipient: another person, or the same one on another channel", () => {
    const r = check(
      draftWith((b) => {
        askStep(b).person.who = "seat:owner";
      }),
      { failingStepIds: ["s_ask"] },
    );
    expect(codes(r)).toEqual(["recipient_added"]);
    const channel = check(
      draftWith((b) => {
        askStep(b).person.channel = "email";
      }),
      { failingStepIds: ["s_ask"] },
    );
    expect(codes(channel)).toEqual(["recipient_added"]);
    const tell = check(
      draftWith((b) =>
        body(b).splice(2, 0, {
          id: "s_tell",
          kind: "do",
          name: "Tell the vendor",
          doneBy: "rules",
          uses: { type: "tell" },
          tell: { to: ["vendor@example.com"], channel: "email", message: "We got it" },
        }),
      ),
    );
    expect(codes(tell)).toEqual(["recipient_added"]);
  });

  it("refuses a second check or a person step taken away", () => {
    const confer = check(
      draftWith((b) => {
        delete writeStep(b).checks.confer;
      }),
      { failingStepIds: ["s_write"] },
    );
    expect(codes(confer)).toEqual(["check_removed"]);
    const person = check(
      draftWith((b) => {
        fork(b).otherwise.steps = [];
      }),
      { failingStepIds: ["s_ask"] },
    );
    expect(codes(person)).toEqual(["check_removed"]);
    const approval = check(
      draftWith((b) => {
        delete writeStep(b).checks.approval;
      }),
      { failingStepIds: ["s_write"] },
    );
    expect(codes(approval)).toEqual(["check_removed"]);
  });

  it("refuses anything outside the one workflow", () => {
    const r = check(
      draftWith((b) => {
        b.definition.instructions = "Code each receipt, and pay it.";
        b.definition.model.id = "claude-haiku-5";
        b.workflows[1].workflow.steps[0].name = "Finished";
      }),
    );
    expect(codes(r)).toEqual(["other_changed"]);
    expect(r.problems).toHaveLength(3);
  });

  it("can't read a v4 workflow, a missing workflow or a broken bundle, and refuses them", () => {
    const v4 = {
      ...raw,
      workflows: [{ slug: "receipts", name: "Old", workflow: { schemaVersion: 4, steps: [] } }],
    };
    expect(codes(check(v4))).toEqual(["unreadable"]);
    expect(
      codes(
        charterCheck({
          published: v4,
          draft: v4,
          workflowSlug: "receipts",
          failingStepIds: ["s_code"],
        }),
      ),
    ).toEqual(["unreadable"]);
    expect(codes(check(cloneJson(published), { workflowSlug: "nope" }))).toEqual(["unreadable"]);
    expect(codes(check({ hello: "world" }))).toEqual(["unreadable"]);
    expect(codes(check(draftWith((b) => b.workflows.splice(0, 1))))).toEqual(["unreadable"]);
  });

  it("lists its problems in code order, each code a known one", () => {
    const r = check(
      draftWith((b) => {
        b.definition.instructions = "Different.";
        wf(b).triggers.push({ id: "t_more", on: { type: "manual", input: {} } });
        body(b).splice(1, 0, read("s_drive", "gdrive.file.get"));
      }),
    );
    const order = r.problems.map((p) => CHARTER_PROBLEM_CODES.indexOf(p.code));
    expect(order).toEqual([...order].sort((x, y) => x - y));
    expect(codes(r)).toEqual(["triggers_changed", "connection_added", "other_changed"]);
  });
});
