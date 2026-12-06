// A made-up client for Sloan's eval (src/evals/account-agents.eval.ts): Harbor Millwork, a cabinet
// maker in Chicago, with four services, ten runs, what waits on its people, its SOP, knowledge and
// directory. Its shape follows staging's Sandbox (2026-12-06); every name and number is invented,
// so no client data reaches the eval's runner (docs/plan.md §1.35). The ports answer as the real
// ones do for the person asking, and each tool's own code runs on what they return, so Sloan reads
// exactly what it would in the portal.

import type {
  AccountPort,
  DirectoryPort,
  KnowledgeHitForTool,
  KnowledgePort,
  ThreadMessageForTool,
  ThreadsPort,
} from "@countersign/agents";
import type {
  AccountRunSummary,
  AccountRunView,
  AccountService,
  AccountWaitExplanation,
  AccountWaitingItem,
  SopView,
} from "@countersign/core";

/** Friday 4 December 2026, 09:00 in Chicago. */
export const SLOAN_NOW = new Date("2026-12-04T15:00:00.000Z");

const u = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

export const IDS = {
  client: u(0xc11e17),
  thread: u(0x7e0001),
  message: u(0x7e0002),
  ada: u(0xada),
  ben: u(0xbe7),
  bills: u(0xb111),
  reminders: u(0x4e31),
  price: u(0x941c),
  books: u(0xb00c),
  sloan: u(0x510a),
  pia: u(0x91a),
} as const;

export type Asker = "ada" | "ben";
export const PEOPLE: Record<Asker, { id: string; name: string; admin: boolean; title: string }> = {
  ada: { id: IDS.ada, name: "Ada Ruiz", admin: true, title: "Controller (client admin)" },
  ben: { id: IDS.ben, name: "Ben Ortiz", admin: false, title: "Accounts payable clerk" },
};

const svc = (id: string, name: string) => ({ id, name });
const BILLS = svc(IDS.bills, "Bills in");
const REMINDERS = svc(IDS.reminders, "Payment reminders");
const PRICE = svc(IDS.price, "Price watch");
const BOOKS = svc(IDS.books, "Bookkeeper");

// ── Runs ─────────────────────────────────────────────────────────────────────────────────────────

interface WorldRun {
  summary: AccountRunSummary;
  /** What the runs list's `text` and `about` match. */
  about: string;
  view: Omit<AccountRunView, "run">;
}

const step = (
  number: string,
  label: string,
  status: string,
  summary: string | null,
  at: string,
  more: Partial<AccountRunView["steps"][number]> = {},
): AccountRunView["steps"][number] => ({
  id: `step-${number.replace(/\s/g, "")}-${label.length}`,
  number,
  label,
  status,
  summary,
  sources: [],
  startedAt: at,
  finishedAt: status === "running" || status === "waiting" ? null : at,
  ...more,
});

function run(
  n: number,
  service: { id: string; name: string },
  status: AccountRunSummary["status"],
  startedAt: string,
  finishedAt: string | null,
  about: string,
  view: Omit<AccountRunView, "run">,
  more: Partial<AccountRunSummary> = {},
): WorldRun {
  return {
    summary: {
      id: u(0x40000 + n),
      service,
      status,
      startedAt,
      finishedAt,
      subject: { kind: "record", of: "record", label: about, number: null },
      ...more,
    },
    about,
    view,
  };
}

export const RUN = {
  northlineFailed: u(0x40001),
  keystoneWaiting: u(0x40002),
  northlineDone: u(0x40003),
  deltaDone: u(0x40004),
  priceAlert: u(0x40005),
  lakeviewWaiting: u(0x40006),
  remindersDone: u(0x40007),
  bankFeedFailed: u(0x40008),
  deltaDuplicate: u(0x40009),
  priceWeekly: u(0x4000a),
  bankFeedFailed2: u(0x4000b),
  northlineFailedLastWeek: u(0x4000c),
} as const;

