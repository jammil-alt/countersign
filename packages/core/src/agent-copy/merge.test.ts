// Where an import lands (docs/environments-plan.md §6). Tests, one per merge case:
// - unchanged on both sides: live as it is, clean
// - changed on one side: the draft's change is taken; a setting changed here meanwhile is kept
// - the same field changed on both sides: a conflict, live kept until resolved; a resolution applies
// - a step added in the draft: in, with approval on as a new step
// - a step removed in the draft: gone
// - a loosened approval in the draft: set back to live's after the merge
// - what the merged draft still widens (classifyChange) is listed for the merge view
// Skills
// - a version with the same hash is reused by its number here; another is to be made
// - a step's own skill is renamed for the agent here, its hash taken over the renamed definition
// - pinned references are renamed and renumbered; one with no number here is reported
// - another agent's step skill isn't renamed, and is refused; two skills taking one id here are
//   a collision, refused
// - a new agent: renumbered, every step new

import { describe, expect, it } from "vitest";
import { hashJson } from "../canonical";
import type { AgentBundle } from "../schemas/agent";
import type { Step } from "../steps/schema";
import { findStep } from "../steps/walk";
import type { CopySkillVersion } from "./file";
import {
  matchSkillVersions,
  mergeForImport,
  prepareNewAgent,
  rewriteSkillRefs,
  skillIdHere,
} from "./merge";
import { agent, end, parsed, SANDBOX, type StepInput, take } from "./test-agents";

const book = (
  approval: Record<string, unknown> = { required: "required" },
  name = "Book it",
): StepInput =>
  take("book", ["vendorId"], {
    name,
    uses: { type: "action", action: "qbo.bill.create" },
    checks: { approval },
  });
const read = (name = "Read it") => take("read", ["documentId"], { name });
const make = (steps: StepInput[]) => agent({ steps: [...steps, end("end")] });
const steps = (b: AgentBundle) => b.workflows[0]?.workflow.steps ?? [];
const step = (b: AgentBundle, id: string) => findStep(steps(b), id) as Step;
const NONE = new Map<string, number>();
const PREFIX = "step-01a2aaaa-0000-7000-8000-000000000001-";
/** The Vendor manager's template on staging, whose step skills its pins name. */
const STAGING_TEMPLATE = "01a22fe8-30cf-7508-93ba-b3bb5e09a016";
const RENAME = { prefix: PREFIX, from: ["01a22fe9-0779-739e-a35b-3f7a4dd59bbc", STAGING_TEMPLATE] };

const merge = (base: AgentBundle, draft: AgentBundle, live: AgentBundle, resolutions = []) =>
  mergeForImport({ base, draft, live, skillNumbers: NONE, stepSkills: RENAME, resolutions });

