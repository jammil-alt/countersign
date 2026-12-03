// Where an imported agent lands (docs/environments-plan.md §6): an agent with a counterpart here
// is merged three ways (base = the version pulled, theirs = the draft from the other side, ours =
// the live version here), so settings changed here meanwhile are kept; a new agent comes in as it
// is. Either way its `custom:` skill references are renumbered to this environment's versions (and
// a step's own skill renamed for the agent here), and no approval comes in looser than here.

import { type MergeResult, mergeBundles, type Resolution } from "../bundle/merge";
import { hashJson } from "../canonical";
import { cloneJson } from "../json";
import { classifyChange } from "../process/change-class";
import type { AgentBundle } from "../schemas/agent";
import { parseSkillRef } from "../schemas/common";
import { eachStep } from "../steps/walk";
import { type ApprovalReset, type CopyRefusal, clampApprovals } from "./checks";
import type { CopySkillVersion } from "./file";
import { customSkillRefs } from "./needs";

/** A `custom:` skill version here: its id (`custom:<slug>`), number and definition hash. */
export interface SkillVersionHere {
  id: string;
  version: number;
  hash: string;
}

/**
 * A skill behind a step written in the step is named for its agent (or the template it was forked
 * from): `custom:step-<agent id>-<step id>` (packages/agents `stepSkillRef`), and a run finds it by
 * the id of the agent running. Ids differ between environments, so the import names it for the
 * agent here.
 */
