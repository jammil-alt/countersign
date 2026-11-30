// "Get it live": one setup list per client agent (docs/agent-setup-plan.md §2, §3, AS1). The
// back office reads it on the agent's page; the client's side (AS5) reads the same items. Each
// item says what is needed and why, whose it is (ours, the client's, or the platform's), what
// waits on it (publishing, the trial, going live), where it stands and where it is fixed. Pure:
// apps/api gathers the facts (the publish check, the activation check, the setup checklist, the
// connections and their gaps, the test runs, the template, the triggers) and this file turns them
// into items, so the four readiness views the agent page had can't disagree again.

import { z } from "zod";
import { AgentStage } from "../lifecycle/stage";
import type { OwnerArea } from "../owners/areas";
import type { AgentBundle } from "../schemas/agent";
import type { Step } from "../steps/schema";
import { eachStep } from "../steps/walk";
import { SetupRowView, type SetupView } from "./view";

export const SETUP_LIST_SIDES = ["ours", "client", "auto"] as const;
export const SetupListSide = z.enum(SETUP_LIST_SIDES);
export type SetupListSide = z.infer<typeof SetupListSide>;

export const SETUP_LIST_HOLDS = ["publish", "trial", "live"] as const;
export const SetupListHolds = z.enum(SETUP_LIST_HOLDS);
export type SetupListHolds = z.infer<typeof SetupListHolds>;

// DECISION: `pack` joins the plan's kinds (§3.1): "a pack not switched on" becomes an item (§3.2,
// "Also holding"), and it is ours to switch on.
export const SETUP_LIST_KINDS = [
  "copy",
  "area",
  "link",
  "pack",
  "current",
  "checks",
  "test",
  "connect",
  "account",
  "seat",
  "senders",
  "inbound",
  "consent",
  "question",
  "try",
  "scope",
] as const;
export const SetupListKind = z.enum(SETUP_LIST_KINDS);
export type SetupListKind = z.infer<typeof SetupListKind>;

export const SETUP_LIST_STATES = ["todo", "waiting", "done", "not_needed"] as const;
export const SetupListStateIs = z.enum(SETUP_LIST_STATES);
export type SetupListStateIs = z.infer<typeof SetupListStateIs>;

/** How a done item was done: on the item, in a chat with Sloan, from our call, by the platform. */
export const SetupListHow = z.enum(["item", "sloan", "call", "auto"]);
export type SetupListHow = z.infer<typeof SetupListHow>;

export const SetupListState = z.object({
  is: SetupListStateIs,
  /** Who did it, or who it waits on, by name. */
  who: z.string().nullable(),
  /** Which side did it. */
  by: z.enum(["client", "operator", "platform"]).nullable(),
  at: z.string().nullable(),
  how: SetupListHow.nullable(),
  /** `waiting`: on whom, and since when (null when not known). */
  waitingOn: z.string().nullable(),
  since: z.string().nullable(),
});
export type SetupListState = z.infer<typeof SetupListState>;

/** The places in the back office an item is fixed in; the web app maps each to its address. */
export const SETUP_LIST_PLACES = [
  "area",
  "access",
  "people",
  "workflow",
  "try",
  "versions",
  "connections",
  "packs",
] as const;
export const SetupListPlace = z.enum(SETUP_LIST_PLACES);
export type SetupListPlace = z.infer<typeof SetupListPlace>;

/** Where an item is fixed: a place (with the workflow it is about), another item, or in place. */
export const SetupListFix = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("link"),
    to: SetupListPlace,
    workflow: z.string().nullable(),
    label: z.string(),
  }),
  z.object({ kind: z.literal("item"), item: z.string(), label: z.string() }),
  /**
   * `record`: the setup checklist's own answer, recorded for the client (who did it is kept).
   * `test` (AS4): a test run of the listed version on the client's data, started in place.
   */
  z.object({ kind: z.literal("action"), action: z.enum(["record", "test"]), label: z.string() }),
  /** A run to open: the test run that passed, failed or is going. */
  z.object({ kind: z.literal("run"), runId: z.string(), label: z.string() }),
]);
export type SetupListFix = z.infer<typeof SetupListFix>;

/** One line under an item: a tool and where it stands, or one problem of the steps. */
export const SetupListLine = z.object({
  /** "QuickBooks", "Reply to the employee (step 8)". */
  label: z.string(),
  words: z.string(),
  done: z.boolean(),
  fix: SetupListFix.nullable(),
});
export type SetupListLine = z.infer<typeof SetupListLine>;

/**
 * Item 6, "Tested on <client>'s data" (AS4): `tested` when a passing test run of the listed version
 * exists; `changed` when only an earlier version passed (a newer version came after it).
 */
