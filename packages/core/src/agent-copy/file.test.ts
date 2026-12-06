// The send-up file (docs/environments-plan.md §6). Tests:
// - a file of the Sandbox's five AP agents (with their step skills) reads, their stored hashes
//   matching their bundles
// - refused: an unknown format; a file that fails the schema (a bundle that isn't one)
// - refused: a bundle changed after export (hash); a skill definition changed after export
// - refused: one agent twice; a pinned custom: skill a bundle names that the file doesn't carry
// - refused: a skill version twice or with another's definition; a browser script version twice or
//   for another site; an agent that uses an automation
// - the needs checked are recomputed from the bundles (the file's own `needs` isn't hashed)

import { describe, expect, it } from "vitest";
import { bundleHash, hashJson } from "../canonical";
import { cloneJson } from "../json";
import { AgentBundle } from "../schemas/agent";
import { parseSkillRef } from "../schemas/common";
import { type AgentCopyFile, importNeeds, readCopyFile } from "./file";
import { customSkillRefs } from "./needs";
import { SANDBOX } from "./test-agents";

const FIVE = [SANDBOX.ap, SANDBOX.analyst, SANDBOX.items, SANDBOX.vendors, SANDBOX.nightly].map(
  (s) => s as NonNullable<typeof s>,
);

const SKILL = {
  schemaVersion: 1,
  category: "in-a-step",
  id: "custom:vendor-note",
  name: "Vendor note",
  description: "Writes a note",
  mode: "task",
  model: { id: "claude-sonnet-4-5" },
  instructions: "Write a note.",
  tools: [],
  input: { type: "object" },
  output: { type: "object" },
};

/** A made-up definition for every custom: skill version the five bundles pin (their step skills). */
async function stepSkills() {
  const refs = new Set(FIVE.flatMap((s) => customSkillRefs(AgentBundle.parse(s.bundle))));
  return Promise.all(
    [...refs].map(async (ref) => {
      const { id, version } = parseSkillRef(ref);
      const definition = { ...SKILL, id };
      return { id, version: version as number, definition, hash: await hashJson(definition) };
    }),
  );
}

async function file(): Promise<Record<string, unknown>> {
  const skills = await stepSkills();
  return cloneJson({
    format: 1,
    source: { environment: "staging" },
    exportedBy: "01a1a466-2cd7-7ef7-9488-b0762d65f160",
    agents: FIVE.map((s) => ({
      agentId: s.agentId,
      templateId: null,
      slug: s.slug,
      name: s.name,
      kind: "client",
      versionId: s.versionId,
      bundle: s.bundle,
      bundleHash: s.bundleHash,
      origin: null,
    })),
    skills,
    browserScripts: [],
    needs: {
      tools: [],
      skills: [],
      connectors: [],
      packs: [],
      models: [],
      stepKinds: [],
      release: "d91ab43",
    },
  });
}

/** The `i`th item of a list in a file being taken apart. */
const nth = <T>(list: unknown, i: number): T => (list as T[])[i] as T;

const codes = (r: { refusals: { code: string }[] }) => r.refusals.map((x) => x.code);