const STEP_SKILL =
  /^custom:step-(?<owner>[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-(?<step>[a-z0-9-]+)$/;

/** How an agent's step skills are renamed: whose they were there, and the prefix here. */
export interface StepSkillRename {
  /** `agentStepSkillPrefix(<agent id here>)`, e.g. `step-01a2…-`. */
  prefix: string;
  /** The ids there whose step skills these are: the exported agent's and its template's. */
  from: readonly string[];
}

/**
 * A skill id as it is named here: a step's skill of the exported agent (or its template) renamed
 * for the agent here; any other id, a step skill of some other agent included, as it is.
 */
export function skillIdHere(id: string, rename: StepSkillRename): string {
  const m = STEP_SKILL.exec(id)?.groups;
  if (!m?.owner || !m.step) return id;
  const owners = new Set(rename.from.map((x) => x.toLowerCase()));
  return owners.has(m.owner) ? `custom:${rename.prefix}${m.step}` : id;
}

/**
 * Lines up the file's skill versions that `bundle` names with this environment's, by hash (§6,
 * "Shared skills"): a version of the same skill (its id here) with the same definition hash is
 * reused, the newest such; each other one is to be made here (`create`: id and definition already
 * named for here, with their hash), after which the importer adds its new number to `numbers`
 * under `from`. `numbers` maps a reference as the file has it (`custom:x@3`) to its number here.
 */
// DECISION: version numbers differ between environments; the hash says which is the same.
export async function matchSkillVersions(input: {
  bundle: AgentBundle;
  skills: readonly CopySkillVersion[];
  here: readonly SkillVersionHere[];
  stepSkills: StepSkillRename;
}): Promise<{
  numbers: Map<string, number>;
  create: { from: string; skill: CopySkillVersion }[];
  /** Skills of different ids there that would take one id here: the import must not go on. */
  collisions: string[];
  /**
   * Why the import must not go on: a step's own skill of an agent that is neither the exported
   * agent nor its template (`foreign_step_skill`), and each collision (`step_skill_collision`).
   */
  refusals: CopyRefusal[];
}> {
  const named = new Set(customSkillRefs(input.bundle));
  const numbers = new Map<string, number>();
  const create: { from: string; skill: CopySkillVersion }[] = [];
  const sourceOf = new Map<string, string>();
  const collisions = new Set<string>();
  const refusals: CopyRefusal[] = [];
  const owners = new Set(input.stepSkills.from.map((x) => x.toLowerCase()));
  for (const s of input.skills) {
    const from = `${s.id}@${s.version}`;
    if (!named.has(from) && !named.has(s.id)) continue;
    const owner = STEP_SKILL.exec(s.id)?.groups?.owner;
    if (owner !== undefined && !owners.has(owner)) {
      refusals.push({
        code: "foreign_step_skill",
        subject: from,
        message: `${from} is the step skill of another agent (${owner}), not this one's or its template's.`,
      });
      continue;
    }
    const id = skillIdHere(s.id, input.stepSkills);
    const was = sourceOf.get(id);
    if (was !== undefined && was !== s.id) collisions.add(id);
    sourceOf.set(id, s.id);
    const definition = id === s.id ? s.definition : { ...s.definition, id };
    const hash = id === s.id ? s.hash : await hashJson(definition);
    const same = input.here
      .filter((h) => h.id === id && h.hash === hash)
      .sort((a, b) => b.version - a.version)[0];
    if (same) numbers.set(from, same.version);
    else create.push({ from, skill: { ...s, id, definition, hash } });
  }
  for (const id of collisions) {
    refusals.push({
      code: "step_skill_collision",
      subject: id,
      message: `Two skills in the file would both be ${id} here.`,
    });
  }
  return { numbers, create, collisions: [...collisions], refusals };
}

/**
 * The bundle with each pinned `custom:` reference (`custom:x@3`) named and numbered for here:
 * the number from `numbers` (keyed as the file has it), a step's skill renamed for the agent here
 * (`skillIdHere`). In the agent's skills, Do steps and Loops. Unpinned references and built-in
 * skills stay as they are. `unmapped` lists pinned references `numbers` has no entry for; the
 * import must not go on with any.
 */
export function rewriteSkillRefs(
  bundle: AgentBundle,
  numbers: ReadonlyMap<string, number>,
  stepSkills: StepSkillRename,
): { bundle: AgentBundle; unmapped: string[] } {
  const out = cloneJson(bundle);
  const unmapped = new Set<string>();
  const map = (ref: string): string => {
    const { id, version } = parseSkillRef(ref);
    if (!id.startsWith("custom:") || version === null) return ref;
    const n = numbers.get(ref);
    if (n === undefined) {
      unmapped.add(ref);
      return ref;
    }
    return `${skillIdHere(id, stepSkills)}@${n}`;
  };
  for (const s of out.definition.skills) s.skill = map(s.skill);
  for (const w of out.workflows) {
    eachStep(w.workflow.steps, ({ step }) => {
      if (step.kind === "do" && step.uses?.type === "skill") step.uses.skill = map(step.uses.skill);
      if (step.kind === "loop" && step.skill) step.skill = map(step.skill);
    });
  }
  return { bundle: out, unmapped: [...unmapped] };
}

export interface ImportMerge extends MergeResult<AgentBundle> {
  /** What was set back so no approval is looser than here (shown with the merge). */
  approvals: ApprovalReset[];
  /** Pinned skill references with no number here (see `rewriteSkillRefs`). */
  unmappedSkills: string[];
  /**
   * What the merged draft still changes against the live version that may widen what the agent
   * does (`classifyChange(live, merged).reasons`: tools, triggers, oversight, budgets…), for the
   * merge view to list. Nothing here is set back; the operator reviews it.
   */
  widenings: string[];
}

/**
 * An agent with a counterpart here: base = the version it was pulled at (`origin.versionId`, a
 * version here), theirs = the draft from the file, ours = the live version here. Settings changed
 * here meanwhile are kept; the same field changed on both sides is a conflict for the merge view
 * (`resolutions` settle them, by path). The result's approvals are then held to the live
 * version's. A draft is saved only when `clean`, `unmappedSkills` is empty and it validates.
 */
export function mergeForImport(input: {
  base: AgentBundle;
  draft: AgentBundle;
  live: AgentBundle;
  /** From `matchSkillVersions`, with the versions made here added. */
  skillNumbers: ReadonlyMap<string, number>;
  /** Whose step skills these were there, and the prefix here. */
  stepSkills: StepSkillRename;
  resolutions?: readonly Resolution[] | undefined;
}): ImportMerge {
  const theirs = rewriteSkillRefs(input.draft, input.skillNumbers, input.stepSkills);
  const merged = mergeBundles(input.base, input.live, theirs.bundle, input.resolutions ?? []);
  const clamped = clampApprovals(merged.bundle, input.live);
  return {
    ...merged,
    bundle: clamped.bundle,
    approvals: clamped.resets,
    unmappedSkills: theirs.unmapped,
    widenings: classifyChange(input.live, clamped.bundle).reasons,
  };
}

/** A new agent here: its draft renumbered, every step new, so approvals start on. */
export function prepareNewAgent(
  draft: AgentBundle,
  skillNumbers: ReadonlyMap<string, number>,
  stepSkills: StepSkillRename,
): { bundle: AgentBundle; approvals: ApprovalReset[]; unmappedSkills: string[] } {
  const r = rewriteSkillRefs(draft, skillNumbers, stepSkills);
  const clamped = clampApprovals(r.bundle, null);
  return { bundle: clamped.bundle, approvals: clamped.resets, unmappedSkills: r.unmapped };
}