export const SetupListTest = z.object({
  is: z.enum(["tested", "going", "failed", "changed", "untested"]),
  version: z.number().int().nullable(),
  /** The run it is about: the one that passed, is going or failed last. */
  runId: z.string().nullable(),
  at: z.string().nullable(),
});
export type SetupListTest = z.infer<typeof SetupListTest>;

export const SetupListItem = z.object({
  /** Stable across versions, so progress survives a new version. */
  id: z.string(),
  side: SetupListSide,
  /** What waits on it; null: nothing (it is done, or it is only shown). */
  holds: SetupListHolds.nullable(),
  /**
   * AS5: what it holds until it is done, whatever its state now: the group the client's list
   * shows it in ("Before the trial", "Before going live", "Optional"). Null: it never holds.
   */
  before: SetupListHolds.nullable(),
  kind: SetupListKind,
  words: z.object({ what: z.string(), why: z.string() }),
  state: SetupListState,
  fix: SetupListFix.nullable(),
  lines: z.array(SetupListLine),
  /** A `question` from the setup checklist: its row, so it can be recorded in place. */
  setup: SetupRowView.nullable(),
  /** The `test` item only: where the listed version's test stands, for its pill. */
  test: SetupListTest.optional(),
});
export type SetupListItem = z.infer<typeof SetupListItem>;

export const SetupListSummary = z.object({
  /** Items that count (not `not_needed`), and how many of them are done. */
  done: z.number().int(),
  total: z.number().int(),
  /** What still holds the trial (publishing holds it too), by side. */
  trial: z.object({ ours: z.number().int(), client: z.number().int() }),
  /** Ours that hold publishing. */
  publish: z.number().int(),
  /** "4 of 11 done." */
  doneWords: z.string(),
  /** "The trial waits on 3 of ours and 4 of Hartley's." Empty when nothing holds it. */
  holdWords: z.string(),
});
export type SetupListSummary = z.infer<typeof SetupListSummary>;

export const AgentSetupList = z.object({
  agentId: z.string(),
  clientName: z.string(),
  stage: AgentStage.nullable(),
  /** The version the list reads: the latest (the draft going live), else the live one. */
  version: z.object({ id: z.string(), number: z.number().int(), status: z.string() }).nullable(),
  items: z.array(SetupListItem),
  summary: SetupListSummary,
});
export type AgentSetupList = z.infer<typeof AgentSetupList>;

// ── Naming steps ────────────────────────────────────────────────────────────────────────────

/** Where a step sits: its name and number in its workflow, and the workflow's name. */
export interface StepPlace {
  name: string;
  /** 1-based, in reading order (steps inside a Fork or a loop count where they sit). */
  n: number | null;
  workflow: string;
  workflowName: string;
  /** What it is: a step, a path of a Fork, a trigger, an output. */
  what: "step" | "path" | "trigger" | "output";
}

/**
 * Every step, path, trigger and output of a bundle's v5 workflows by id, with its name and place,
 * so a problem says "Reply to the employee (step 8)" and never an id.
 */
export function stepPlaces(bundle: Pick<AgentBundle, "workflows">): Map<string, StepPlace> {
  const out = new Map<string, StepPlace>();
  for (const w of bundle.workflows) {
    const wf = w.workflow as {
      schemaVersion?: unknown;
      steps?: Step[];
      triggers?: { id: string }[];
      outputs?: { id: string; name: string }[];
    };
    if (wf.schemaVersion !== 5 || !Array.isArray(wf.steps)) continue;
    const at = { workflow: w.slug, workflowName: w.name };
    for (const t of wf.triggers ?? []) {
      out.set(t.id, { ...at, name: "What starts it", n: null, what: "trigger" });
    }
    for (const o of wf.outputs ?? []) {
      out.set(o.id, { ...at, name: o.name.trim() || "An output", n: null, what: "output" });
    }
    let n = 0;
    eachStep(wf.steps, ({ step }) => {
      n += 1;
      out.set(step.id, { ...at, name: step.name.trim(), n, what: "step" });
      if (step.kind === "fork") {
        for (const p of step.paths) {
          out.set(p.id, { ...at, name: p.name.trim() || "A path", n: null, what: "path" });
        }
        out.set(step.otherwise.id, { ...at, name: "Otherwise", n: null, what: "path" });
      }
    });
  }
  return out;
}

/** "Reply to the employee (step 8)", "Otherwise (a path in Receipts)". */
export function placeLabel(place: StepPlace, manyWorkflows: boolean): string {
  const where = manyWorkflows ? ` in ${place.workflowName}` : "";
  if (place.what === "step") {
    const name = place.name || "A step with no name";
    return place.n !== null ? `${name} (step ${place.n}${where})` : name;
  }
  if (place.what === "path") return `${place.name} (a path${where})`;
  return manyWorkflows ? `${place.name} (${place.workflowName})` : place.name;
}

