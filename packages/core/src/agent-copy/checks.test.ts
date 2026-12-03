// The import's checks (docs/environments-plan.md §4, §6). Tests, one per refusal:
// Needs
// - needs_tool, needs_skill, needs_connector, needs_pack, needs_model, needs_step_kind,
//   needs_release (each named); a merged action needs no tool here; an unknown release refuses nothing
// Downstream (an incoming agent's own links)
// - handoff_agent_missing; the target in the same file is fine
// - handoff_workflow_missing: a named workflow the target lacks; a target with none switched on
// - handoff_step_missing: not at the top level of the workflow the hand-off starts
// - handoff_incomplete: no agent or step picked
// - handoff_field_missing: a new hand-off doesn't send a field the step takes; an optional field
//   it never sent (as before) is not refused
// - reply_field_missing: a waiting hand-off reads a reply field the target doesn't pass back
// - pickup_agent_missing, pickup_workflow_missing, pickup_field_missing (a field newly read)
// - delegate_agent_missing; command_agent_missing (canCommand)
// Upstream (an agent here, not coming in, that depends on one that is), each naming that agent
// - handoff_step_missing: the incoming agent took away the step it hands off to
// - handoff_field_missing: the incoming step now takes a field it isn't sent
// - reply_field_missing: the incoming agent no longer passes back a field it reads
// - pickup_field_missing and pickup_workflow_missing: what it picked up is gone
// - already broken before the import: not refused
// - the Sandbox's five AP agents coming back unchanged: no refusal either way
// Approvals never loosen
// - required → not_required, conditions added, `proceed` when nobody answers, an approver dropped,
//   in turn → any: each set back to live's
// - no looser than live: kept; live's own `not_required` (a production setting) kept
// - who approves: an approver added, or approvers named over the default, is looser
// - steps line up within their workflow: a new workflow's step with a live id is new
// - a step whose work changed (action, done by, agent, contact or channel) is new
// - record grants, agents it may ask, email intake, default approver and kind held to live
// - a new step: `not_required` dropped (the default applies), conditions and `proceed` taken out
// - an outside contact's first and later messages; an output's approval; the agent's mode
// - a person's approve step: onReject and the deadline's ifNoAnswer never looser than live's

import { describe, expect, it } from "vitest";
import { cloneJson } from "../json";
import { ApprovalCheck } from "../process/schema";
import type { AgentBundle } from "../schemas/agent";
import type { Step, WorkflowOutput } from "../steps/schema";
import { findStep } from "../steps/walk";
import {
  approvalLooser,
  type CheckedAgent,
  checkDownstream,
  checkNeeds,
  checkUpstream,
  clampApprovals,
} from "./checks";
import type { CopyNeeds } from "./file";
import {
  agent,
  end,
  handoff,
  parsed,
  passOn,
  pickupTrigger,
  SANDBOX,
  type StepInput,
  take,
} from "./test-agents";

// ── Needs ──────────────────────────────────────────────────────────────────────────────────────

describe("checkNeeds", () => {
  const needs: CopyNeeds = {
    tools: ["qbo.bill.create", "odoo.bill.create", "email.send"],
    skills: ["docs.extract", "docs.new-thing"],
    connectors: ["qbo", "odoo"],
    packs: ["materials", "inventory"],
    models: ["claude-sonnet-4-5", "claude-next"],
    stepKinds: ["do", "end", "teleport"],
    release: "abc1234",
  };
  const has = {
    tools: new Set(["qbo.bill.create"]),
    skills: new Set(["docs.extract"]),
    connectors: new Set(["qbo"]),
    packs: new Set(["materials"]),
    models: new Set(["claude-sonnet-4-5"]),
  };

  it("names each thing it needs that isn't here", () => {
    const r = checkNeeds(needs, { ...has, hasRelease: () => false });
    expect(r.map((x) => `${x.code}:${x.subject}`)).toEqual([
      "needs_tool:odoo.bill.create",
      "needs_skill:docs.new-thing",
      "needs_connector:odoo",
      "needs_pack:inventory",
      "needs_model:claude-next",
      "needs_step_kind:teleport",
      "needs_release:abc1234",
    ]);
    expect(r[2]?.message).toBe("Needs the connector odoo: release it here first.");
  });

  it("refuses nothing on a release it can't place, and nothing when all is here", () => {
    const all = {
      tools: new Set(["qbo.bill.create", "odoo.bill.create"]),
      skills: new Set(needs.skills),
      connectors: new Set(needs.connectors),
      packs: new Set(needs.packs),
      models: new Set(needs.models),
      stepKinds: new Set(needs.stepKinds),
      hasRelease: () => undefined,
    };
    expect(checkNeeds(needs, all)).toEqual([]);
  });
});