describe("readCopyFile", () => {
  it("reads the Sandbox's five AP agents, each hash matching its bundle", async () => {
    for (const s of FIVE) expect(await bundleHash(s.bundle)).toBe(s.bundleHash);
    const r = await readCopyFile(await file());
    expect(r.refusals).toEqual([]);
    expect((r.file as AgentCopyFile).agents.map((a) => a.slug)).toEqual(FIVE.map((s) => s.slug));
  });

  it("refuses a format it doesn't know", async () => {
    const r = await readCopyFile({ ...(await file()), format: 2 });
    expect(r.file).toBeNull();
    expect(codes(r)).toEqual(["unknown_format"]);
  });

  it("refuses a file that fails the schema", async () => {
    const f = await file();
    nth<{ bundle: { workflows: unknown } }>(f.agents, 0).bundle.workflows = "none";
    const r = await readCopyFile(f);
    expect(codes(r)).toContain("invalid_file");
    expect(r.refusals[0]?.subject).toBe("agents.0.bundle.workflows");
  });

  it("refuses a bundle changed after export", async () => {
    const f = await file();
    const b = nth<{ bundle: { definition: { instructions: string } } }>(f.agents, 1).bundle;
    b.definition.instructions = "Do something else.";
    const r = await readCopyFile(f);
    expect(r.refusals).toMatchObject([{ code: "hash_mismatch", agent: "invoice-price-review" }]);
  });

  it("refuses a skill version changed after export", async () => {
    const f = await file();
    (f.skills as unknown[]).push({
      id: SKILL.id,
      version: 2,
      definition: { ...SKILL, name: "Changed" },
      hash: await hashJson(SKILL),
    });
    expect(codes(await readCopyFile(f))).toEqual(["hash_mismatch"]);
  });

  it("refuses an agent named twice", async () => {
    const f = await file();
    (f.agents as unknown[]).push((f.agents as unknown[])[0]);
    expect(codes(await readCopyFile(f))).toEqual(["duplicate_agent"]);
  });

  it("refuses a custom: skill version a bundle names that the file doesn't carry", async () => {
    const f = await file();
    const entry = nth<{ bundle: { definition: { skills: unknown[] } }; bundleHash: string }>(
      f.agents,
      4,
    );
    entry.bundle.definition.skills.push({ skill: "custom:vendor-note@3", settings: {} });
    entry.bundleHash = await bundleHash(entry.bundle);
    const missing = await readCopyFile(f);
    expect(missing.refusals).toMatchObject([
      {
        code: "skill_missing_from_file",
        agent: "nightly-bill-catch-up-2",
        subject: "custom:vendor-note@3",
      },
    ]);
    (f.skills as unknown[]).push({
      id: SKILL.id,
      version: 3,
      definition: SKILL,
      hash: await hashJson(SKILL),
    });
    expect((await readCopyFile(f)).refusals).toEqual([]);
  });

  it("refuses a skill version twice, or carrying another skill's definition", async () => {
    const f = await file();
    const one = { id: SKILL.id, version: 1, definition: SKILL, hash: await hashJson(SKILL) };
    (f.skills as unknown[]).push(one, one);
    const other = { ...SKILL, id: "custom:someone-else" };
    (f.skills as unknown[]).push({
      id: SKILL.id,
      version: 2,
      definition: other,
      hash: await hashJson(other),
    });
    expect(codes(await readCopyFile(f))).toEqual(["duplicate_skill", "skill_id_mismatch"]);
  });

  it("refuses a browser script version twice, or one for another site", async () => {
    const f = await file();
    const script = {
      schemaVersion: 1,
      site: "supplier",
      name: "Stock",
      steps: [{ id: "s1", op: "open", url: "https://supplier.example.com/stock" }],
      sideEffect: "none",
    };
    const entry = {
      site: "supplier",
      slug: "stock",
      version: 1,
      definition: script,
      hash: await hashJson(script),
    };
    f.browserScripts = [entry, entry, { ...entry, site: "other", version: 2 }];
    expect(codes(await readCopyFile(f))).toEqual([
      "duplicate_browser_script",
      "browser_script_site_mismatch",
    ]);
  });

  it("refuses an agent that uses an automation: they don't travel yet", async () => {
    const f = await file();
    const entry = nth<{
      bundle: { workflows: { workflow: { steps: unknown[] } }[] };
      bundleHash: string;
    }>(f.agents, 4);
    entry.bundle.workflows[0]?.workflow.steps.unshift({
      id: "follow",
      kind: "do",
      name: "Follow up",
      uses: { type: "automation", automation: "follow-up@2" },
      input: {},
    });
    entry.bundleHash = await bundleHash(entry.bundle);
    expect((await readCopyFile(f)).refusals).toMatchObject([
      {
        code: "automation_not_supported",
        agent: "nightly-bill-catch-up-2",
        subject: "follow-up@2",
      },
    ]);
  });

  it("checks needs recomputed from the bundles, not only what the file says", async () => {
    const r = await readCopyFile(await file());
    const n = importNeeds(r.file as AgentCopyFile);
    // The file says nothing; the bundles need their own tools and step kinds.
    expect(n.tools).toContain("inbound.get");
    expect(n.stepKinds).toEqual(expect.arrayContaining(["do", "end", "handoff"]));
    expect(n.release).toBe("d91ab43");
  });
});