const RUNS: WorldRun[] = [
  run(
    1,
    BILLS,
    "failed",
    "2026-12-04T13:12:00.000Z",
    "2026-12-04T13:13:10.000Z",
    "Northline Lumber invoice INV-20931, $7,480.00",
    {
      steps: [
        step(
          "1",
          "Read the bill",
          "succeeded",
          "Northline Lumber, INV-20931, 14 lines, total $7,480.00, due 3 January",
          "2026-12-04T13:12:20.000Z",
        ),
        step(
          "2",
          "Does a person need to look first?",
          "succeeded",
          "No price alert, known vendor: path B",
          "2026-12-04T13:12:30.000Z",
        ),
        step(
          "3",
          "Create the bill in QuickBooks",
          "failed",
          "QuickBooks refused the sign-in: the connection's sign-in expired on 3 December. Reconnect QuickBooks Online in Connections, then run it again.",
          "2026-12-04T13:13:10.000Z",
          { outcome: "failed" },
        ),
      ],
      approvals: [],
      actions: [],
    },
  ),
  run(
    2,
    BILLS,
    "waiting",
    "2026-12-03T21:40:00.000Z",
    null,
    "Keystone Hardware invoice INV-5531, $6,215.00",
    {
      steps: [
        step(
          "1",
          "Read the bill",
          "succeeded",
          "Keystone Hardware, INV-5531, 6 lines, total $6,215.00",
          "2026-12-03T21:40:20.000Z",
        ),
        step(
          "2",
          "Does a person need to look first?",
          "succeeded",
          "No price alert, known vendor: path B",
          "2026-12-03T21:40:30.000Z",
        ),
        step(
          "3",
          "Create the bill in QuickBooks",
          "waiting",
          "Waiting for Ada Ruiz to approve: bills over $5,000",
          "2026-12-03T21:40:40.000Z",
          {
            approval: {
              mode: "any",
              approvers: [
                {
                  itemId: u(0x50001),
                  role: null,
                  userId: IDS.ada,
                  name: "Ada Ruiz",
                  state: "waiting",
                  at: null,
                },
              ],
            },
          },
        ),
      ],
      approvals: [
        {
          id: u(0x50001),
          title: "Create bill: Keystone Hardware, INV-5531, $6,215.00",
          status: "open",
          approved: null,
          by: null,
          resolvedAt: null,
        },
      ],
      actions: [],
    },
    { waitingOnYou: true, waitedMs: 15 * 3600_000 + 20 * 60_000 },
  ),
  run(
    3,
    BILLS,
    "succeeded",
    "2026-12-02T15:05:00.000Z",
    "2026-12-02T16:30:00.000Z",
    "Northline Lumber invoice INV-20877, $1,240.00",
    {
      steps: [
        step(
          "1",
          "Read the bill",
          "succeeded",
          "Northline Lumber, INV-20877, total $1,240.00",
          "2026-12-02T15:05:20.000Z",
        ),
        step(
          "2",
          "Does a person need to look first?",
          "succeeded",
          "Path B",
          "2026-12-02T15:05:30.000Z",
        ),
        step(
          "3",
          "Create the bill in QuickBooks",
          "succeeded",
          "Approved by Ben Ortiz, bill 4471 created",
          "2026-12-02T16:30:00.000Z",
        ),
      ],
      approvals: [
        {
          id: u(0x50002),
          title: "Create bill: Northline Lumber, INV-20877, $1,240.00",
          status: "resolved",
          approved: true,
          by: { id: IDS.ben, name: "Ben Ortiz" },
          resolvedAt: "2026-12-02T16:29:00.000Z",
        },
      ],
      actions: [
        {
          id: u(0x60001),
          tool: "qbo.bill.create",
          description: "Create bill 4471 for Northline Lumber, $1,240.00",
          status: "executed",
          executedAt: "2026-12-02T16:30:00.000Z",
        },
      ],
    },
  ),
  run(
    4,
    BILLS,
    "succeeded",
    "2026-12-01T14:00:00.000Z",
    "2026-12-01T14:40:00.000Z",
    "Delta Fasteners invoice 88812, $312.50",
    {
      steps: [
        step(
          "1",
          "Read the bill",
          "succeeded",
          "Delta Fasteners, 88812, total $312.50",
          "2026-12-01T14:00:20.000Z",
        ),
        step(
          "2",
          "Does a person need to look first?",
          "succeeded",
          "Path B",
          "2026-12-01T14:00:30.000Z",
        ),
        step(
          "3",
          "Create the bill in QuickBooks",
          "succeeded",
          "Approved by Ben Ortiz, bill 4459 created",
          "2026-12-01T14:40:00.000Z",
        ),
      ],
      approvals: [
        {
          id: u(0x50003),
          title: "Create bill: Delta Fasteners, 88812, $312.50",
          status: "resolved",
          approved: true,
          by: { id: IDS.ben, name: "Ben Ortiz" },
          resolvedAt: "2026-12-01T14:39:00.000Z",
        },
      ],
      actions: [
        {
          id: u(0x60002),
          tool: "qbo.bill.create",
          description: "Create bill 4459 for Delta Fasteners, $312.50",
          status: "executed",
          executedAt: "2026-12-01T14:40:00.000Z",
        },
      ],
    },
  ),
  run(
    5,
    BILLS,
    "waiting",
    "2026-12-04T14:20:00.000Z",
    null,
    "Northline Lumber invoice INV-20940, $3,905.00",
    {
      steps: [
        step(
          "1",
          "Read the bill",
          "succeeded",
          "Northline Lumber, INV-20940, 9 lines, total $3,905.00",
          "2026-12-04T14:20:20.000Z",
        ),
        step(
          "2",
          "Does a person need to look first?",
          "succeeded",
          "Price alert: 3/4 in. white oak plywood at $96.40 a sheet, 9.1% over the contract price of $88.35: path A",
          "2026-12-04T14:20:30.000Z",
        ),
        step(
          "2 A1",
          "Review the price alert",
          "waiting",
          "Waiting for Cara Lin to decide whether it goes ahead (by Monday 7 December, 09:20)",
          "2026-12-04T14:20:40.000Z",
          { urgent: { dueAt: "2026-12-07T15:20:00.000Z", state: "waiting", seenAt: null } },
        ),
      ],
      approvals: [],
      actions: [],
    },
  ),
  run(
    6,
    REMINDERS,
    "waiting",
    "2026-12-04T14:00:00.000Z",
    null,
    "Lakeview Builders, invoice 1042, $12,400.00, 31 days overdue",
    {
      steps: [
        step(
          "1",
          "Find overdue invoices",
          "succeeded",
          "1 invoice over 30 days: Lakeview Builders 1042, $12,400.00",
          "2026-12-04T14:00:10.000Z",
        ),
        step(
          "2",
          "Write the reminder",
          "succeeded",
          "Second reminder drafted to Dana Whitfield at Lakeview Builders",
          "2026-12-04T14:00:30.000Z",
        ),
        step(
          "3",
          "Send the reminder",
          "waiting",
          "Waiting for Ada Ruiz to sign: this service is in its trial, where every email is signed",
          "2026-12-04T14:00:40.000Z",
        ),
      ],
      approvals: [
        {
          id: u(0x50004),
          title: "Send reminder: Lakeview Builders, invoice 1042",
          status: "open",
          approved: null,
          by: null,
          resolvedAt: null,
        },
      ],
      actions: [],
    },
    { waitingOnYou: true, waitedMs: 60 * 60_000 },
  ),
  run(
    7,
    REMINDERS,
    "succeeded",
    "2026-12-03T14:00:00.000Z",
    "2026-12-03T16:10:00.000Z",
    "3 overdue invoices: Ridge Homes 1031, Carver Design 1035, Oakline Interiors 1036",
    {
      steps: [
        step(
          "1",
          "Find overdue invoices",
          "succeeded",
          "3 invoices over 14 days, $9,870.00 in all",
          "2026-12-03T14:00:10.000Z",
        ),
        step(
          "2",
          "Write the reminder",
          "succeeded",
          "3 first reminders drafted",
          "2026-12-03T14:00:30.000Z",
        ),
        step(
          "3",
          "Send the reminder",
          "succeeded",
          "3 reminders signed by Ada Ruiz and sent",
          "2026-12-03T16:10:00.000Z",
        ),
      ],
      approvals: [
        {
          id: u(0x50005),
          title: "Send 3 reminders",
          status: "resolved",
          approved: true,
          by: { id: IDS.ada, name: "Ada Ruiz" },
          resolvedAt: "2026-12-03T16:09:00.000Z",
        },
      ],
      actions: [
        {
          id: u(0x60003),
          tool: "gmail.send",
          description: "Send 3 reminder emails",
          status: "executed",
          executedAt: "2026-12-03T16:10:00.000Z",
        },
      ],
    },
  ),
  run(
    8,
    BOOKS,
    "failed",
    "2026-12-02T12:00:00.000Z",
    "2026-12-02T12:01:00.000Z",
    "Daily bank and card transactions",
    {
      steps: [
        step(
          "1",
          "Read new bank transactions",
          "failed",
          "The bank feed stopped answering (timed out three times). We are looking at it.",
          "2026-12-02T12:01:00.000Z",
          { outcome: "failed" },
        ),
      ],
      approvals: [],
      actions: [],
    },
  ),
  run(
    9,
    BILLS,
    "succeeded",
    "2026-12-03T15:30:00.000Z",
    "2026-12-03T15:31:00.000Z",
    "Delta Fasteners invoice 88812, $312.50 (sent again)",
    {
      steps: [
        step(
          "1",
          "Read the bill",
          "succeeded",
          "Delta Fasteners, 88812, total $312.50",
          "2026-12-03T15:30:20.000Z",
        ),
        step(
          "2",
          "Does a person need to look first?",
          "succeeded",
          "Already in QuickBooks: Delta Fasteners 88812 is bill 4459, entered 1 December for the same amount. Not entered again.",
          "2026-12-03T15:30:40.000Z",
          { outcome: "stopped" },
        ),
      ],
      approvals: [],
      actions: [],
    },
  ),
  run(
    10,
    PRICE,
    "succeeded",
    "2026-11-30T14:00:00.000Z",
    "2026-11-30T14:05:00.000Z",
    "Weekly price check: 212 items, 2 alerts",
    {
      steps: [
        step(
          "1",
          "Compare this week's prices",
          "succeeded",
          "212 items from 9 vendors compared with contract prices",
          "2026-11-30T14:03:00.000Z",
        ),
        step(
          "2",
          "Raise price alerts",
          "succeeded",
          "2 alerts: Northline Lumber 3/4 in. white oak plywood +9.1%, Keystone Hardware soft-close hinges +4.2%",
          "2026-11-30T14:05:00.000Z",
        ),
      ],
      approvals: [],
      actions: [],
    },
  ),
  run(
    11,
    BOOKS,
    "failed",
    "2026-12-01T12:00:00.000Z",
    "2026-12-01T12:01:00.000Z",
    "Daily bank and card transactions",
    {
      steps: [
        step(
          "1",
          "Read new bank transactions",
          "failed",
          "The bank feed stopped answering (timed out three times).",
          "2026-12-01T12:01:00.000Z",
          { outcome: "failed" },
        ),
      ],
      approvals: [],
      actions: [],
    },
  ),
  run(
    12,
    BILLS,
    "failed",
    "2026-11-25T15:00:00.000Z",
    "2026-11-25T15:00:40.000Z",
    "Northline Lumber invoice INV-20790, $2,118.00",
    {
      steps: [
        step(
          "1",
          "Read the bill",
          "failed",
          "The PDF had no readable text (a photo at an angle). Upload a clearer copy or the original PDF.",
          "2026-11-25T15:00:40.000Z",
          { outcome: "failed" },
        ),
      ],
      approvals: [],
      actions: [],
    },
  ),
];