const ID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * A problem's words with every id it names said by name: known ids and references (`names`:
 * a step id, a step's own skill reference) become their names; any id left is "a step".
 */
export function withoutIds(message: string, names: ReadonlyMap<string, string>): string {
  let out = message;
  // Longest first, so a reference that holds an id is replaced whole.
  for (const key of [...names.keys()].sort((a, b) => b.length - a.length)) {
    if (key.length < 3 || !out.includes(key)) continue;
    out = out.split(key).join(`"${names.get(key)}"`);
  }
  out = out.replace(/\b(custom|shared|pack):[a-z0-9][a-z0-9_.-]*@\d+/gi, "one of its skills");
  out = out.replace(ID_RE, "a step");
  return out.replace(/^Step a step:\s*/i, "").replace(/^step a step:\s*/i, "");
}

// ── The facts and the items ─────────────────────────────────────────────────────────────────

/** A tool the version needs, and where it stands at the client. */
export interface ToolFact {
  connector: string;
  /** "QuickBooks Online". */
  name: string;
  /** The connection the agent is linked to, if any. */
  linked: { account: string | null; usable: boolean; status: string } | null;
  /** Connected connections of this kind at the client (the ones a link could pick). */
  connected: number;
  /** Any connection of this kind at the client, connected or not. */
  any: number;
  /** What the agent still needs there, in words: ours (a grant) or the client's (allow a row). */
  gaps: { fixBy: "client" | "mezonas"; words: string }[];
  /** The setup checklist's connect item for this tool, when it has one: its id and words. */
  checklist: { id: string; label: string } | null;
  /** The account the linked connection signed in to, and whether the client said it is theirs. */
  account: {
    name: string;
    confirmed: { byName: string | null; at: string } | null;
  } | null;
  /** Who in the client was asked to connect it, and when. */
  askedOf: { name: string; at: string } | null;
  /**
   * AS7: a tool a client user connects for their own account (Gmail); any other only an admin
   * connects, so only an admin may be sent it.
   */
  personal?: boolean;
}

export interface SeatFact {
  role: string;
  label: string;
  required: boolean;
  /** AS5: what the seat does (signs, answers, is told, is reached); absent reads as reached. */
  kind?: "signs" | "answers" | "told" | "reached";
  /** AS5: the seat's own description from the version, for the client's "why". */
  description?: string | null;
  /** Who sits in it, by name. */
  who: string[];
}

export interface SendersFact {
  /** `<workflow>.<trigger id>`. */
  id: string;
  workflow: string;
  workflowName: string;
  /** "employees", "people tagged cardholder", "client admins". */
  who: string[];
  /** People in the client's directory and team the filter matches. */
  matches: number;
  /**
   * AS5: what the client can mark someone with so the filter takes them (its first tag, else its
   * first relationship); null when the filter names neither (named people or members only).
   */
  marks?: { tag: string } | { relationship: string } | null;
  /** AS5: the names of the first few people it matches. */
  people?: string[];
}

export interface InboundFact {
  channel: "email" | "sms" | "whatsapp";
  /** The address or number work comes in at; null when there is none yet. */
  address: string | null;
  /** `yes`: it exists; `at_start`: it is made when the trial starts; `no`: none can be made yet. */
  ready: "yes" | "at_start" | "no";
  /**
   * AS5: the first message from one of the client's people that arrived there since the item was
   * asked; null while none has (absent: not read).
   */
  received?: { at: string; fromName: string | null } | null;
}

/** AS5: the client's tries from See it work (Try it on a real one). */
export interface TriesFact {
  count: number;
  max: number;
  /** The newest try. */
  last: { title: string; at: string; byName: string | null } | null;
}

export interface CheckProblem {
  /** "Reply to the employee (step 8)", or null for one about the whole agent. */
  where: string | null;
  words: string;
  workflow: string | null;
  /** The validator's code. */
  code: string;
}