describe("mergeForImport", () => {
  const base = make([read(), book()]);

  it("leaves an agent unchanged on both sides as live has it", () => {
    const r = merge(base, base, base);
    expect(r.clean).toBe(true);
    expect(r.bundle).toEqual(base);
    expect(r.approvals).toEqual([]);
  });

  it("takes the draft's change, and keeps a setting changed here meanwhile", () => {
    const draft = make([read("Read the invoice"), book()]);
    const live = make([read(), book({ required: "required" }, "Book the bill")]);
    const r = merge(base, draft, live);
    expect(r.clean).toBe(true);
    expect(step(r.bundle, "read").name).toBe("Read the invoice");
    expect(step(r.bundle, "book").name).toBe("Book the bill");
  });

  it("shows the same field changed on both sides as a conflict, keeping live until resolved", () => {
    const draft = make([read("Read the invoice"), book()]);
    const live = make([read("Read the bill"), book()]);
    const r = merge(base, draft, live);
    expect(r.clean).toBe(false);
    expect(r.conflicts).toMatchObject([
      { path: "step:read#/name", ours: "Read the bill", theirs: "Read the invoice" },
    ]);
    expect(step(r.bundle, "read").name).toBe("Read the bill");
    const resolved = mergeForImport({
      base,
      draft,
      live,
      skillNumbers: NONE,
      stepSkills: RENAME,
      resolutions: [{ path: "step:read#/name", choice: "theirs" }],
    });
    expect(resolved.clean).toBe(true);
    expect(step(resolved.bundle, "read").name).toBe("Read the invoice");
  });

  it("brings in a step the draft added, with its approval on as a new step", () => {
    const draft = make([
      read(),
      book(),
      take("pay", [], {
        uses: { type: "action", action: "qbo.bill.pay" },
        checks: { approval: { required: "not_required" } },
      }),
    ]);
    const r = merge(base, draft, base);
    expect(steps(r.bundle).map((s) => s.id)).toEqual(["read", "book", "pay", "end"]);
    expect(step(r.bundle, "pay").checks?.approval).toBeUndefined();
    expect(r.approvals).toMatchObject([{ at: "pay", reason: "new_step" }]);
  });

  it("takes out a step the draft removed", () => {
    const r = merge(base, make([book()]), base);
    expect(r.clean).toBe(true);
    expect(steps(r.bundle).map((s) => s.id)).toEqual(["book", "end"]);
  });

  it("lists what the merged draft still widens, for the merge view", () => {
    const draft = make([read(), book()]);
    draft.definition.extraTools = ["qbo.vendor.create"];
    const r = merge(base, draft, base);
    expect(r.widenings.length).toBeGreaterThan(0);
    expect(merge(base, base, base).widenings).toEqual([]);
  });

  it("sets an approval the draft loosened back to live's", () => {
    const r = merge(base, make([read(), book({ required: "not_required" })]), base);
    expect(step(r.bundle, "book").checks?.approval?.required).toBe("required");
    expect(r.approvals).toMatchObject([
      { at: "book", reason: "looser_than_live", from: { required: "not_required" } },
    ]);
  });
});

