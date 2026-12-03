// A pulled agent on staging (docs/environments-plan.md §5): what is swapped in its bundle so it
// can run in the stand-in client with nothing of production's reaching a real person or tool, and
// how the send-up takes the swapped fields back from the base so they never go up as changes.
// Pure; the pull (apps/api) does the rest (connections, personas, contacts) in rows.

import type { BrowserScriptDefinition } from "../browser/script";
import { isUuid } from "../ids";
import { cloneJson } from "../json";
import type { AgentBundle } from "../schemas/agent";

/** The domain a stand-in's intake and addresses use: never a real one. */
export const STAND_IN_DOMAIN = "example.com";

/** What a pull changed in a bundle, in words, for the answer and the audit row. */
export interface StandInSwaps {
  schedulesOff: number;
  emailIntake: boolean;
  approver: boolean;
}

/** The email intake a stand-in takes in place of `intake`: made-up senders only. */
const intakeFor = (intake: AgentBundle["definition"]["emailIntake"]) => {
  if (intake?.mode === "domain") return { mode: "domain" as const, domain: STAND_IN_DOMAIN };
  if (intake?.mode === "list") {
    return { mode: "list" as const, senders: [`people@${STAND_IN_DOMAIN}`] };
  }
  return intake;
};

/** The default approver a stand-in keeps: a role stays, a user's id (a real person) is cleared. */
const approverFor = (approver: string | undefined) =>
  approver !== undefined && isUuid(approver) ? undefined : approver;

/**
 * The bundle as the stand-in holds it: scheduled triggers switched off in place (never removed:
 * flow stays as production's), a sender list or domain made up, a user-id approver cleared.
 * Everything else, approvals included, stays as it is.
 */
export function standInBundle(bundle: AgentBundle): { bundle: AgentBundle; swaps: StandInSwaps } {
  const out = cloneJson(bundle);
  const swaps: StandInSwaps = { schedulesOff: 0, emailIntake: false, approver: false };
  for (const w of out.workflows) {
    for (const t of w.workflow.triggers) {
      if (t.on.type === "schedule" && t.on.off !== true) {
        t.on.off = true;
        swaps.schedulesOff++;
      }
    }
  }
  const intake = intakeFor(out.definition.emailIntake);
  if (JSON.stringify(intake) !== JSON.stringify(out.definition.emailIntake)) {
    out.definition.emailIntake = intake as typeof out.definition.emailIntake;
    swaps.emailIntake = true;
  }
  const { approver } = out.definition.permissions;
  if (approverFor(approver) !== approver) {
    delete out.definition.permissions.approver;
    swaps.approver = true;
  }
  return { bundle: out, swaps };
}

/**
 * The send-up's draft with each swapped field as the base (production's version, the one pulled)
 * has it, so what the pull swapped never goes up as a change (a default approver removed on
 * staging looks the same as the swap, so it comes back from the base too): a scheduled trigger the draft still
 * has takes the base's, by id (its timing is production's setting, §2); the email intake and the
 * default approver take the base's when the draft still holds exactly the swapped value. A field
 * the operator changed on staging goes up as theirs.
 */
export function withBaseSwaps(draft: AgentBundle, base: AgentBundle): AgentBundle {
  const out = cloneJson(draft);
  for (const w of out.workflows) {
    const was = base.workflows.find((b) => b.slug === w.slug)?.workflow.triggers ?? [];
    w.workflow.triggers = w.workflow.triggers.map((t) => {
      const b = was.find((x) => x.id === t.id);
      return b && b.on.type === "schedule" && t.on.type === "schedule" ? cloneJson(b) : t;
    }) as typeof w.workflow.triggers;
  }
  const swapped = standInBundle(base).bundle.definition;
  if (
    JSON.stringify(draft.definition.emailIntake) === JSON.stringify(swapped.emailIntake) &&
    JSON.stringify(base.definition.emailIntake) !== JSON.stringify(swapped.emailIntake)
  ) {
    if (base.definition.emailIntake)
      out.definition.emailIntake = cloneJson(base.definition.emailIntake);
  }
  if (
    draft.definition.permissions.approver === swapped.permissions.approver &&
    base.definition.permissions.approver !== swapped.permissions.approver &&
    base.definition.permissions.approver !== undefined
  ) {
    out.definition.permissions.approver = base.definition.permissions.approver;
  }
  return out;
}

/**
 * A browser script as a stand-in keeps it: the text a recording typed and each input's example
 * replaced by a placeholder (they may be a real person's or company's), so nothing real comes down.
 */
export function standInScript(def: BrowserScriptDefinition): BrowserScriptDefinition {
  const out = cloneJson(def);
  for (const s of out.steps) {
    if (s.op === "fill" && "text" in s.value) s.value = { text: "example" };
  }
  for (const i of out.inputs) if (i.example !== undefined) i.example = "example";
  return out;
}