export interface AgentSetupFacts {
  clientName: string;
  agentName: string;
  /** The first workflow, where Try it and the builder open. */
  firstWorkflow: string | null;
  copy: {
    template: string | null;
    templateVersion: number | null;
    at: string | null;
    byName: string | null;
  };
  area: { area: OwnerArea; how: "set" | "declared" | "packs" | "default"; name: string };
  tools: ToolFact[];
  /** Packs its skills need that the client doesn't have on, by name. */
  packsOff: string[];
  /** The template's newer version, for a copy of one; null for an agent built for the client. */
  current: {
    template: string;
    linked: boolean;
    behind: number;
    templateVersion: number | null;
    releaseNote: string | null;
  } | null;
  checks: { steps: number; problems: CheckProblem[] };
  test: {
    version: number | null;
    passed: { runId: string; at: string } | null;
    going: { runId: string } | null;
    failed: { runId: string } | null;
    /** A passing test of an earlier version: it changed since its test. */
    earlier: boolean;
  };
  seats: SeatFact[];
  senders: SendersFact[];
  inbound: InboundFact[];
  /** The setup checklist with the client's progress; null when the version carries none. */
  setup: SetupView | null;
  /** The scope the client admin signs; null when nothing is to sign yet (no version). */
  scope: { version: number; signed: { byName: string | null; at: string; version: number } | null };
  /** AS5: the client's tries; absent: no try item. */
  tries?: TriesFact;
  /**
   * AS6: the items last answered from a chat with Sloan (`stage_state.setupChosen`), by item id:
   * a done item of the client's with one reads "chosen in a chat with Sloan".
   */
  chosen?: Readonly<Record<string, { byName: string | null; at: string }>>;
  /** AS7: the client's items sent to a colleague, by item id. */
  sent?: Readonly<Record<string, SentFact>>;
}

/** AS7: an item sent to a colleague: to whom (their user id and name) and when. */
export interface SentFact {
  userId: string;
  name: string;
  at: string;
  /** Who sent it, by name. */
  byName: string | null;
}

/** An item as a builder makes it: `before` defaults to what it holds (set where it differs). */
type Draft = Omit<SetupListItem, "before"> & { before?: SetupListHolds | null };

const state = (is: SetupListStateIs, rest: Partial<SetupListState> = {}): SetupListState => ({
  is,
  who: null,
  by: null,
  at: null,
  how: null,
  waitingOn: null,
  since: null,
  ...rest,
});

const link = (to: SetupListPlace, label: string, workflow: string | null = null): SetupListFix => ({
  kind: "link",
  to,
  workflow,
  label,
});

/** The client's possessive: "Hartley Millwork's". */
export function clientPossessive(name: string): string {
  const n = name.trim() || "The client";
  return n.endsWith("s") ? `${n}'` : `${n}'s`;
}

/** A client's item not done: waiting on the person asked, else on the client. */
function waitingFor(facts: AgentSetupFacts, asked?: { name: string; at: string } | null) {
  return state("waiting", {
    waitingOn: asked?.name ?? facts.clientName,
    since: asked?.at ?? null,
  });
}

