// What every step form is given and returns (stream B's contract between its parts: the Do form,
// the Checks and Match sections, the End card, the workflow outputs, the Data tab). A form edits one
// step by handing the next one back; it never reaches into the workflow, which the host owns.

import type { People } from "../people";
import type { BuilderIssue } from "./issues";
import type { UsesContext } from "./options";
import type { AgentModels } from "./runsOn";
import type { SuggestFn } from "./suggest";
import type { Field, Step, Workflow } from "./types";

/** One of the client's other agents, as a Hand off picks it. */
export interface HandoffChoice {
  slug: string;
  name: string;
  /** Its live workflow's top-level steps (where a hand-off can start). */
  steps?: readonly { id: string; name: string }[] | undefined;
  /** Its live workflow's declared outputs' fields (what a waiting hand-off hands on). */
  outputs?: readonly Field[] | undefined;
}

/** What a form reads about the workflow it is in and what the step may use. */
export interface StepFormEnv {
  workflow: Workflow;
  uses: UsesContext;
  /** The fields the workflow's trigger hands on, for the Input picker (`trigger.<field>`). */
  trigger: readonly Field[];
  /** Who a step asks or tells: the client's team, or the roles for a template. */
  people: People;
  /** Asks Suggest; the host owns the agent and the route. */
  suggest: SuggestFn;
  /** The models a step may run on, as `{ id, label }`. */
  models: readonly { id: string; label: string }[];
  /** The agent's own model and its per-skill models: what an AI step runs on when it sets none. */
  agentModels?: AgentModels | null | undefined;
  /** The client's other agents a Hand off may go to: slug, name, top-level steps, outputs' fields. */
  agents?: readonly HandoffChoice[] | undefined;
  /** Save as skill; absent where the host can't save one. */
  saveAsSkill?: SaveAsSkill | undefined;
  /**
   * Whether the person has changed this step on this page (or added it). Until they have, the
   * Input box offers the input it works out rather than writing it into the step: opening a stored
   * step changes nothing (staging, 2026-11-28). Absent: every step counts as changed.
   */
  edited?: ((stepId: string) => boolean) | undefined;
}

/** Save as skill (stream F): a Do step's rules or AI, named, in the library; the step then uses it. */
export interface SaveAsSkillRequest {
  step: Step;
  name: string;
  description: string;
  scope: "client" | "shared";
}
export interface SaveAsSkill {
  /** Where the skill may go: a client agent's own client, or every client; a template: shared only. */
  scopes: readonly ("client" | "shared")[];
  /** The step as it is now (it uses the skill). Rejects with the reason in plain words. */
  run(request: SaveAsSkillRequest): Promise<Step>;
}

export interface StepFormProps<S extends Step = Step> {
  step: S;
  env: StepFormEnv;
  /** Issues about this step, in plain words, to show beside what they are about. */
  issues: readonly BuilderIssue[];
  /** The step as it should now be. One undo per typing run is the host's. */
  onChange(next: S): void;
}
