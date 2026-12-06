// What an agent needs of the environment it is copied into (docs/environments-plan.md §6): the
// tools, built-in skills, connectors, packs, models and step kinds its bundle names. The release
// it was built on (the Worker's commit) is the exporter's to add. Pure: the source's tool specs
// and skill definitions are passed in.

import { isPlainObject } from "../json";
import { toolDataTouch } from "../process/data-use";
import type { AgentBundle } from "../schemas/agent";
import { parseSkillRef } from "../schemas/common";
import { type SkillDefinition, skillTools } from "../schemas/skill";
import type { ToolSpec } from "../schemas/tool";
import { mergedAction } from "../steps/catalog";
import { eachStep, stepModelActions, stepModelSkills } from "../steps/walk";

/** What a bundle needs, each list sorted and without repeats. */
export interface BundleNeeds {
  /** Tool and action ids: extra tools, Do actions, Loop reads, output actions, skills' tools. */
  tools: string[];
  /** Built-in skills (code), by id; `custom:` skills travel in the file instead. */
  skills: string[];
  connectors: string[];
  packs: string[];
  /** Model ids, wherever the bundle (or a skill it uses) picks one. */
  models: string[];
  stepKinds: string[];
}

export interface CopyNeedsContext {
  /** The source's tool specs by id: a tool's connector or pack is read from its spec. */
  tools?: Readonly<Record<string, Pick<ToolSpec, "id" | "source" | "connector" | "sideEffect">>>;
  /** The source's skill definitions, by ref (`custom:x@3`) or id: their tools, connectors, packs. */
  skills?: Readonly<Record<string, SkillDefinition>>;
  /** The source's connector ids, so a connector's read tool (no `connector`) counts as its. */
  connectors?: ReadonlySet<string>;
}

const CUSTOM = "custom:";

/** Every skill reference a bundle makes, as written (`docs.extract`, `custom:x@3`), once each. */
export function bundleSkillRefs(bundle: AgentBundle): string[] {
  const out = new Set<string>(bundle.definition.skills.map((s) => s.skill));
  for (const w of bundle.workflows) for (const ref of stepModelSkills(w.workflow)) out.add(ref);
  return [...out];
}

/** The `custom:` skill references among them: the ones whose versions travel in the file. */
export function customSkillRefs(bundle: AgentBundle): string[] {
  return bundleSkillRefs(bundle).filter((r) => r.startsWith(CUSTOM));
}

/** Browser script tools name their script in their input (`script`, on `site`). */
const SCRIPT_TOOLS = new Set(["browser.script.read", "browser.script.submit"]);

/**
 * The browser scripts a bundle runs, by site and slug, from the Do steps and outputs that use a
 * script tool with a fixed script name. A templated name can't be known here.
 */
export function bundleBrowserScripts(bundle: AgentBundle): { site: string; script: string }[] {
  const out = new Map<string, { site: string; script: string }>();
  const add = (input: unknown) => {
    if (!isPlainObject(input)) return;
    const { site, script } = input;
    if (typeof site !== "string" || typeof script !== "string") return;
    if (site.includes("{{") || script.includes("{{")) return;
    out.set(`${site}/${script}`, { site, script });
  };
  for (const w of bundle.workflows) {
    eachStep(w.workflow.steps, ({ step }) => {
      if (
        step.kind === "do" &&
        step.uses?.type === "action" &&
        SCRIPT_TOOLS.has(step.uses.action)
      ) {
        add(step.input);
      }
    });
    for (const o of w.workflow.outputs) {
      if (o.action && SCRIPT_TOOLS.has(o.action.action)) add(o.action.input);
    }
  }
  return [...out.values()];
}

/** Every `model: { id }` in a value, wherever it sits (the agent's, a skill's, a step's, a confer's). */
function modelIds(value: unknown, into: Set<string>): void {
  if (Array.isArray(value)) {
    for (const v of value) modelIds(v, into);
    return;
  }
  if (!isPlainObject(value)) return;
  for (const [k, v] of Object.entries(value)) {
    if (k === "model" && isPlainObject(v) && typeof v.id === "string" && v.id.length > 0) {
      into.add(v.id);
    }
    modelIds(v, into);
  }
}

const sorted = (s: Set<string>) => [...s].sort();

/** What one bundle needs (§6), read from the bundle and, where given, the source's registries. */
export function bundleNeeds(bundle: AgentBundle, ctx: CopyNeedsContext = {}): BundleNeeds {
  const tools = new Set<string>(bundle.definition.extraTools);
  const skills = new Set<string>();
  const connectors = new Set<string>();
  const packs = new Set<string>();
  const models = new Set<string>();
  const stepKinds = new Set<string>();

  modelIds(bundle, models);
  for (const w of bundle.workflows) {
    for (const id of stepModelActions(w.workflow)) tools.add(id);
    eachStep(w.workflow.steps, ({ step }) => {
      stepKinds.add(step.kind);
    });
  }
  for (const ref of bundleSkillRefs(bundle)) {
    const { id } = parseSkillRef(ref);
    if (!id.startsWith(CUSTOM)) skills.add(id);
    const def = ctx.skills?.[ref] ?? ctx.skills?.[id];
    if (!def) continue;
    for (const t of skillTools(def)) tools.add(t);
    for (const c of def.requiresConnectors) connectors.add(c);
    for (const p of def.requiresPacks) packs.add(p);
    modelIds(def, models);
  }
  for (const id of tools) {
    // A merged action (Email's `email.send`) resolves to a connector's tool when it runs.
    if (mergedAction(id)) continue;
    const spec = ctx.tools?.[id];
    if (!spec) continue;
    const touch = toolDataTouch(spec as ToolSpec, { connectors: ctx.connectors });
    if (touch.connector) connectors.add(touch.connector);
    if (touch.pack) packs.add(touch.pack);
  }
  return {
    tools: sorted(tools),
    skills: sorted(skills),
    connectors: sorted(connectors),
    packs: sorted(packs),
    models: sorted(models),
    stepKinds: sorted(stepKinds),
  };
}

/** Several bundles' needs together (what a file needs). */
export function combineNeeds(list: readonly BundleNeeds[]): BundleNeeds {
  const all = (k: keyof BundleNeeds) => [...new Set(list.flatMap((n) => n[k]))].sort();
  return {
    tools: all("tools"),
    skills: all("skills"),
    connectors: all("connectors"),
    packs: all("packs"),
    models: all("models"),
    stepKinds: all("stepKinds"),
  };
}