function ours(facts: AgentSetupFacts): Draft[] {
  const items: Draft[] = [];
  const wf = facts.firstWorkflow;

  // 1. Copied from the template (or built for the client).
  items.push({
    id: "copy",
    side: "auto",
    holds: null,
    kind: "copy",
    words: facts.copy.template
      ? {
          what: `Copied into ${facts.clientName}`,
          why: `From ${facts.copy.template}${facts.copy.templateVersion !== null ? ` v${facts.copy.templateVersion}` : ""}. Its own copy: the template doesn't change.`,
        }
      : {
          what: `Built for ${facts.clientName}`,
          why: "Made for this client, not copied from a template.",
        },
    state: state("done", {
      who: facts.copy.byName,
      by: "operator",
      at: facts.copy.at,
      how: "item",
    }),
    fix: null,
    lines: [],
    setup: null,
  });

  // 2. The business area: never left to fall to General.
  const general = facts.area.how === "default";
  items.push({
    id: "area",
    side: "ours",
    holds: general ? "trial" : null,
    kind: "area",
    words: {
      what: general ? "Business area" : `Business area: ${facts.area.name}`,
      why: general
        ? "Nothing sets its area yet, so it would fall to General. Pick the area whose owner watches its runs."
        : facts.area.how === "set"
          ? "Set by us. Its area's owner watches its runs."
          : facts.area.how === "declared"
            ? "From the template. Its area's owner watches its runs."
            : "From the skills it uses. Its area's owner watches its runs.",
    },
    state: general
      ? state("todo")
      : state("done", {
          by: facts.area.how === "set" ? "operator" : "platform",
          how: facts.area.how === "set" ? "item" : "auto",
        }),
    fix: link("area", general ? "Set the area" : "Change"),
    lines: [],
    setup: null,
  });

  // 3. Each tool linked to the client's connection.
  if (facts.tools.length > 0) {
    const lines: SetupListLine[] = facts.tools.map((t) => {
      if (t.linked?.usable) {
        const grant = t.gaps.filter((g) => g.fixBy === "mezonas");
        return {
          label: t.name,
          words:
            grant.length > 0
              ? `${t.linked.account ?? "Linked"}: ${grant.map((g) => g.words).join("; ")}`
              : `${t.linked.account ?? "Linked"} · connected`,
          done: grant.length === 0,
          fix: grant.length > 0 ? link("access", "Open its access") : null,
        };
      }
      if (t.connected > 0) {
        return {
          label: t.name,
          words: t.linked
            ? `Linked to a connection that is ${t.linked.status}: pick the connected one`
            : t.connected === 1
              ? "Connected but not linked: link it"
              : `${t.connected} accounts are connected: pick which one it uses`,
          done: false,
          fix: link("access", t.connected === 1 ? "Link it" : "Pick one"),
        };
      }
      return {
        label: t.name,
        words: `Not connected yet: ${clientPossessive(facts.clientName)} to connect`,
        done: false,
        fix: { kind: "item", item: connectId(t), label: "See their item" },
      };
    });
    const open = lines.filter((l) => !l.done);
    const oursOpen = open.filter((l) => l.fix?.kind === "link");
    items.push({
      id: "link",
      side: "ours",
      holds: open.length > 0 ? "trial" : null,
      kind: "link",
      words: {
        what: "Tools it works in",
        why:
          oursOpen.length > 0
            ? "Each tool it needs is linked to one of the client's connections."
            : open.length > 0
              ? "Linked as each tool is connected on the client's side."
              : "Each tool it needs is linked to the client's own connection.",
      },
      state:
        oursOpen.length > 0
          ? state("todo")
          : open.length > 0
            ? waitingFor(facts)
            : state("done", { by: "platform", how: "auto" }),
      fix: null,
      lines,
      setup: null,
    });
  }

  // A pack its skills need, not switched on for the client.
  for (const pack of facts.packsOff) {
    items.push({
      id: `pack-${pack}`.toLowerCase().replace(/[^a-z0-9_.-]+/g, "-"),
      side: "ours",
      holds: "trial",
      kind: "pack",
      words: {
        what: `Switch on ${pack}`,
        why: `The skills it uses come with ${pack}, which isn't on for ${facts.clientName} yet.`,
      },
      state: state("todo"),
      fix: link("packs", "Open packs"),
      lines: [],
      setup: null,
    });
  }

  // 4. Up to date with the template.
  const c = facts.current;
  if (c) {
    const behind = c.linked && c.behind > 0;
    items.push({
      id: "current",
      side: "ours",
      holds: behind ? "publish" : null,
      kind: "current",
      words: !c.linked
        ? {
            what: "Up to date with the template",
            why: `It no longer takes updates from ${c.template}.`,
          }
        : behind
          ? {
              what: `${c.template} v${c.templateVersion ?? "?"} is out`,
              why:
                c.releaseNote?.trim() ||
                `${c.behind === 1 ? "1 version" : `${c.behind} versions`} newer than the one this copy is based on.`,
            }
          : { what: "Up to date with the template", why: `On ${c.template}'s newest version.` },
      state: !c.linked
        ? state("not_needed")
        : behind
          ? state("todo")
          : state("done", { by: "platform", how: "auto" }),
      fix: behind ? link("versions", "Take the update") : null,
      lines: [],
      setup: null,
    });
  }

  // 5. The steps check out: the publish check, every problem by its step's name.
  const problems = facts.checks.problems;
  items.push({
    id: "checks",
    side: "ours",
    holds: problems.length > 0 ? "publish" : null,
    kind: "checks",
    words: {
      what: "The steps check out",
      why:
        problems.length === 0
          ? facts.checks.steps > 0
            ? `${facts.checks.steps === 1 ? "Its 1 step checks" : `All ${facts.checks.steps} steps check`} out.`
            : "Nothing stops a publish."
          : `${problems.length === 1 ? "1 problem stops" : `${problems.length} problems stop`} a publish.`,
    },
    state: problems.length === 0 ? state("done", { by: "platform", how: "auto" }) : state("todo"),
    fix: null,
    lines: problems.slice(0, 20).map((p) => ({
      label: p.where ?? "The agent",
      words: p.words,
      done: false,
      fix:
        p.code === "connection_missing" && facts.tools.length > 0
          ? { kind: "item", item: "link", label: "Go to its tools" }
          : link("workflow", "Open the step", p.workflow ?? wf),
    })),
    setup: null,
  });
  if (problems.length > 20) {
    items.at(-1)?.lines.push({
      label: "And more",
      words: `${problems.length - 20} more to fix before it can publish.`,
      done: false,
      fix: link("workflow", "Open the workflow", wf),
    });
  }

  // 6. Tested on this client: a passing test run of this exact version (AS4).
  const t = facts.test;
  const v = t.version !== null ? `v${t.version}` : "this version";
  const test: SetupListTest = t.passed
    ? { is: "tested", version: t.version, runId: t.passed.runId, at: t.passed.at }
    : t.going
      ? { is: "going", version: t.version, runId: t.going.runId, at: null }
      : t.failed
        ? { is: "failed", version: t.version, runId: t.failed.runId, at: null }
        : t.earlier
          ? { is: "changed", version: t.version, runId: null, at: null }
          : { is: "untested", version: t.version, runId: null, at: null };
  const never = "Test runs never write to the client's tools.";
  items.push({
    id: "test",
    side: "ours",
    holds: t.passed ? null : "trial",
    kind: "test",
    words: {
      what: `Tested on ${clientPossessive(facts.clientName)} data`,
      why: t.passed
        ? `${v} passed a test run here. ${never}`
        : t.going
          ? `A test run of ${v} is going. ${never}`
          : t.failed
            ? `The last test run of ${v} failed. Test it again once it is fixed.`
            : t.earlier
              ? `Changed since its test: ${v} came after the version that passed. Test ${v} once on a real example. ${never}`
              : `Test ${v} once on a real example. ${never}`,
    },
    state: t.passed
      ? state("done", { at: t.passed.at, how: "item" })
      : t.going
        ? state("waiting", { waitingOn: "the test run" })
        : state("todo"),
    // DECISION (AS4): the test starts in place, on the list, for the listed version (a draft
    // included); the run it is about opens from its line.
    fix:
      t.passed || t.going ? null : { kind: "action", action: "test", label: "Test this version" },
    lines:
      test.runId !== null
        ? [
            {
              label: test.is === "tested" ? "Passed" : test.is === "going" ? "Going" : "Failed",
              words: `The test run of ${v}`,
              done: test.is === "tested",
              fix: { kind: "run", runId: test.runId, label: "Open the run" },
            },
          ]
        : [],
    setup: null,
    test,
  });
  return items;
}