// ── Handoffs ───────────────────────────────────────────────────────────────────────────────────

const ag = (slug: string, bundle: AgentBundle | null): CheckedAgent => ({
  slug,
  name: slug.toUpperCase(),
  bundle,
});
const inc = (slug: string, bundle: AgentBundle) => ({ slug, name: slug.toUpperCase(), bundle });
const brief = (r: { code: string; agent?: string | undefined; subject?: string | undefined }[]) =>
  r.map((x) => `${x.code}:${x.agent}:${x.subject ?? ""}`);

/** B: takes `fields` at its first step `start`, passes `passes` back. */
const target = (fields: string[] = ["vendorId"], passes: string[] = ["total"]) =>
  agent({
    steps: [take("start", fields), end("end", ["out"])],
    outputs: [passOn("out", passes)],
  });
/** A: hands off to B at `step`, sending `send`; when `wait`, reads `reads` from the reply. */
const sender = (
  step = "start",
  send: string[] = ["vendorId"],
  wait = false,
  reads: string[] = [],
) =>
  agent({
    steps: [
      handoff("to-b", { agent: "b", step }, Object.fromEntries(send.map((f) => [f, "x"]))),
      ...(wait
        ? [
            {
              ...handoff(
                "ask-b",
                { agent: "b", step },
                Object.fromEntries(send.map((f) => [f, "x"])),
                true,
              ),
            },
            take("use", [], {
              input: Object.fromEntries(reads.map((f) => [f, `{{steps.ask-b.output.${f}}}`])),
            }),
          ]
        : []),
      end("end"),
    ],
  });

