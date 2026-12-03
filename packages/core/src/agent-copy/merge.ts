// Where an imported agent lands (docs/environments-plan.md §6): an agent with a counterpart here
// is merged three ways (base = the version pulled, theirs = the draft from the other side, ours =
// the live version here), so settings changed here meanwhile are kept; a new agent comes in as it
// is. Either way its `custom:` skill references are renumbered to this environment's versions (and
// a step's own skill renamed for the agent here), and no approval comes in looser than here.

import { type MergeResult, mergeBundles, type Resolution } from "../bundle/merge";
import { hashJson } from "../canonical";
import { cloneJson } from "../json";
import type { AgentBundle } from "../schemas/agent";
import { parseSkillRef } from "../schemas/common";
import { eachStep } from "../steps/walk";
import { type ApprovalReset, clampApprovals } from "./checks";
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
  /^custom:step-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-(?<step>[a-z0-9-]+)$/;

/**
 * A skill id as it is named here: a step's skill renamed for the agent here (`stepSkillPrefix`,
 * `agentStepSkillPrefix(<agent id here>)`, e.g. `step-01a2…-`); any other id as it is.
 */
export function skillIdHere(id: string, stepSkillPrefix: string): string {
  const step = STEP_SKILL.exec(id)?.groups?.step;
  return step === undefined ? id : `custom:${stepSkillPrefix}${step}`;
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
  stepSkillPrefix: string;
}): Promise<{
  numbers: Map<string, number>;
  create: { from: string; skill: CopySkillVersion }[];
}> {
  const named = new Set(customSkillRefs(input.bundle));
  const numbers = new Map<string, number>();
  const create: { from: string; skill: CopySkillVersion }[] = [];
  for (const s of input.skills) {
    const from = `${s.id}@${s.version}`;
    if (!named.has(from) && !named.has(s.id)) continue;
    const id = skillIdHere(s.id, input.stepSkillPrefix);
    const definition = id === s.id ? s.definition : { ...s.definition, id };
    const hash = id === s.id ? s.hash : await hashJson(definition);
    const same = input.here
      .filter((h) => h.id === id && h.hash === hash)
      .sort((a, b) => b.version - a.version)[0];
    if (same) numbers.set(from, same.version);
    else create.push({ from, skill: { ...s, id, definition, hash } });
  }
  return { numbers, create };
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
  stepSkillPrefix: string,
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
    return `${skillIdHere(id, stepSkillPrefix)}@${n}`;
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
  /** `agentStepSkillPrefix(<agent id here>)`. */
  stepSkillPrefix: string;
  resolutions?: readonly Resolution[] | undefined;
}): ImportMerge {
  const theirs = rewriteSkillRefs(input.draft, input.skillNumbers, input.stepSkillPrefix);
  const merged = mergeBundles(input.base, input.live, theirs.bundle, input.resolutions ?? []);
  const clamped = clampApprovals(merged.bundle, input.live);
  return {
    ...merged,
    bundle: clamped.bundle,
    approvals: clamped.resets,
    unmappedSkills: theirs.unmapped,
  };
}

/** A new agent here: its draft renumbered, every step new, so approvals start on. */
export function prepareNewAgent(
  draft: AgentBundle,
  skillNumbers: ReadonlyMap<string, number>,
  stepSkillPrefix: string,
): { bundle: AgentBundle; approvals: ApprovalReset[]; unmappedSkills: string[] } {
  const r = rewriteSkillRefs(draft, skillNumbers, stepSkillPrefix);
  const clamped = clampApprovals(r.bundle, null);
  return { bundle: clamped.bundle, approvals: clamped.resets, unmappedSkills: r.unmapped };
}