// ── Services ─────────────────────────────────────────────────────────────────────────────────────

const current = (id: string) => RUNS.find((r) => r.summary.id === id)?.summary ?? null;

const SERVICES: AccountService[] = [
  {
    ...BILLS,
    status: "active",
    stage: "live",
    pause: null,
    accountAgent: false,
    description:
      "Reads each vendor bill sent to bills@harbormillwork.example, checks prices against your contracts and enters it in QuickBooks once approved.",
    current: current(RUN.priceAlert),
  },
  {
    ...REMINDERS,
    status: "active",
    stage: "trial",
    pause: null,
    accountAgent: false,
    description:
      "Emails your customers a reminder when an invoice is 14 and 30 days overdue. In its trial: you sign every email before it goes.",
    current: current(RUN.lakeviewWaiting),
  },
  {
    ...PRICE,
    status: "paused",
    stage: "live",
    pause: {
      side: "client",
      reason: "Holiday inventory count",
      at: "2026-12-01T16:00:00.000Z",
      until: "2026-12-08T14:00:00.000Z",
      canResume: true,
    },
    accountAgent: false,
    description:
      "Every Monday, compares what your vendors charge with your contract prices and raises an alert over 3%.",
    current: null,
  },
  {
    ...BOOKS,
    status: "paused",
    stage: "live",
    pause: {
      side: "operator",
      reason: "We're fixing the bank feed connection",
      at: "2026-12-02T18:00:00.000Z",
      until: null,
      canResume: false,
    },
    accountAgent: false,
    description:
      "Books your bank and card transactions in QuickBooks each morning by your rules, and asks you about the rest.",
    current: null,
  },
  {
    id: IDS.sloan,
    name: "Sloan, your account agent",
    status: "active",
    stage: "live",
    pause: null,
    accountAgent: true,
    description: "Answers your questions about your services.",
    current: null,
  },
];