describe("checkDownstream", () => {
  it("refuses a hand-off to an agent that isn't here, unless it comes in the same file", () => {
    const r = checkDownstream({ incoming: [inc("a", sender())], here: [] });
    expect(brief(r)).toEqual(["handoff_agent_missing:a:b"]);
    expect(r[0]?.message).toBe("A hands off to b, which isn't here.");
    expect(
      checkDownstream({ incoming: [inc("a", sender()), inc("b", target())], here: [] }),
    ).toEqual([]);
  });

  it("refuses a named workflow the target lacks, and a target with no workflow switched on", () => {
    const named = agent({
      steps: [handoff("to-b", { agent: "b", step: "start", workflow: "other" }), end("end")],
    });
    expect(
      brief(checkDownstream({ incoming: [inc("a", named)], here: [ag("b", target())] })),
    ).toEqual(["handoff_workflow_missing:a:other"]);
    const off = agent({
      workflows: [{ slug: "main", enabled: false, steps: [take("start"), end("end")] }],
    });
    expect(
      brief(checkDownstream({ incoming: [inc("a", sender())], here: [ag("b", off)] })),
    ).toEqual(["handoff_workflow_missing:a:b"]);
  });

  it("refuses a step not at the top level of the workflow it starts", () => {
    const r = checkDownstream({ incoming: [inc("a", sender("later"))], here: [ag("b", target())] });
    expect(brief(r)).toEqual(["handoff_step_missing:a:later"]);
  });

  it("refuses a hand-off that names no agent or step", () => {
    const blank = agent({ steps: [handoff("to-b", { agent: "", step: "" }), end("end")] });
    expect(brief(checkDownstream({ incoming: [inc("a", blank)], here: [] }))).toEqual([
      "handoff_incomplete:a:",
    ]);
  });

  it("refuses a new hand-off that doesn't send a field the step takes; not an old gap", () => {
    const here = [ag("b", target(["vendorId", "documentId"]))];
    expect(brief(checkDownstream({ incoming: [inc("a", sender())], here }))).toEqual([]);
    // A is here already, sending vendorId only: the gap was there before.
    const before = [...here, ag("a", sender("start", ["vendorId"]))];
    expect(checkDownstream({ incoming: [inc("a", sender())], here: before })).toEqual([]);
    // A here sent both; the draft drops documentId: new.
    const sentBoth = [...here, ag("a", sender("start", ["vendorId", "documentId"]))];
    expect(brief(checkDownstream({ incoming: [inc("a", sender())], here: sentBoth }))).toEqual([
      "handoff_field_missing:a:documentId",
    ]);
  });

  it("refuses a waiting hand-off that reads a reply field the target doesn't pass back", () => {
    const a = sender("start", ["vendorId"], true, ["total", "tax"]);
    const r = checkDownstream({
      incoming: [inc("a", a)],
      here: [ag("a", sender()), ag("b", target())],
    });
    expect(r).toMatchObject([
      { code: "reply_field_missing", agent: "a", at: "ask-b", subject: "tax" },
    ]);
  });

  it("refuses a pick-up from an agent, a workflow or a field that isn't here", () => {
    const picks = (from: string, wf?: string, reads: string[] = []) =>
      agent({
        triggers: [pickupTrigger("from-b", from, wf)],
        steps: [
          take("use", [], {
            input: Object.fromEntries(reads.map((f) => [f, `{{trigger.output.${f}}}`])),
          }),
          end("end"),
        ],
      });
    expect(brief(checkDownstream({ incoming: [inc("c", picks("b"))], here: [] }))).toEqual([
      "pickup_agent_missing:c:b",
    ]);
    expect(
      brief(
        checkDownstream({ incoming: [inc("c", picks("b", "gone"))], here: [ag("b", target())] }),
      ),
    ).toEqual(["pickup_workflow_missing:c:gone"]);
    // C here read total only; the draft reads tax too, which B doesn't pass on.
    const here = [ag("b", target()), ag("c", picks("b", "main", ["total"]))];
    expect(
      brief(checkDownstream({ incoming: [inc("c", picks("b", "main", ["total", "tax"]))], here })),
    ).toEqual(["pickup_field_missing:c:tax"]);
  });

  it("refuses an agent it may ask that isn't here", () => {
    const asks = agent();
    asks.definition.canCommand = ["helper"];
    expect(brief(checkDownstream({ incoming: [inc("a", asks)], here: [] }))).toEqual([
      "command_agent_missing:a:helper",
    ]);
    expect(checkDownstream({ incoming: [inc("a", asks)], here: [ag("helper", agent())] })).toEqual(
      [],
    );
  });

  it("refuses a step done by an agent that isn't here", () => {
    const d = agent({ steps: [take("work", [], { agent: "helper" }), end("end")] });
    expect(brief(checkDownstream({ incoming: [inc("a", d)], here: [] }))).toEqual([
      "delegate_agent_missing:a:helper",
    ]);
  });
});