/** The senders item's id for a trigger, `<workflow>.<trigger id>`. */
export function sendersItemId(id: string): string {
  return `senders-${id}`
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, "-")
    .slice(0, 80);
}

function connectId(t: Pick<ToolFact, "connector" | "checklist">): string {
  return t.checklist?.id ?? `connect-${t.connector}`;
}

function theirs(facts: AgentSetupFacts): Draft[] {
  const items: Draft[] = [];
  const done = (rest: Partial<SetupListState> = {}) =>
    state("done", { by: "client", how: "item", ...rest });

  // 7. Connect each tool; 8. the right company.
  for (const t of facts.tools) {
    const allow = t.gaps.filter((g) => g.fixBy === "client");
    const connected = t.connected > 0;
    const ok = connected && allow.length === 0;
    items.push({
      id: connectId(t),
      side: "client",
      holds: ok ? null : "trial",
      before: "trial",
      kind: "connect",
      words: {
        what:
          connected && allow.length > 0
            ? `${t.name}: ${allow.map((g) => g.words).join("; ")}`
            : (t.checklist?.label ?? `Connect ${t.name}`),
        why: connected
          ? allow.length > 0
            ? `Allowed on their ${t.name} connection. Writes stay at Ask me first.`
            : `Connected. What it reads and changes there is set on their connection.`
          : t.any > 0
            ? `Their ${t.name} connection needs signing in again. They sign in themselves; we never see the password.`
            : `They sign in to ${t.name} themselves; we never see the password.`,
      },
      state: ok ? done({ how: "auto", by: "client" }) : waitingFor(facts, t.askedOf),
      fix: link("connections", "Open their connections"),
      lines: [],
      setup: null,
    });
    if (t.linked?.usable && t.account) {
      const confirmed = t.account.confirmed;
      items.push({
        id: `account-${t.connector}`,
        side: "client",
        holds: confirmed ? null : "trial",
        before: "trial",
        kind: "account",
        words: {
          what: `Right company: ${t.account.name}`,
          why: `The ${t.name} account it works in. They say it is the right one.`,
        },
        state: confirmed ? done({ who: confirmed.byName, at: confirmed.at }) : waitingFor(facts),
        fix: null,
        lines: [],
        setup: null,
      });
    }
  }

  // 9. Each seat: who signs, answers or is told.
  for (const s of facts.seats) {
    const filled = s.who.length > 0;
    items.push({
      id: `seat-${s.role}`,
      side: "client",
      holds: filled || !s.required ? null : "trial",
      before: s.required ? "trial" : null,
      kind: "seat",
      words: {
        what: filled ? `${s.label}: ${s.who.join(", ")}` : s.label,
        why: s.required
          ? "Someone has to be in this seat before the trial."
          : "Nobody yet: their admin is asked instead.",
      },
      state: filled ? done() : s.required ? waitingFor(facts) : state("todo"),
      fix: link("people", "Open people"),
      lines: [],
      setup: null,
    });
  }

  // 10. Who sends work in.
  for (const s of facts.senders) {
    const nobody = s.who.length === 0;
    items.push({
      id: sendersItemId(s.id),
      // DECISION: a trigger that names nobody is ours to fix (the operator says who in the
      // trigger); one that names people the client doesn't have yet is theirs.
      side: nobody ? "ours" : "client",
      holds: s.matches > 0 ? null : "trial",
      before: "trial",
      kind: "senders",
      words: {
        what: nobody
          ? `Who sends work in${facts.senders.length > 1 ? ` (${s.workflowName})` : ""}`
          : `Who sends work in: ${s.who.join(", ")}`,
        why: nobody
          ? "Its trigger names nobody, so no message starts it. Say who in the trigger."
          : s.matches > 0
            ? `${s.matches === 1 ? "1 person" : `${s.matches} people`} in ${clientPossessive(facts.clientName)} directory and team can send it work.`
            : "Nobody in their directory or team matches yet. Only people it knows start work.",
      },
      state:
        s.matches > 0
          ? done({ how: "auto", by: "platform" })
          : nobody
            ? state("todo")
            : waitingFor(facts),
      fix: link("workflow", "Open its trigger", s.workflow),
      lines: [],
      setup: null,
    });
  }

  // 11. Where work comes in.
  for (const i of facts.inbound) {
    // AS5: once the address or number exists, the client sends one test message to it; done when
    // one from their people has arrived there.
    // DECISION: the test message holds nothing (it is shown as optional): an agent takes messages
    // only once it is active with a live version (`commandCandidates`), so before the trial no
    // message can arrive and holding the trial on it would never end.
    if (i.ready === "yes" && i.address && i.received !== undefined) {
      const kind =
        i.channel === "email" ? "email" : i.channel === "sms" ? "text" : "WhatsApp message";
      items.push({
        id: `inbound-${i.channel}`,
        side: "client",
        holds: null,
        before: null,
        kind: "inbound",
        words: {
          what: `Send one test ${kind}`,
          why: i.received
            ? `Work sent to ${i.address} starts it. One arrived from ${i.received.fromName ?? "their team"}.`
            : `Work sent to ${i.address} starts it. One from ${clientPossessive(facts.clientName)} people shows it arrives.`,
        },
        state: i.received
          ? done({ who: i.received.fromName, at: i.received.at })
          : waitingFor(facts),
        fix: null,
        lines: [],
        setup: null,
      });
      continue;
    }
    const what =
      i.channel === "email"
        ? "Its email address"
        : i.channel === "sms"
          ? "Its number for texts"
          : "Its WhatsApp number";
    items.push({
      id: `inbound-${i.channel}`,
      // DECISION: the address or number is ours to give (the forwarding domain, a bought number);
      // the client sends one test message to it once it exists (AS5).
      side: i.ready === "no" ? "ours" : "auto",
      holds: i.ready === "no" ? "trial" : null,
      kind: "inbound",
      words: {
        what: i.address ? `${what}: ${i.address}` : what,
        why:
          i.ready === "yes"
            ? "Work sent here starts it."
            : i.ready === "at_start"
              ? "Made when the trial starts."
              : i.channel === "email"
                ? "Email forwarding isn't set up here, so no address can be made."
                : `${facts.clientName} has no number it can use yet: give it one under Messaging.`,
      },
      state: i.ready === "no" ? state("todo") : state("done", { by: "platform", how: "auto" }),
      fix:
        i.ready === "no" && i.channel !== "email"
          ? link("connections", "Open their connections")
          : null,
      lines: [],
      setup: null,
    });
  }

  // 13. Real questions: the setup checklist's answers, confirms and files.
  for (const r of facts.setup?.items ?? []) {
    if (r.kind === "connect" && r.connector) continue;
    items.push({
      id: r.id,
      side: "client",
      holds: r.done ? null : r.guards === "live" ? "live" : "trial",
      before: r.guards === "live" ? "live" : "trial",
      kind: "question",
      words: { what: r.label, why: r.hint || "A question from the template, for the client." },
      state: r.done
        ? state("done", {
            who: r.byName,
            by: r.side,
            at: r.at,
            how: r.side === "operator" ? "call" : "item",
          })
        : waitingFor(facts),
      fix: r.done ? null : { kind: "action", action: "record", label: "Answer on a call" },
      lines: [],
      setup: r,
    });
  }

  // 15. Read and sign the scope.
  const sc = facts.scope;
  const signed = sc.signed && sc.signed.version === sc.version ? sc.signed : null;
  items.push({
    id: "scope",
    side: "client",
    holds: signed ? null : "trial",
    before: "trial",
    kind: "scope",
    words: {
      what: "Read and sign the scope",
      why: signed
        ? `Signed for v${signed.version}.`
        : sc.signed
          ? `Signed for v${sc.signed.version}; v${sc.version} is signed again. Only their admin signs.`
          : "What it does, reads and changes, in their words. Only their admin signs.",
    },
    state: signed ? done({ who: signed.byName, at: signed.at }) : waitingFor(facts),
    fix: null,
    lines: [],
    setup: null,
  });

  // 14. Try it on a real one: See it work's try, optional (it holds nothing).
  const tries = facts.tries;
  if (tries) {
    items.push({
      id: "try",
      side: "client",
      holds: null,
      before: null,
      kind: "try",
      words: {
        what: "Try it on a real one",
        why: tries.last
          ? `Tried on "${tries.last.title}" (${tries.count} of ${tries.max} tries).`
          : "On one of their own documents. It writes nothing and asks nobody.",
      },
      state: tries.last
        ? done({ who: tries.last.byName, at: tries.last.at })
        : // Optional: nobody is waited on.
          state("todo"),
      fix: null,
      lines: [],
      setup: null,
    });
  }
  return items;
}

