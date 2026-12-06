// Small agents for the agent-copy tests (not exported from the package), and the Sandbox's five AP
// agents as staging holds them (fixtures/agent-copy: made-up data, read from the Staging MCP).

import apInvoiceBooking from "../../../../fixtures/agent-copy/ap-invoice-booking.json";
import itemPricingAnalyst from "../../../../fixtures/agent-copy/item-pricing-analyst.json";
import masterItemManager from "../../../../fixtures/agent-copy/master-item-manager.json";
import nightlyBillCatchUp from "../../../../fixtures/agent-copy/nightly-bill-catch-up.json";
import sloan from "../../../../fixtures/agent-copy/sloan.json";
import vendorManager from "../../../../fixtures/agent-copy/vendor-manager.json";
import { type AgentBundle, AgentBundle as AgentBundleSchema } from "../schemas/agent";

/** A step as written, before the schema reads it. */
export type StepInput = Record<string, unknown>;

export interface SandboxAgent {
  agentId: string;
  slug: string;
  name: string;
  versionId: string;
  version: number;
  bundleHash: string;
  bundle: unknown;
}

/** The Sandbox's five AP agents and Sloan, as exported (the bundle as its version stores it). */
export const SANDBOX: Record<string, SandboxAgent> = {
  ap: apInvoiceBooking,
  analyst: itemPricingAnalyst,
  items: masterItemManager,
  vendors: vendorManager,
  nightly: nightlyBillCatchUp,
  sloan,
};

export const parsed = (a: SandboxAgent): AgentBundle => AgentBundleSchema.parse(a.bundle);

/** An agent with one enabled workflow `main` (manual trigger) holding `steps` and `outputs`. */
export function agent(
  opts: {
    steps?: StepInput[];
    outputs?: unknown[];
    triggers?: unknown[];
    platform?: boolean;
    workflows?: {
      slug: string;
      enabled?: boolean;
      steps: StepInput[];
      outputs?: unknown[];
      triggers?: unknown[];
    }[];
    mode?: "act" | "suggest_only";
  } = {},
): AgentBundle {
  const wf = (steps: StepInput[], outputs: unknown[] = [], triggers?: unknown[]) => ({
    schemaVersion: 5,
    triggers: triggers ?? [{ id: "t-manual", on: { type: "manual", input: { type: "object" } } }],
    outputs,
    steps,
  });
  const workflows = opts.workflows
    ? opts.workflows.map((w) => ({
        slug: w.slug,
        name: w.slug,
        enabled: w.enabled ?? true,
        workflow: wf(w.steps, w.outputs, w.triggers),
      }))
    : [
        {
          slug: "main",
          name: "Main",
          enabled: true,
          workflow: wf(opts.steps ?? [end("end")], opts.outputs, opts.triggers),
        },
      ];
  return AgentBundleSchema.parse({
    schemaVersion: 1,
    definition: {
      schemaVersion: 2,
      identity: { name: "Agent", role: "Works", mission: "Work" },
      kind: opts.platform ? "platform" : "functional",
      model: { id: "claude-sonnet-4-5" },
      instructions: "Work.",
      skills: [],
      permissions: { mode: opts.mode ?? "suggest_only" },
    },
    workflows,
  });
}

export const end = (id: string, outputs: string[] = []): StepInput => ({
  id,
  kind: "end",
  name: id,
  outputs,
});

export const handoff = (
  id: string,
  to: { agent: string; step: string; workflow?: string },
  input: Record<string, string> = {},
  wait = false,
): StepInput => ({
  id,
  kind: "handoff",
  name: id,
  to,
  input,
  ...(wait ? { wait: { after: "1 hour" } } : {}),
});

/** A Do step done by rules, taking `fields` in by name. */
export const take = (
  id: string,
  fields: string[] = [],
  extra: Record<string, unknown> = {},
): StepInput => ({
  id,
  kind: "do",
  name: id,
  doneBy: "rules",
  input: Object.fromEntries(fields.map((f) => [f, `{{trigger.${f}}}`])),
  ...extra,
});

/** A pass_on output passing `fields` on. */
export const passOn = (id: string, fields: string[]): unknown => ({
  id,
  name: id,
  kind: "pass_on",
  fields: fields.map((name) => ({ name, type: "text" })),
  passOn: { output: Object.fromEntries(fields.map((f) => [f, `{{steps.x.output.${f}}}`])) },
});

export const pickupTrigger = (id: string, from: string, workflow?: string): unknown => ({
  id,
  on: { type: "handoff", from: { agent: from, ...(workflow ? { workflow } : {}) } },
});