describe("checkUpstream", () => {
  it("names the agent here whose hand-off loses its step", () => {
    const moved = agent({
      steps: [take("begin", ["vendorId"]), end("end", ["out"])],
      outputs: [passOn("out", ["total"])],
    });
    const r = checkUpstream({
      incoming: [inc("b", moved)],
      here: [ag("a", sender()), ag("b", target())],
    });
    expect(r).toMatchObject([
      { code: "handoff_step_missing", agent: "a", at: "to-b", subject: "start" },
    ]);
    expect(r[0]?.message).toBe(
      "A hands off to B at the step start, which B's Main doesn't have at its top level.",
    );
  });

  it("names the agent here that doesn't send a field the incoming step now takes", () => {
    const r = checkUpstream({
      incoming: [inc("b", target(["vendorId", "poNumber"]))],
      here: [ag("a", sender()), ag("b", target())],
    });
    expect(brief(r)).toEqual(["handoff_field_missing:a:poNumber"]);
  });

  it("names the agent here that waits for a reply field the incoming agent no longer passes back", () => {
    const a = sender("start", ["vendorId"], true, ["total"]);
    const r = checkUpstream({
      incoming: [inc("b", target(["vendorId"], ["sum"]))],
      here: [ag("a", a), ag("b", target())],
    });
    expect(brief(r)).toEqual(["reply_field_missing:a:total"]);
  });

  it("names the agent here that picks up a field or a workflow the incoming agent dropped", () => {
    const c = agent({
      triggers: [pickupTrigger("from-b", "b", "main")],
      steps: [take("use", [], { input: { total: "{{trigger.output.total}}" } }), end("end")],
    });
    const here = [ag("b", target()), ag("c", c)];
    expect(
      brief(checkUpstream({ incoming: [inc("b", target(["vendorId"], ["sum"]))], here })),
    ).toEqual(["pickup_field_missing:c:total"]);
    const renamed = agent({ workflows: [{ slug: "renamed", steps: [take("start"), end("end")] }] });
    expect(brief(checkUpstream({ incoming: [inc("b", renamed)], here }))).toEqual([
      "pickup_workflow_missing:c:main",
    ]);
  });

  it("doesn't refuse what was already broken before the import", () => {
    // A hands off to B's step `later`, which B never had.
    const here = [ag("a", sender("later")), ag("b", target())];
    expect(checkUpstream({ incoming: [inc("b", target(["vendorId"], ["sum"]))], here })).toEqual(
      [],
    );
  });

  it("refuses nothing when the Sandbox's five AP agents come back unchanged", () => {
    const five = [SANDBOX.ap, SANDBOX.analyst, SANDBOX.items, SANDBOX.vendors, SANDBOX.nightly].map(
      (s) => {
        const x = s as NonNullable<typeof s>;
        return inc(x.slug, parsed(x));
      },
    );
    const here = [...five, inc("supervisor", parsed(SANDBOX.sloan as never))];
    expect(checkDownstream({ incoming: five, here })).toEqual([]);
    expect(checkUpstream({ incoming: five, here })).toEqual([]);
    // Sent up alone, the nightly catch-up still finds the analyst's step here.
    expect(checkDownstream({ incoming: five.slice(4), here })).toEqual([]);
  });

  it("names the Sandbox's agents a change to the analyst would break", () => {
    const five = [SANDBOX.ap, SANDBOX.analyst, SANDBOX.items, SANDBOX.vendors, SANDBOX.nightly].map(
      (s) => {
        const x = s as NonNullable<typeof s>;
        return inc(x.slug, parsed(x));
      },
    );
    const analyst = five[1] as ReturnType<typeof inc>;
    const changed = cloneJson(analyst.bundle);
    const wf = changed.workflows[0]?.workflow;
    if (wf)
      wf.steps = wf.steps.map((s: Step) => (s.id === "take-request" ? { ...s, id: "take-it" } : s));
    const r = checkUpstream({ incoming: [inc(analyst.slug, changed)], here: five });
    expect(r.map((x) => x.agent).sort()).toEqual(["ap-invoice-booking", "nightly-bill-catch-up-2"]);
    expect(new Set(r.map((x) => x.code))).toEqual(new Set(["handoff_step_missing"]));
  });
});

// ── Approvals ──────────────────────────────────────────────────────────────────────────────────

const write = (id: string, approval?: Record<string, unknown>): StepInput =>
  take(id, [], {
    uses: { type: "action", action: "qbo.bill.create" },
    ...(approval ? { checks: { approval } } : {}),
  });