/** Every item of a client agent's setup list, ours first, then the client's. */
export function buildAgentSetupItems(facts: AgentSetupFacts): SetupListItem[] {
  const all: SetupListItem[] = [...ours(facts), ...theirs(facts)].map((i) => ({
    ...i,
    // What it would hold while open; set by the builders where it differs from `holds`.
    before: i.before === undefined ? i.holds : i.before,
  }));
  // A done item holds nothing.
  for (const i of all) if (i.state.is === "done" || i.state.is === "not_needed") i.holds = null;
  // AS6: answered from a chat with Sloan, by the client's own click; never what we did on a call
  // or what the platform did alone (who sends it work reads as matched by the platform, so a
  // pick made in the chat says so).
  for (const i of all) {
    const c = facts.chosen?.[i.id];
    if (!c || i.side !== "client" || i.state.is !== "done" || i.state.how === "call") continue;
    if (i.kind !== "senders" && (i.state.by === "platform" || i.state.how === "auto")) continue;
    i.state = {
      ...i.state,
      by: "client",
      how: "sloan",
      who: i.state.who ?? c.byName,
      at: i.state.at ?? c.at,
    };
  }
  // AS7: a client's item sent to a colleague waits on them; once done, it is theirs unless the
  // item itself says who did it.
  // DECISION: an item done since it was sent, with nobody recorded on it (a seat filled, people
  // marked, a tool connected), is credited to the colleague it was sent to.
  for (const i of all) {
    const sent = i.side === "client" ? facts.sent?.[i.id] : undefined;
    if (!sent) continue;
    if (i.state.is === "done" && !i.state.who) {
      i.state = { ...i.state, who: sent.name, by: "client", how: "item" };
    } else if (i.state.is === "todo" || i.state.is === "waiting") {
      i.state = state("waiting", { waitingOn: sent.name, since: sent.at });
    }
  }
  const seen = new Set<string>();
  return all.filter((i) => !seen.has(i.id) && seen.add(i.id));
}