describe("skills", () => {
  const definition = (id: string, text = "Gather the vendor") => ({
    schemaVersion: 1,
    id,
    name: "In a step",
    description: "",
    category: "in-a-step",
    mode: "task",
    model: { id: "claude-sonnet-4-5" },
    instructions: text,
    tools: [],
    input: { type: "object" },
    output: { type: "object" },
    settings: [],
    requiresConnectors: [],
    requiresPacks: [],
    producesAlerts: false,
  });
  const entry = async (id: string, version: number, text?: string): Promise<CopySkillVersion> => {
    const d = definition(id, text);
    return { id, version, definition: d as never, hash: await hashJson(d) };
  };

  it("renames a step's own skill for the agent here and leaves other ids alone", () => {
    expect(skillIdHere(`custom:step-${STAGING_TEMPLATE}-gather`, RENAME)).toBe(
      `custom:${PREFIX}gather`,
    );
    expect(skillIdHere("custom:vendor-note", RENAME)).toBe("custom:vendor-note");
    expect(skillIdHere("docs.extract", RENAME)).toBe("docs.extract");
    // Another agent's step skill isn't this agent's to rename.
    const other = "custom:step-01a2bbbb-0000-7000-8000-000000000002-gather";
    expect(skillIdHere(other, RENAME)).toBe(other);
  });

  it("reuses a version with the same hash here and makes the rest; renames and renumbers refs", async () => {
    const bundle = make([
      take("gather", [], { doneBy: "ai", uses: { type: "skill", skill: "custom:vendor-note@3" } }),
    ]);
    bundle.definition.skills = [
      { skill: `custom:step-${STAGING_TEMPLATE}-gather@1`, settings: {} },
      { skill: "custom:vendor-note@3", settings: {} },
      { skill: "docs.extract", settings: {} },
    ];
    const gather = await entry(`custom:step-${STAGING_TEMPLATE}-gather`, 1);
    const note = await entry("custom:vendor-note", 3, "Write a note");
    // Here: the step skill (named for the agent here) has the same text as v4; the note differs.
    const hereGather = definition(`custom:${PREFIX}gather`);
    const here = [
      { id: `custom:${PREFIX}gather`, version: 4, hash: await hashJson(hereGather) },
      { id: "custom:vendor-note", version: 7, hash: "0".repeat(64) },
    ];
    const m = await matchSkillVersions({
      bundle,
      skills: [gather, note],
      here,
      stepSkills: RENAME,
    });
    expect([...m.numbers]).toEqual([[`custom:step-${STAGING_TEMPLATE}-gather@1`, 4]]);
    expect(m.create.map((c) => [c.from, c.skill.id])).toEqual([
      ["custom:vendor-note@3", "custom:vendor-note"],
    ]);

    const partial = rewriteSkillRefs(bundle, m.numbers, RENAME);
    expect(partial.unmapped).toEqual(["custom:vendor-note@3"]);
    m.numbers.set("custom:vendor-note@3", 8);
    const r = rewriteSkillRefs(bundle, m.numbers, RENAME);
    expect(r.unmapped).toEqual([]);
    expect(r.bundle.definition.skills.map((s) => s.skill)).toEqual([
      `custom:${PREFIX}gather@4`,
      "custom:vendor-note@8",
      "docs.extract",
    ]);
    const used = step(r.bundle, "gather");
    expect(used.kind === "do" && used.uses?.type === "skill" && used.uses.skill).toBe(
      "custom:vendor-note@8",
    );
  });

  it("renames the Sandbox Vendor manager's step skills for the agent here", () => {
    const vm = parsed(SANDBOX.vendors as never);
    const pinned = vm.definition.skills.filter((s) => s.skill.startsWith("custom:step-"));
    const numbers = new Map(pinned.map((s) => [s.skill, 1]));
    const r = rewriteSkillRefs(vm, numbers, RENAME);
    expect(r.unmapped).toEqual([]);
    expect(
      r.bundle.definition.skills
        .filter((s) => s.skill.startsWith("custom:step-"))
        .every((s) => s.skill.startsWith(`custom:${PREFIX}`)),
    ).toBe(true);
    expect(pinned.length).toBeGreaterThan(0);
  });

  it("reports two skills there that would take one id here", async () => {
    const bundle = make([]);
    const agentOwn = `custom:step-${RENAME.from[0]}-gather`;
    const templates = `custom:step-${STAGING_TEMPLATE}-gather`;
    bundle.definition.skills = [
      { skill: `${agentOwn}@1`, settings: {} },
      { skill: `${templates}@1`, settings: {} },
    ];
    const m = await matchSkillVersions({
      bundle,
      skills: [await entry(agentOwn, 1), await entry(templates, 1, "Other text")],
      here: [],
      stepSkills: RENAME,
    });
    expect(m.collisions).toEqual([`custom:${PREFIX}gather`]);
    expect(m.refusals).toMatchObject([{ code: "step_skill_collision" }]);
  });

  it("refuses another agent's step skill", async () => {
    const other = "custom:step-01a22fe1-6d24-783b-86f2-064160ec7b90-s";
    const bundle = make([
      take("s", [], { doneBy: "ai", uses: { type: "skill", skill: `${other}@4` } }),
    ]);
    const m = await matchSkillVersions({
      bundle,
      skills: [await entry(other, 4)],
      here: [],
      stepSkills: RENAME,
    });
    expect(m.create).toEqual([]);
    expect(m.refusals).toMatchObject([{ code: "foreign_step_skill", subject: `${other}@4` }]);
  });

  it("prepares a new agent: renumbered, approvals on", () => {
    const draft = make([book({ required: "not_required" })]);
    const r = prepareNewAgent(draft, NONE, RENAME);
    expect(step(r.bundle, "book").checks?.approval).toBeUndefined();
    expect(r.approvals).toMatchObject([{ at: "book", reason: "new_step" }]);
    expect(r.unmappedSkills).toEqual([]);
  });
});
