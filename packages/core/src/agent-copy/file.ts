// The send-up file (docs/environments-plan.md §6): one JSON document an operator exports on one
// environment and imports on the other. It carries each agent's whole bundle with its hash and
// origin, the `custom:` skill versions and browser script versions they use, and what they need.

import { z } from "zod";
import { BrowserScriptDefinition } from "../browser/script";
import { bundleHash, hashJson } from "../canonical";
import { AgentStage } from "../lifecycle/stage";
import { AgentBundle } from "../schemas/agent";
import { parseSkillRef, Slug } from "../schemas/common";
import { SkillDefinition } from "../schemas/skill";
import { eachStep } from "../steps/walk";
import { TestCaseFields } from "../testbench/case";
import type { CopyRefusal } from "./checks";
import { bundleNeeds, type CopyNeedsContext, combineNeeds, customSkillRefs } from "./needs";
import { AgentOrigin } from "./origin";

/** The file format this code reads and writes. A file of any other format is refused. */
export const AGENT_COPY_FORMAT = 1;

const Hash = z.string().regex(/^[0-9a-f]{64}$/, "a sha-256 in hex");
const Names = z.array(z.string().min(1).max(200)).max(500);

/** What the agents need of the environment they go to (§6), and the release they were built on. */
export const CopyNeeds = z.strictObject({
  tools: Names,
  /** Built-in skills (code), by id. */
  skills: Names,
  connectors: Names,
  packs: Names,
  models: Names,
  // Plain strings, not the step kind enum: a kind this release doesn't know is named as a need.
  stepKinds: Names,
  /** The Worker's commit the source ran when it exported. */
  release: z.string().min(1).max(64),
});
export type CopyNeeds = z.infer<typeof CopyNeeds>;

const Level = z.enum(["auto", "approval", "off"]);

/** What the agent has outside its versions, that a pull gives its stand-in (§5). */
export const CopyAgentSetup = z.strictObject({
  /** The go-live stage (D4: a pull keeps it). */
  stage: AgentStage.nullable(),
  area: z.string().max(40).nullable().optional(),
  /** The shape of its grants: connector id to the ceiling it narrows to, never a connection. */
  grants: z
    .record(
      z.string().min(1).max(100),
      z.strictObject({
        verbs: z
          .strictObject({
            read: Level.optional(),
            create: Level.optional(),
            update: Level.optional(),
            delete: Level.optional(),
          })
          .optional(),
        tools: z.array(z.string().max(200)).max(500).optional(),
      }),
    )
    .optional(),
});
export type CopyAgentSetup = z.infer<typeof CopyAgentSetup>;

/** The client the agents came from, as far as a pull needs it (§5). */
export const CopyClient = z.strictObject({
  id: z.string().min(1).max(100),
  name: z.string().min(1).max(200),
  /** A client in HIPAA mode is never pulled. */
  hipaa: z.boolean().optional(),
  /** The approval matrix of its connections, by connector id: the verb's ceiling. */
  matrix: z
    .record(
      z.string(),
      z.strictObject({ read: Level, create: Level, update: Level, delete: Level }),
    )
    .optional(),
});
export type CopyClient = z.infer<typeof CopyClient>;

/** A test case a run made (E6) for one of the file's agents: input, fixtures, expected, matcher. */
export const CopyTestCase = TestCaseFields.extend({
  /** The agent's id where it was exported (`CopyAgentEntry.agentId`). */
  agentId: z.string().min(1).max(100),
  sourceRef: z.string().max(200).nullable().optional(),
});
export type CopyTestCase = z.infer<typeof CopyTestCase>;

/** One agent in the file: its bundle exactly as its version stores it. */
export const CopyAgentEntry = z.strictObject({
  /** The agent's id where it was exported. */
  agentId: z.string().min(1).max(100),
  /**
   * The template it was forked from, where it was exported (null: none). Its steps' own skills may
   * still be named for that template (`custom:step-<template id>-<step>`).
   */
  templateId: z.string().min(1).max(100).nullable(),
  slug: Slug,
  name: z.string().min(1).max(200),
  kind: z.enum(["template", "client"]),
  /** The version exported, where it was exported. */
  versionId: z.string().min(1).max(100),
  bundle: AgentBundle,
  bundleHash: Hash,
  /**
   * The agent it was pulled from on the other side, and the version pulled: that version is the
   * merge's base when it goes back (§5, "Lineage"). Null for an agent new where it was built.
   */
  // DECISION: the base version is `origin.versionId`, not a field of its own, so the two can't
  // disagree.
  origin: AgentOrigin.nullable(),
  /** Stage, area and grants (client agents; optional so older files still read). */
  setup: CopyAgentSetup.optional(),
});
export type CopyAgentEntry = z.infer<typeof CopyAgentEntry>;