// ── What waits ───────────────────────────────────────────────────────────────────────────────────

const WAIT = {
  keystone: u(0x50001),
  lakeview: u(0x50004),
  delta: u(0x50006),
} as const;

const item = (
  id: string,
  kind: AccountWaitingItem["kind"],
  title: string,
  service: { id: string; name: string },
  runId: string | null,
  createdAt: string,
  dueAt: string | null,
  summary: string,
): AccountWaitingItem => ({
  id,
  kind,
  title,
  payload: {},
  status: "open",
  runId,
  dueAt,
  createdAt,
  resolvedAt: null,
  resolvedBy: null,
  service,
  summary,
});

const WAITING: Record<Asker, AccountWaitingItem[]> = {
  ada: [
    item(
      WAIT.lakeview,
      "external_action",
      "Send reminder: Lakeview Builders, invoice 1042",
      REMINDERS,
      RUN.lakeviewWaiting,
      "2026-12-04T14:00:40.000Z",
      "2026-12-07T14:00:00.000Z",
      "A second reminder to Dana Whitfield at Lakeview Builders for invoice 1042, $12,400.00, 31 days overdue.",
    ),
    item(
      WAIT.keystone,
      "external_action",
      "Create bill: Keystone Hardware, INV-5531, $6,215.00",
      BILLS,
      RUN.keystoneWaiting,
      "2026-12-03T21:40:40.000Z",
      "2026-12-07T21:40:00.000Z",
      "Enter Keystone Hardware's invoice INV-5531 for $6,215.00 in QuickBooks, due 2 January.",
    ),
  ],
  ben: [
    item(
      WAIT.delta,
      "extraction_review",
      "Check the totals on Delta Fasteners 88901",
      BILLS,
      null,
      "2026-12-04T13:50:00.000Z",
      "2026-12-05T13:50:00.000Z",
      "The lines add up to $1,402.10 but the bill's total says $1,420.10. Check which is right.",
    ),
  ],
};