const counts = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** "4 of 11 done.", and what holds the trial, by side. */
export function setupListSummary(
  items: readonly Pick<SetupListItem, "side" | "holds" | "state">[],
  clientName: string,
): SetupListSummary {
  const counted = items.filter((i) => i.state.is !== "not_needed");
  const done = counted.filter((i) => i.state.is === "done").length;
  const holding = items.filter((i) => i.holds === "publish" || i.holds === "trial");
  const oursN = holding.filter((i) => i.side !== "client").length;
  const clientN = holding.filter((i) => i.side === "client").length;
  const publish = items.filter((i) => i.holds === "publish").length;
  const parts = [
    oursN > 0 ? `${oursN} of ours` : null,
    clientN > 0 ? `${clientN} of ${clientPossessive(clientName)}` : null,
  ].filter(Boolean);
  return {
    done,
    total: counted.length,
    trial: { ours: oursN, client: clientN },
    publish,
    doneWords: `${done} of ${counted.length} done.`,
    holdWords:
      parts.length === 0
        ? "Nothing holds the trial."
        : `The trial waits on ${parts.join(" and ")}.${publish > 0 ? ` ${counts(publish, "1 holds", `${publish} hold`)} publishing.` : ""}`,
  };
}

/** The whole list: items and the header's words. */
export function buildAgentSetupList(
  facts: AgentSetupFacts,
  head: Pick<AgentSetupList, "agentId" | "stage" | "version">,
): AgentSetupList {
  const items = buildAgentSetupItems(facts);
  return {
    ...head,
    clientName: facts.clientName,
    items,
    summary: setupListSummary(items, facts.clientName),
  };
}
