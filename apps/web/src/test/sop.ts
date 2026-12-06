// A SOP view as the portal's SOP route returns it, for tests that draw an agent's steps (the SOP
// tab, the Workflow tab, the sandbox's agent). Made by code on the server; here, by hand.
import type { SopView } from "@countersign/core";

export const SOP_SVC = "00000000-0000-4000-8000-00000000b501";
const ADA = { key: "ada", kind: "person" as const, name: "Ada Ruiz" };
const BEN = { key: "ben", kind: "person" as const, name: "Ben Ortiz" };
const CARA = { key: "cara", kind: "person" as const, name: "Cara Lin" };
const PIA = { key: "owner:purchasing", kind: "agent" as const, name: "Pia" };
const ME = { key: "agent:bills-in", kind: "agent" as const, name: "Bills in" };

const step = (
  s: Partial<SopView["procedure"][number] & { line: "step" }> & {
    id: string;
    number: string;
    name: string;
  },
) => ({
  line: "step" as const,
  depth: 0,
  workflow: null,
  kindWords: "Works it out",
  method: "rules" as const,
  model: null,
  purpose: "",
  purposeWritten: true,
  who: null,
  approval: null,
  told: [],
  systems: [],
  data: [],
  controls: [],
  onError: null,
  byWhen: null,
  ...s,
});

const REV = {
  number: "7.2",
  at: "2026-11-18T10:00:00.000Z",
  changes: [
    {
      section: "procedure" as const,
      ref: "6",
      words: "Step 6 is approved by Ada Ruiz over $5,000, Ben Ortiz up to $5,000",
      was: "Ada Ruiz over $10,000, Ben Ortiz up to $10,000",
    },
  ],
  by: "Ada Ruiz",
  where: "Approval rules",
};