/** One `custom:` skill version an agent in the file names (`custom:<slug>@<version>`). */
export const CopySkillVersion = z.strictObject({
  /** The skill id as bundles name it: `custom:<slug>`. */
  id: z.string().regex(/^custom:[a-z0-9]+(?:-[a-z0-9]+)*$/),
  /** Its number where it was exported; the import maps it to this environment's by hash. */
  version: z.number().int().min(1),
  definition: SkillDefinition,
  /** `hashJson(definition)`, as `skill_version.definition_hash` holds it. */
  hash: Hash,
});
export type CopySkillVersion = z.infer<typeof CopySkillVersion>;

/** One browser script version an agent in the file runs. */
export const CopyBrowserScriptVersion = z.strictObject({
  site: z.string().min(1).max(100),
  slug: z.string().min(1).max(100),
  version: z.number().int().min(1),
  definition: BrowserScriptDefinition,
  /** `hashJson(definition)`. */
  hash: Hash,
});
export type CopyBrowserScriptVersion = z.infer<typeof CopyBrowserScriptVersion>;

export const AgentCopyFile = z.strictObject({
  format: z.literal(AGENT_COPY_FORMAT),
  source: z.strictObject({
    /** Where it was exported: `staging`, `production` (as `AgentOrigin.environment`). */
    environment: z.string().min(1).max(40),
  }),
  /** The operator who exported it (their user id there). */
  exportedBy: z.string().min(1).max(100),
  agents: z.array(CopyAgentEntry).min(1).max(50),
  skills: z.array(CopySkillVersion).max(200),
  browserScripts: z.array(CopyBrowserScriptVersion).max(200),
  needs: CopyNeeds,
  /** The client the agents belong to (a client agent's group; optional so older files read). */
  client: CopyClient.optional(),
  /** Cases run-made on the agents (E6); optional so older files read. */
  testCases: z.array(CopyTestCase).max(500).optional(),
  /** The commit the exporting Worker ran (its `DEPLOYED_SHA`); optional so older files read. */
  sourceCommit: z
    .string()
    .regex(/^[0-9a-f]{7,40}$/)
    .optional(),
});
export type AgentCopyFile = z.infer<typeof AgentCopyFile>;

const refusal = (r: CopyRefusal) => r;

/**
 * Reads a file an operator brought (§6, "The import refuses"): an unknown format, a file or a
 * definition that fails core's schemas, a hash that doesn't match its bundle or definition, an
 * agent, skill version or browser script version named twice, a skill or script entry whose
 * definition is another's, an agent that uses an automation (they don't travel yet), or a
 * `custom:` skill version a bundle names that the file doesn't carry.
 *
 * Hashes cover the bundles and the definitions only, and catch a file edited by accident or
 * damaged on the way: anyone can recompute them, so they are no signature (the import is
 * operator-only and audited instead, §6). `needs` isn't hashed: an importer checks
 * `importNeeds(file)`, which recomputes it from the bundles, never `file.needs` alone.
 * The shared validator (`validateBundle`, with this environment's registries) is the importer's
 * to run after; this checks what needs nothing but the file.
 */