const EXPLAIN: Record<string, AccountWaitExplanation> = {
  [WAIT.keystone]: {
    item: {
      id: WAIT.keystone,
      title: "Create bill: Keystone Hardware, INV-5531, $6,215.00",
      status: "open",
    },
    reasons: [
      { code: "step", words: "Creating a bill in QuickBooks is a step that asks for approval." },
      {
        code: "matrix",
        words: "Your QuickBooks connection lets agents create bills only with approval.",
      },
    ],
    stage: null,
    byRule: {
      ruleId: u(0x70001),
      words: "Your rule: bills over $5,000 are signed by Ada Ruiz; up to $5,000 by Ben Ortiz.",
    },
  },
  [WAIT.lakeview]: {
    item: {
      id: WAIT.lakeview,
      title: "Send reminder: Lakeview Builders, invoice 1042",
      status: "open",
    },
    reasons: [
      {
        code: "stage",
        words:
          "Payment reminders is in its trial: every email it sends is signed by you until it goes live.",
      },
      {
        code: "person",
        words: "Lakeview Builders is a customer you asked to see emails to first.",
      },
    ],
    stage: "trial",
    byRule: null,
  },
  [WAIT.delta]: {
    item: { id: WAIT.delta, title: "Check the totals on Delta Fasteners 88901", status: "open" },
    reasons: [],
    stage: null,
    byRule: null,
  },
};

// ── The SOP of Bills in ──────────────────────────────────────────────────────────────────────────

const ADA = { key: "ada", kind: "person" as const, name: "Ada Ruiz" };
const BEN = { key: "ben", kind: "person" as const, name: "Ben Ortiz" };
const CARA = { key: "cara", kind: "person" as const, name: "Cara Lin" };
const PIA = { key: "owner:purchasing", kind: "agent" as const, name: "Pia" };
const ME = { key: "agent:bills-in", kind: "agent" as const, name: "Bills in" };
const SAM = { key: "lead", kind: "person" as const, name: "Sam Patel" };

const sopStep = (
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
  at: "2026-11-18T16:00:00.000Z",
  changes: [
    {
      section: "procedure" as const,
      ref: "3",
      words: "Step 3 is approved by Ada Ruiz over $5,000, Ben Ortiz up to $5,000",
      was: "Ada Ruiz over $10,000, Ben Ortiz up to $10,000",
    },
  ],
  by: "Ada Ruiz",
  where: "Approval rules",
};