const withSteps = (
  steps: StepInput[],
  mode: "act" | "suggest_only" = "suggest_only",
  outputs: unknown[] = [],
) =>
  agent({
    steps: [
      ...steps,
      end(
        "end",
        outputs.map((o) => (o as { id: string }).id),
      ),
    ],
    mode,
    outputs,
  });
const approvalOf = (b: AgentBundle, id: string) =>
  (findStep(b.workflows[0]?.workflow.steps ?? [], id) as Step).checks?.approval;

describe("clampApprovals", () => {
  const live = withSteps([
    write("book", { required: "required" }),
    write("pay", {
      required: "required",
      approvers: [{ who: "client_admin" }, { who: "lead" }],
      mode: "all",
    }),
  ]);

  it("sets back an approval switched off, given conditions, or let through when nobody answers", () => {
    for (const looser of [
      { required: "not_required" },
      {
        required: "required",
        when: { match: "all", rules: [{ field: "{{trigger.n}}", op: ">", value: 5 }] },
      },
      { required: "required", ifNoAnswer: "proceed" },
    ]) {
      const r = clampApprovals(withSteps([write("book", looser), write("pay")]), live);
      expect(approvalOf(r.bundle, "book")).toEqual(approvalOf(live, "book"));
      expect(r.resets[0]).toMatchObject({
        at: "book",
        what: "approval",
        reason: "looser_than_live",
      });
    }
  });

  it("sets back an approver dropped, or all of them turned into any one", () => {
    const fewer = withSteps([
      write("book"),
      write("pay", { required: "required", approvers: [{ who: "lead" }], mode: "all" }),
    ]);
    expect(approvalOf(clampApprovals(fewer, live).bundle, "pay")).toEqual(approvalOf(live, "pay"));
    const any = withSteps([
      write("book"),
      write("pay", {
        required: "required",
        approvers: [{ who: "client_admin" }, { who: "lead" }],
        mode: "any",
      }),
    ]);
    expect(clampApprovals(any, live).resets.map((x) => x.at)).toEqual(["pay"]);
  });

  it("keeps what is no looser than live, and live's own switch-off", () => {
    const same = withSteps([
      write("book", { required: "required" }),
      write("pay", {
        required: "required",
        approvers: [{ who: "client_admin" }, { who: "lead" }],
        mode: "in_turn",
      }),
    ]);
    expect(clampApprovals(same, live).resets).toEqual([]);
    const offHere = withSteps([write("book", { required: "not_required" })]);
    expect(clampApprovals(offHere, offHere).resets).toEqual([]);
    expect(approvalLooser({ required: "not_required" } as never, undefined)).toBe(true);
  });

  it("counts a change to who approves as looser: someone added, approvers named over the default", () => {
    const L = ApprovalCheck.parse({ approvers: [{ who: "owner" }] });
    expect(
      approvalLooser(
        ApprovalCheck.parse({ approvers: [{ who: "owner" }, { who: "intern" }], mode: "any" }),
        L,
      ),
    ).toBe(true);
    expect(
      approvalLooser(ApprovalCheck.parse({ approvers: [{ who: "owner" }, { who: "intern" }] }), L),
    ).toBe(true);
    expect(
      approvalLooser(
        ApprovalCheck.parse({ approvers: [{ who: "anyone" }] }),
        ApprovalCheck.parse({}),
      ),
    ).toBe(true);
    const both = ApprovalCheck.parse({ approvers: [{ who: "a" }, { who: "b" }], mode: "all" });
    expect(
      approvalLooser(
        ApprovalCheck.parse({ approvers: [{ who: "a" }, { who: "b" }], mode: "in_turn" }),
        both,
      ),
    ).toBe(false);
    const named = withSteps([
      write("book", { required: "required", approvers: [{ who: "lead" }] }),
      write("pay"),
    ]);
    expect(clampApprovals(named, live).resets.map((x) => x.at)).toEqual(["book", "pay"]);
  });

  it("matches steps within their own workflow: a new workflow's step of the same id is new", () => {
    const off = { checks: { approval: { required: "not_required" } } };
    const liveA = agent({ workflows: [{ slug: "a", steps: [take("send", [], off), end("end")] }] });
    const draft = agent({
      workflows: [
        { slug: "a", steps: [take("send", [], off), end("end")] },
        {
          slug: "b",
          steps: [
            take("send", [], { ...off, uses: { type: "action", action: "gmail.send" } }),
            end("end"),
          ],
        },
      ],
    });
    const r = clampApprovals(draft, liveA);
    const b = r.bundle.workflows.find((w) => w.slug === "b")?.workflow.steps[0] as Step;
    expect(b.checks?.approval).toBeUndefined();
    expect(r.resets).toMatchObject([{ workflow: "b", at: "send", reason: "new_step" }]);
    const a = r.bundle.workflows.find((w) => w.slug === "a")?.workflow.steps[0] as Step;
    expect(a.checks?.approval?.required).toBe("not_required");
  });

  it("treats a step whose work changed as new: another action, done by, agent, or contact", () => {
    const off = { checks: { approval: { required: "not_required" } } };
    const liveS = agent({
      steps: [
        take("s", [], { ...off, uses: { type: "action", action: "qbo.bill.update" } }),
        end("end"),
      ],
    });
    for (const changed of [
      { uses: { type: "action", action: "gmail.send" } },
      { uses: { type: "action", action: "qbo.bill.update" }, agent: "helper" },
      { uses: { type: "action", action: "qbo.bill.update" }, doneBy: "ai" },
    ]) {
      const r = clampApprovals(
        agent({ steps: [take("s", [], { ...off, ...changed }), end("end")] }),
        liveS,
      );
      expect(r.resets).toMatchObject([{ at: "s", reason: "new_step" }]);
    }
    const contact = (to: string) =>
      take("c", [], {
        doneBy: "contact",
        contact: {
          with: to,
          channel: "email",
          goal: "W-9",
          messages: { first: "not_required", later: "within_goal" },
          deadline: { after: "2 days" },
        },
      });
    const liveC = agent({ steps: [contact("{{trigger.vendor}}"), end("end")] });
    const r = clampApprovals(agent({ steps: [contact("{{trigger.anyone}}"), end("end")] }), liveC);
    expect(r.resets.map((x) => `${x.what}:${x.reason}`)).toEqual([
      "contact_first_message:new_step",
      "contact_later_messages:new_step",
    ]);
    expect(clampApprovals(liveC, liveC).resets).toEqual([]);
  });

  it("holds a person's approve step: carrying on after a turn-down, proceeding with no answer", () => {
    const approve = (onReject: string, ifNoAnswer: string): StepInput =>
      take("ok", [], {
        doneBy: "person",
        person: {
          mode: "approve",
          who: "owner",
          question: "Book it?",
          deadline: { after: "1 day", ifNoAnswer },
          onReject,
        },
      });
    const person = (b: AgentBundle) =>
      (
        findStep(b.workflows[0]?.workflow.steps ?? [], "ok") as Step & {
          person: { onReject: string; deadline: { ifNoAnswer: unknown } };
        }
      ).person;
    const liveP = agent({ steps: [approve("stop", "stop"), end("end")] });
    const r = clampApprovals(agent({ steps: [approve("continue", "proceed"), end("end")] }), liveP);
    expect(r.resets.map((x) => `${x.what}:${x.reason}`)).toEqual([
      "person_on_reject:looser_than_live",
      "person_if_no_answer:looser_than_live",
    ]);
    expect(person(r.bundle).onReject).toBe("stop");
    expect(person(r.bundle).deadline.ifNoAnswer).toBe("stop");
    // Live's own looser setting is kept; a new step is held to stop.
    const looseLive = agent({ steps: [approve("continue", "proceed"), end("end")] });
    expect(clampApprovals(looseLive, looseLive).resets).toEqual([]);
    expect(clampApprovals(looseLive, null).resets.map((x) => x.reason)).toEqual([
      "new_step",
      "new_step",
    ]);
  });

  it("holds record grants, agents it may ask, email intake, approver and kind to live", () => {
    const liveD = agent();
    liveD.definition.data = {
      grants: [{ recordType: "vendor", read: true, create: false, update: false }],
      sets: [],
    };
    liveD.definition.canCommand = ["vendor-manager"];
    liveD.definition.permissions.approver = "client_admin";
    const draft = cloneJson(liveD);
    draft.definition.data = {
      grants: [{ recordType: "vendor", read: true, create: true, update: false }],
      sets: [],
    };
    draft.definition.canCommand = ["vendor-manager", "bookkeeper"];
    draft.definition.emailIntake = { mode: "open" };
    draft.definition.permissions.approver = "lead";
    draft.definition.kind = "platform";
    const r = clampApprovals(draft, liveD);
    expect(r.resets.map((x) => x.what)).toEqual([
      "record_grants",
      "can_command",
      "email_intake",
      "approver",
      "kind",
    ]);
    expect(r.bundle.definition).toEqual(liveD.definition);
    // Narrower is kept.
    const narrower = cloneJson(liveD);
    narrower.definition.data = { grants: [], sets: [] };
    narrower.definition.canCommand = [];
    expect(clampApprovals(narrower, liveD).resets).toEqual([]);
  });

  it("starts a new step with approval on: no switch-off, no conditions, never proceed", () => {
    const draft = withSteps([
      write("book"),
      write("pay"),
      write("refund", { required: "not_required" }),
      write("credit", {
        required: "required",
        when: { match: "all", rules: [{ field: "{{trigger.n}}", op: ">", value: 5 }] },
        ifNoAnswer: "proceed",
      }),
    ]);
    const r = clampApprovals(draft, live);
    expect(approvalOf(r.bundle, "refund")).toBeUndefined();
    expect(approvalOf(r.bundle, "credit")).toEqual({
      required: "required",
      mode: "in_turn",
      ifNoAnswer: "stop",
      onReject: "stop",
    });
    expect(r.resets.filter((x) => x.reason === "new_step").map((x) => x.at)).toEqual([
      "refund",
      "credit",
    ]);
  });

  it("holds an outside contact's messages, an output's approval and the agent's mode", () => {
    const contact = (first: string, later: string): StepInput =>
      take("chase", [], {
        doneBy: "contact",
        contact: {
          with: "{{trigger.vendor}}",
          channel: "email",
          goal: "Get the W-9",
          messages: { first, later },
          deadline: { after: "2 days" },
        },
      });
    const out = (required: string): WorkflowOutput =>
      ({
        id: "bill",
        name: "Bill",
        kind: "write",
        fields: [],
        action: { action: "qbo.bill.create", input: {} },
        checks: { approval: { required } },
      }) as never;
    const liveC = withSteps([contact("required", "required")], "suggest_only", [out("required")]);
    const draft = withSteps([contact("not_required", "within_goal")], "act", [out("not_required")]);
    const r = clampApprovals(draft, liveC);
    expect(r.resets.map((x) => x.what)).toEqual([
      "contact_first_message",
      "contact_later_messages",
      "approval",
      "mode",
    ]);
    const chase = findStep(r.bundle.workflows[0]?.workflow.steps ?? [], "chase") as Step & {
      contact: { messages: unknown };
    };
    expect(chase.contact.messages).toEqual({ first: "required", later: "required" });
    expect(r.bundle.workflows[0]?.workflow.outputs[0]?.checks?.approval?.required).toBe("required");
    expect(r.bundle.definition.permissions.mode).toBe("suggest_only");
    // A new agent: its mode starts at suggest_only too.
    expect(clampApprovals(draft, null).bundle.definition.permissions.mode).toBe("suggest_only");
  });
});