export async function readCopyFile(
  input: unknown,
): Promise<{ file: AgentCopyFile; refusals: [] } | { file: null; refusals: CopyRefusal[] }> {
  const format = (input as { format?: unknown } | null)?.format;
  if (format !== AGENT_COPY_FORMAT) {
    return {
      file: null,
      refusals: [
        refusal({
          code: "unknown_format",
          subject: String(format),
          message: `This file's format (${String(format)}) isn't one we read; we read format ${AGENT_COPY_FORMAT}.`,
        }),
      ],
    };
  }
  const parsed = AgentCopyFile.safeParse(input);
  if (!parsed.success) {
    return {
      file: null,
      refusals: parsed.error.issues.slice(0, 20).map((i) =>
        refusal({
          code: "invalid_file",
          subject: i.path.join("."),
          message: `${i.path.join(".") || "The file"}: ${i.message}`,
        }),
      ),
    };
  }
  const file = parsed.data;
  const refusals: CopyRefusal[] = [];
  // Hashes are over what was exported, before the schema's defaults (stored bundles carry them).
  const raw = input as { agents: { bundle: unknown }[]; skills: { definition: unknown }[] };
  const rawScripts = input as { browserScripts: { definition: unknown }[] };

  const slugs = new Set<string>();
  for (const [i, a] of file.agents.entries()) {
    if (slugs.has(a.slug)) {
      refusals.push({
        code: "duplicate_agent",
        agent: a.slug,
        message: `${a.name} is in the file twice.`,
      });
    }
    slugs.add(a.slug);
    if ((await bundleHash(raw.agents[i]?.bundle)) !== a.bundleHash) {
      refusals.push({
        code: "hash_mismatch",
        agent: a.slug,
        message: `${a.name}'s bundle doesn't match its hash: the file was edited or damaged after export.`,
      });
    }
  }
  const skillKeys = new Set<string>();
  for (const [i, s] of file.skills.entries()) {
    const key = `${s.id}@${s.version}`;
    if (skillKeys.has(key)) {
      refusals.push({
        code: "duplicate_skill",
        subject: key,
        message: `The skill ${key} is in the file twice.`,
      });
    }
    skillKeys.add(key);
    if (s.definition.id !== s.id) {
      refusals.push({
        code: "skill_id_mismatch",
        subject: key,
        message: `The skill ${key} carries the definition of ${s.definition.id}.`,
      });
    }
    if ((await hashJson(raw.skills[i]?.definition)) !== s.hash) {
      refusals.push({
        code: "hash_mismatch",
        subject: key,
        message: `The skill ${key} doesn't match its hash: the file was edited or damaged after export.`,
      });
    }
  }
  const scriptKeys = new Set<string>();
  for (const [i, s] of file.browserScripts.entries()) {
    const key = `${s.site}/${s.slug}@${s.version}`;
    if (scriptKeys.has(key)) {
      refusals.push({
        code: "duplicate_browser_script",
        subject: key,
        message: `The browser script ${key} is in the file twice.`,
      });
    }
    scriptKeys.add(key);
    if (s.definition.site !== s.site) {
      refusals.push({
        code: "browser_script_site_mismatch",
        subject: key,
        message: `The browser script ${key} carries a script for the site ${s.definition.site}.`,
      });
    }
    if ((await hashJson(rawScripts.browserScripts[i]?.definition)) !== s.hash) {
      refusals.push({
        code: "hash_mismatch",
        subject: key,
        message: `The browser script ${key} doesn't match its hash: the file was edited or damaged after export.`,
      });
    }
  }
  const carried = new Set(file.skills.map((s) => `${s.id}@${s.version}`));
  const carriedIds = new Set(file.skills.map((s) => s.id));
  for (const a of file.agents) {
    // DECISION: automations don't travel yet (their versions aren't in the file), so an agent
    // that uses one is refused rather than landing with a pin nothing here may hold.
    for (const w of a.bundle.workflows) {
      eachStep(w.workflow.steps, ({ step }) => {
        if (step.kind !== "do" || step.uses?.type !== "automation") return;
        refusals.push({
          code: "automation_not_supported",
          agent: a.slug,
          workflow: w.slug,
          at: step.id,
          subject: step.uses.automation,
          message: `${a.name} uses the automation ${step.uses.automation}; automations can't be copied yet.`,
        });
      });
    }
    for (const ref of customSkillRefs(a.bundle)) {
      const { id, version } = parseSkillRef(ref);
      const has = version === null ? carriedIds.has(id) : carried.has(`${id}@${version}`);
      if (!has) {
        refusals.push({
          code: "skill_missing_from_file",
          agent: a.slug,
          subject: ref,
          message: `${a.name} uses the skill ${ref}, which the file doesn't carry.`,
        });
      }
    }
  }
  return refusals.length > 0 ? { file: null, refusals } : { file, refusals: [] };
}

/**
 * What a file's agents need, for the import to check (`checkNeeds`): what the file says
 * (`file.needs`, not hashed) together with what its bundles and skill versions say, recomputed
 * here. `ctx.tools` and `ctx.connectors` are this environment's, so a tool known here adds its
 * connector or pack; one unknown here is a need `checkNeeds` names anyway.
 */
export function importNeeds(
  file: AgentCopyFile,
  ctx: Pick<CopyNeedsContext, "tools" | "connectors"> = {},
): CopyNeeds {
  const skills = Object.fromEntries(file.skills.map((s) => [`${s.id}@${s.version}`, s.definition]));
  const recomputed = combineNeeds(
    file.agents.map((a) => bundleNeeds(a.bundle, { ...ctx, skills })),
  );
  const union = (k: keyof typeof recomputed) =>
    [...new Set([...file.needs[k], ...recomputed[k]])].sort();
  return {
    tools: union("tools"),
    skills: union("skills"),
    connectors: union("connectors"),
    packs: union("packs"),
    models: union("models"),
    stepKinds: union("stepKinds"),
    release: file.needs.release,
  };
}