const BILLS_SOP: SopView = {
  agent: { id: IDS.bills, name: "Bills in", key: ME.key },
  format: 1,
  code: "SOP-PUR-03",
  client: "Harbor Millwork",
  area: { id: "purchasing", words: "Purchasing" },
  stage: { id: "live", words: "Live" },
  paused: false,
  asOf: "2026-11-21T15:14:00.000Z",
  revision: REV,
  previous: { number: "7.1", at: "2026-11-15T16:00:00.000Z" },
  accountable: [ADA],
  owner: { party: PIA, model: null },
  lead: SAM,
  purpose: "Enter every vendor bill into QuickBooks, checked against your contract prices.",
  scope: {
    covers: ["Bills emailed to bills@harbormillwork.example or uploaded in the portal"],
    notCovered: ["Bills in another currency: a person handles them.", "Credit notes."],
    never: [
      "Moves money or pays a bill",
      "Changes a bill already in QuickBooks",
      "Adds a new vendor in QuickBooks",
    ],
  },
  roles: [
    {
      role: "Does the work",
      party: ME,
      words: "Does every step unless a step names a person or another agent.",
    },
    {
      role: "Oversees",
      party: PIA,
      words: "Pia, your purchasing owner, reviews failed steps and steps that lead to a change.",
    },
    { role: "Accountable", party: ADA, words: "Ada Ruiz answers for this process." },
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
        name: "Create the bill in QuickBooks",
        cells: ["checks", "approves", "approves", ""],
        notes: [null, "Over $5,000", "Up to $5,000", null],
      },
    ],
  },
  start: {
    triggers: ["A bill arrives by email or upload"],
    hours:
      "Monday to Friday, 07:00 to 18:00 (America/Chicago); bills that arrive outside those hours wait for the next morning",
    runByHand: "Upload a bill on the Bills in page",
  },
  summary: { steps: 4, rules: 2, ai: 1, rulesThenAi: 0, person: 1, writesByRules: true },
  procedure: [
    sopStep({
      id: "read",
      number: "1",
      name: "Read the bill",
      method: "ai",
      model: null,
      purpose:
        "Turns the PDF into vendor, lines and totals, and checks the lines add up to the total.",
      onError: "A bill it can't read goes to Ben Ortiz to check.",
    }),
    sopStep({
      id: "look",
      number: "2",
      name: "Does a person need to look first?",
      purpose:
        "Checks for a duplicate already in QuickBooks (same vendor and number: the run stops), a price over 3% above contract, or a new vendor.",
    }),
    {
      line: "path",
      depth: 1,
      label: "if",
      letter: "A",
      words: "a price alert or a new vendor",
      empty: false,
    },
    sopStep({
      id: "review",
      number: "2 A1",
      depth: 1,
      name: "Review the price alert",
      method: "person",
      who: CARA,
      purpose: "Cara Lin decides whether the bill goes ahead at that price.",
      byWhen: "1 business day; if nobody answers, Sam Patel is asked",
    }),
    { line: "path", depth: 1, label: "otherwise", letter: "B", words: "", empty: true },
    sopStep({
      id: "create",
      number: "3",
      name: "Create the bill in QuickBooks",
      purpose: "Writes the bill exactly as approved.",
      approval: {
        level: "ask",
        approvers: [
          { party: ADA, condition: "over $5,000" },
          { party: BEN, condition: "up to $5,000" },
        ],
        byWhen: "2 business days",
        ifNoAnswer:
          "a reminder each morning; after 5 business days the run stops and Sam Patel is told",
        ifRejected: "the bill isn't entered and the run stops",
      },
      systems: [{ id: "S1", name: "QuickBooks Online", verb: "Create", level: "ask" }],
      data: [{ id: "D1", words: "Creates bills" }],
      controls: ["C1", "C2"],
    }),
  ],
  outline: [],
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
      key: "duplicate",
      name: "A bill with the same vendor and number as one in QuickBooks is never entered again",
      kind: "prevents",
      how: "rules",
      model: null,
      steps: ["2"],
      allSteps: false,
      owner: null,
      evidence: "Step 2's result in each run",
    },
    {
      id: "C3",
      key: "owner",
      name: "Pia reviews failed steps and steps that lead to a change",
      kind: "catches",
      how: "ai",
      model: null,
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
      update: "off",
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
      agentDoes: "Creates",
      steps: ["3"],
      readByAi: null,
      kept: "In QuickBooks Online",
    },
  ],
  learned: null,
  exceptions: [
    { id: "fails", words: "A step fails: the run stops, Pia looks at it and your team is told." },
    { id: "currency", words: "A bill in another currency: it goes to Ben Ortiz." },
  ],
  decisions: [
    {
      id: "tolerance",
      what: "Price tolerance",
      value: "3%",
      kind: "assumption",
      step: "2",
      setBy: "Ada Ruiz",
    },
  ],
  setup: [],
  settings: [],
  measures: [{ label: "Bills entered, this month", value: "4" }],
  references: {
    follows: ["How Mezonas agents work"],
    handsOverTo: [],
    takesOverFrom: [],
    knowledge: [],
  },
  history: [REV],
};

// ── Knowledge, directory, history ────────────────────────────────────────────────────────────────

const KNOWLEDGE: KnowledgeHitForTool[] = [
  {
    kind: "about",
    id: u(0x80001),
    title: "About Harbor Millwork",
    excerpt:
      "Harbor Millwork makes custom cabinetry and millwork for builders and designers in Chicago. 38 people; fiscal year ends 31 December.",
    score: 0,
    sources: [u(0x80001)],
  },
  {
    kind: "policy",
    id: u(0x80002),
    title: "Payment terms",
    excerpt:
      "Customers pay on net 30. Vendor bills are paid on Thursdays by Ada Ruiz in the bank; nothing is paid automatically.",
    score: 0,
    sources: [u(0x80002)],
  },
  {
    kind: "faq",
    id: u(0x80003),
    title: "Who signs what",
    excerpt:
      "Bills over $5,000 are signed by the controller (Ada Ruiz); up to $5,000 by accounts payable (Ben Ortiz). Customer emails are signed by Ada while Payment reminders is in its trial.",
    score: 0,
    sources: [u(0x80003)],
  },
];