export const SOP_VIEW: SopView = {
  agent: { id: SOP_SVC, name: "Bills in", key: ME.key },
  format: 1,
  code: "SOP-PUR-03",
  client: "Harbor Millwork",
  area: { id: "purchasing", words: "Purchasing" },
  stage: { id: "live", words: "Live" },
  paused: false,
  asOf: "2026-11-21T09:14:00.000Z",
  revision: REV,
  previous: { number: "7.1", at: "2026-11-15T10:00:00.000Z" },
  accountable: [ADA],
  owner: { party: PIA, model: "Claude Opus 5.5" },
  lead: { key: "lead", kind: "person", name: "Sam Patel" },
  purpose: "Enter every vendor bill into QuickBooks.",
  scope: {
    covers: ["A document arrives"],
    notCovered: ["Bills in another currency. A person handles it."],
    never: ["Moves money"],
  },
  roles: [
    {
      role: "Does the work",
      party: ME,
      words: "Does every step unless a step names a person or another agent.",
    },
  ],
  matrix: {
    parties: [PIA, ADA, BEN, CARA],
    rows: [
      {
        step: "1",
        name: "Read the bill",
        cells: ["checks", "", "", ""],
        notes: [null, null, null, null],
      },
      {
        step: "2 A1",
        name: "Review the price alert",
        cells: ["", "", "", "does"],
        notes: [null, null, null, null],
      },
      {
        step: "3",
        name: "Create the bill",
        cells: ["checks", "approves", "approves", ""],
        notes: [null, "Over $5,000", "Up to $5,000", null],
      },
    ],
  },
  start: {
    triggers: ["A document arrives"],
    hours: "Monday to Friday, 08:00 to 18:00 (America/Chicago)",
    runByHand: null,
  },
  summary: { steps: 4, rules: 2, ai: 1, rulesThenAi: 0, person: 1, writesByRules: true },
  procedure: [
    step({
      id: "read",
      number: "1",
      name: "Read the bill",
      method: "ai",
      model: "Claude Sonnet 5.5",
      purpose: "Turns the PDF into lines and totals.",
    }),
    step({
      id: "look",
      number: "2",
      name: "Does a person need to look first?",
      purpose: "Sends a flagged bill to a person first.",
    }),
    {
      line: "path",
      depth: 1,
      label: "if",
      letter: "A",
      words: "a price alert or a new vendor",
      empty: false,
    },
    step({
      id: "review",
      number: "2 A1",
      depth: 1,
      name: "Review the price alert",
      method: "person",
      who: CARA,
      purpose: "Cara decides whether it goes ahead.",
      byWhen: "1 business day; if nobody answers, Sam Patel is asked",
    }),
    { line: "path", depth: 1, label: "otherwise", letter: "B", words: "", empty: true },
    step({
      id: "create",
      number: "3",
      name: "Create the bill in QuickBooks",
      purpose: "Writes the bill exactly as approved.",
      purposeWritten: false,
      approval: {
        level: "ask",
        approvers: [
          { party: ADA, condition: "over $5,000" },
          { party: BEN, condition: "up to $5,000" },
        ],
        byWhen: "2 business days",
        ifNoAnswer: "the run stops",
        ifRejected: "the change isn't made and the run stops",
      },
      systems: [{ id: "S1", name: "QuickBooks Online", verb: "Create", level: "ask" }],
      data: [{ id: "D1", words: "Creates bills" }],
      controls: ["C1", "C2"],
    }),
  ],
  // docs/sop-plan.md §6a: the shape the Workflow tab draws.
  outline: [
    {
      id: "read",
      number: "1",
      workflow: null,
      kind: "skill",
      container: "root",
      depth: 0,
      paths: null,
    },
    {
      id: "look",
      number: "2",
      workflow: null,
      kind: "if",
      container: "root",
      depth: 0,
      paths: [
        {
          id: "pa",
          letter: "A",
          name: "Flagged",
          words: "a price alert or a new vendor",
          otherwise: false,
        },
        { id: "po", letter: "B", name: "", words: "", otherwise: true },
      ],
    },
    {
      id: "review",
      number: "2 A1",
      workflow: null,
      kind: "person",
      container: "path:pa",
      depth: 1,
      paths: null,
    },
    {
      id: "create",
      number: "3",
      workflow: null,
      kind: "write",
      container: "root",
      depth: 0,
      paths: null,
    },
  ],
  controls: [
    {
      id: "C1",
      key: "approval:create",
      name: 'A person approves before "Create the bill in QuickBooks" changes QuickBooks Online',
      kind: "prevents",
      how: "person",
      model: null,
      steps: ["3"],
      allSteps: false,
      owner: BEN,
      evidence: "The approval in each run's audit trail",
    },
    {
      id: "C2",
      key: "owner",
      name: "Pia reviews failed steps and steps that lead to a change",
      kind: "catches",
      how: "ai",
      model: "Claude Opus 5.5",
      steps: ["1", "3"],
      allSteps: false,
      owner: PIA,
      evidence: "Pia's decisions in each run",
    },
  ],
  systems: [
    {
      id: "S1",
      key: "qbo",
      name: "QuickBooks Online",
      account: "Harbor Millwork LLC",
      connected: true,
      connectedBy: "Ada Ruiz",
      read: "auto",
      create: "ask",
      update: "auto",
      delete: "off",
      steps: ["3"],
    },
  ],
  data: [
    {
      id: "D1",
      key: "bill",
      record: "Bill",
      livesIn: "Your QuickBooks Online",
      agentDoes: "Changes",
      steps: ["3"],
      readByAi: null,
      kept: "In QuickBooks Online",
    },
  ],
  learned: null,
  exceptions: [{ id: "fails", words: "A step fails: the run stops and your team is told." }],
  decisions: [
    {
      id: "freight",
      what: "Freight stays out of the catalog",
      value: null,
      kind: "assumption",
      step: "1",
      setBy: "Us",
    },
  ],
  setup: [],
  settings: [],
  measures: [{ label: "Bills entered, this month", value: "142" }],
  references: {
    follows: ["How Mezonas agents work"],
    handsOverTo: [],
    takesOverFrom: [],
    knowledge: [],
  },
  history: [
    REV,
    {
      number: "7.1",
      at: "2026-11-15T10:00:00.000Z",
      changes: [{ section: "decisions", ref: null, words: "Price tolerance: 3%", was: "2%" }],
      by: "Ada Ruiz",
      where: "This agent's settings",
    },
  ],
};