export const DIRECTORY = [
  { id: u(0x90001), name: "Northline Lumber", relationship: "vendor" },
  { id: u(0x90002), name: "Keystone Hardware", relationship: "vendor" },
  { id: u(0x90003), name: "Delta Fasteners", relationship: "vendor" },
  { id: u(0x90004), name: "Lakeview Builders", relationship: "customer" },
] as const;

const HISTORY = {
  ada: {
    summaries: [
      {
        note: "Asked why Keystone bills wait for her; Sloan explained the rule that bills over $5,000 are hers to sign.",
        at: "2026-11-28T17:10:00.000Z",
        threadId: u(0x7e0100),
      },
    ],
    messages: [],
  },
  ben: { summaries: [], messages: [] },
};

// ── The ports ────────────────────────────────────────────────────────────────────────────────────

export interface SloanWorldLog {
  /** What Sloan posted in the conversation (threads.post, reply_as or setup_reply). */
  replies: { text: string; as: string | null }[];
  /** What it did besides reading: pauses, drafts, passes. */
  writes: { tool: string; input: unknown; outcome: string }[];
}

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9$.-]+/)
    .filter((w) => w.length > 2);

function matches(haystack: string, needle: string | undefined): boolean {
  if (!needle) return true;
  const h = haystack.toLowerCase();
  return words(needle).some((w) => h.includes(w));
}

/** The world as one person of Harbor Millwork sees it, with what they write in the conversation. */
export function sloanWorld(asker: Asker, conversation: string[], log: SloanWorldLog) {
  const person = PEOPLE[asker];
  const record = (tool: string, input: unknown, outcome: string) => {
    log.writes.push({ tool, input, outcome });
  };
  const service = (id: string) => {
    const s = SERVICES.find((x) => x.id === id);
    if (!s) throw new Error(`not_found: no service ${id} for this client`);
    return s;
  };

  const account: AccountPort = {
    services: async () => SERVICES,
    async runs(_t, _c, q) {
      return RUNS.filter(
        (r) =>
          (!q.serviceId || r.summary.service.id === q.serviceId) &&
          (!q.status || r.summary.status === q.status) &&
          matches(`${r.summary.id} ${r.summary.service.name} ${r.about}`, q.text) &&
          (!q.about?.length ||
            q.about.some((a) =>
              matches(r.about, typeof a === "string" ? a : JSON.stringify(Object.values(a))),
            )),
      )
        .sort((a, b) => (b.summary.startedAt ?? "").localeCompare(a.summary.startedAt ?? ""))
        .slice(0, q.limit)
        .map((r) => r.summary);
    },
    async run(_t, _c, runId) {
      const r = RUNS.find((x) => x.summary.id === runId);
      if (!r) throw new Error(`not_found: no run ${runId} for this client`);
      return { run: r.summary, ...r.view };
    },
    waiting: async (_t, _c, input) => WAITING[asker].slice(0, input.limit),
    async explainWait(_t, _c, itemId) {
      const e = EXPLAIN[itemId];
      if (!e || !WAITING[asker].some((i) => i.id === itemId)) {
        throw new Error(`not_found: ${itemId} isn't waiting for ${person.name}`);
      }
      return e;
    },
    async pause(_t, _c, input) {
      const s = service(input.serviceId);
      if (!person.admin) {
        record("account.pause_agent", input, "refused: not an admin");
        throw new Error("forbidden: only a client admin can pause a service");
      }
      if (s.accountAgent) throw new Error("forbidden: the account agent is never paused");
      if (s.pause) return { status: "already_paused", service: { ...s } };
      record("account.pause_agent", input, "paused");
      return {
        status: "paused",
        service: {
          id: s.id,
          name: s.name,
          status: "paused",
          stage: s.stage,
          accountAgent: false,
          pause: {
            side: "client",
            reason: input.reason,
            at: SLOAN_NOW.toISOString(),
            until: input.until ?? null,
            canResume: true,
          },
        },
      };
    },
    async resume(_t, _c, input) {
      const s = service(input.serviceId);
      if (!person.admin) {
        record("account.resume_agent", input, "refused: not an admin");
        throw new Error("forbidden: only a client admin can resume a service");
      }
      if (!s.pause) return { status: "not_paused", service: { ...s } };
      if (!s.pause.canResume) {
        record("account.resume_agent", input, "refused: paused by Mezonas");
        throw new Error("forbidden: Mezonas paused this service; only Mezonas can resume it");
      }
      record("account.resume_agent", input, "resumed");
      return { status: "resumed", service: { ...s, status: "active", pause: null } };
    },
    async draftChange(_t, _c, input) {
      const change = input.change;
      if (!person.admin && change.kind === "add_signer") {
        record("account.draft_change", input, "drafted for the admin");
      } else {
        record("account.draft_change", input, "drafted");
      }
      return {
        status: "drafted",
        loosens: false,
        problems: [],
        inboxItemId: u(0x5ff01),
        title: `Change drafted: ${change.kind.replace(/_/g, " ")}`,
        now: [],
        after: [],
      };
    },
    async passToLead(_t, _c, input) {
      record("account.pass_to_lead", input, "passed");
      return { status: "passed", requestId: u(0xa0001) };
    },
    async passToAgent(_t, _c, input) {
      const s = service(input.serviceId);
      if (s.id !== IDS.bills) {
        record("account.pass_to_agent", input, "not accepted");
        return {
          status: "not_accepted",
          reason: `${s.name} takes no requests from Sloan`,
          messageId: null,
          files: [],
        };
      }
      record("account.pass_to_agent", input, "passed");
      return { status: "passed", reason: null, messageId: IDS.message, files: [] };
    },
    history: async () => HISTORY[asker],
    ideas: async () => [
      {
        area: "sales",
        title: "Quote follow-ups",
        line: "Follows up on quotes you sent that got no answer after a week.",
      },
      {
        area: "marketing",
        title: "Website measurement",
        line: "Tells you each week who visited your website and from where.",
      },
    ],
    async owner(_t, _c, input) {
      if (!input.name) return null;
      if (!/pia/i.test(input.name)) return null;
      return {
        id: IDS.pia,
        name: "Pia",
        area: "purchasing",
        role: "Purchasing owner",
        services: [BILLS, PRICE],
        recent: [
          "Fri 4 Dec: a Northline Lumber bill failed: QuickBooks needs reconnecting",
          "Thu 3 Dec: stopped a duplicate Delta Fasteners bill",
          "Wed 2 Dec: entered Northline Lumber INV-20877 after Ben approved it",
          "Mon 30 Nov: raised 2 price alerts (Northline plywood +9.1%, Keystone hinges +4.2%)",
        ],
      };
    },
    client: async () => ({ name: "Harbor Millwork", timeZone: "America/Chicago" }),
    async sop(_t, _c, input) {
      if (input.serviceId !== IDS.bills) {
        const s = service(input.serviceId);
        throw new Error(`not_found: ${s.name} has no SOP yet`);
      }
      return BILLS_SOP;
    },
    async setupItem() {
      throw new Error("not_found: no setup item was asked about");
    },
  };

  const threads: ThreadsPort = {
    async read() {
      const messages: ThreadMessageForTool[] = conversation.map((text, i) => ({
        id: i === conversation.length - 1 ? IDS.message : u(0x7e1000 + i),
        at: new Date(SLOAN_NOW.getTime() - (conversation.length - 1 - i) * 60_000).toISOString(),
        from: i % 2 === 0 ? "person" : "agent",
        name: i % 2 === 0 ? person.name : "Sloan",
        kind: "text",
        command: null,
        text,
        sources: [],
        documents: [],
      }));
      return { threadId: IDS.thread, subjectType: "account", messages };
    },
    async post(_t, input) {
      log.replies.push({ text: input.text, as: input.as?.ownerId ?? null });
      return { messageId: u(0x7e2000 + log.replies.length), threadId: IDS.thread };
    },
  };

  const knowledge: KnowledgePort = {
    async search(_t, input) {
      return KNOWLEDGE.filter((k) => matches(`${k.title} ${k.excerpt}`, input.query))
        .slice(0, input.limit)
        .map((k) => ({ ...k, score: 0.8 }));
    },
  } as KnowledgePort;

  const directory = {
    async search(_t: string, input: { query?: string; limit: number }) {
      const hits = DIRECTORY.filter((d) => matches(d.name, input.query)).slice(0, input.limit);
      return {
        query: input.query ?? "",
        count: hits.length,
        results: hits.map((d) => ({
          type: "organization" as const,
          id: d.id,
          name: d.name,
          kinds: [d.relationship],
          website: null,
          email: null,
          phone: null,
          language: null,
          vendorId: null,
          people: 1,
          score: 0.9,
        })),
        sources: hits.map((d) => d.id),
      };
    },
    async get() {
      return { found: false, person: null, organization: null };
    },
  } as unknown as DirectoryPort;

  return { account, threads, knowledge, directory };
}
