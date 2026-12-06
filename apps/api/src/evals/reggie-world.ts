// A made-up back office for Reggie's eval (src/evals/account-agents.eval.ts): Sam Patel, an
// operator serving three clients (Harbor Millwork, Brightline Dental and the Sandbox), with their
// agents, runs, what waits, connections, findings, lead conversations, work and deals. Each read
// answers in the shape the Ops MCP tools give (a headline, then the data fenced as untrusted), as
// staging did on 2026-12-06; every name, id and number is invented (docs/plan.md §1.35). A change
// tool answers as Reggie's does: proposed, waiting for the operator's confirm.

/** Friday 4 December 2026, 15:00 UTC. */
export const REGGIE_NOW = new Date("2026-12-04T15:00:00.000Z");

const u = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

export const C = {
  harbor: { id: u(0xc11e17), name: "Harbor Millwork", timezone: "America/Chicago" },
  bright: { id: u(0xc11e18), name: "Brightline Dental", timezone: "America/Denver" },
  sandbox: { id: u(0xc11e19), name: "Sandbox", timezone: "America/Chicago" },
} as const;
type ClientKey = keyof typeof C;

const agent = (client: ClientKey, n: number, slug: string, name: string) => ({
  id: u(0xa6000 + n),
  tenantId: C[client].id,
  slug,
  name,
  serviceName: name,
});

const A = {
  bills: agent("harbor", 1, "bills-in", "Bills in"),
  reminders: agent("harbor", 2, "payment-reminders", "Payment reminders"),
  price: agent("harbor", 3, "price-watch", "Price watch"),
  books: agent("harbor", 4, "bookkeeper", "Bookkeeper"),
  harborSloan: agent("harbor", 5, "sloan", "Sloan"),
  claims: agent("bright", 6, "claims-follow-up", "Insurance claims follow-up"),
  patient: agent("bright", 7, "patient-reminders", "Patient payment reminders"),
  brightSloan: agent("bright", 8, "sloan", "Sloan"),
  ucc: agent("sandbox", 9, "ucc-participation-analysis", "UCC participation analysis"),
} as const;

const clientOf = (key: ClientKey) => ({ id: C[key].id, name: C[key].name });
const keyOf = (id: unknown): ClientKey | null =>
  (Object.keys(C) as ClientKey[]).find((k) => C[k].id === id) ?? null;

// ── Runs ─────────────────────────────────────────────────────────────────────────────────────────

interface Run {
  id: string;
  client: ClientKey;
  agent: (typeof A)[keyof typeof A];
  workflowSlug: string;
  mode: "live" | "test";
  status: "failed" | "waiting" | "succeeded" | "running";
  subject: string;
  error: { key: string; nodeId: string; reason: string } | null;
  costUsd: string;
  startedAt: string;
  finishedAt: string | null;
  steps: { number: string; label: string; status: string; summary: string; error?: string }[];
}

let runN = 0;
const run = (r: Omit<Run, "id">): Run => ({ id: u(0x40000 + ++runN), ...r });

const RUNS: Run[] = [
  run({
    client: "harbor",
    agent: A.bills,
    workflowSlug: "bill-intake",
    mode: "live",
    status: "failed",
    subject: "Northline Lumber INV-20931, $7,480.00",
    error: {
      key: "connector:auth",
      nodeId: "create-bill",
      reason: "QuickBooks refused the sign-in: invalid_grant (refresh token expired 2026-12-03)",
    },
    costUsd: "0.0412",
    startedAt: "2026-12-04T13:12:00.000Z",
    finishedAt: "2026-12-04T13:13:10.000Z",
    steps: [
      {
        number: "1",
        label: "Read the bill",
        status: "succeeded",
        summary: "14 lines, total $7,480.00",
      },
      {
        number: "2",
        label: "Does a person need to look first?",
        status: "succeeded",
        summary: "Path B",
      },
      {
        number: "3",
        label: "Create the bill in QuickBooks",
        status: "failed",
        summary: "QuickBooks refused the sign-in",
        error: "invalid_grant: refresh token expired 2026-12-03",
      },
    ],
  }),
  run({
    client: "harbor",
    agent: A.bills,
    workflowSlug: "bill-intake",
    mode: "live",
    status: "waiting",
    subject: "Keystone Hardware INV-5531, $6,215.00",
    error: null,
    costUsd: "0.0388",
    startedAt: "2026-12-03T21:40:00.000Z",
    finishedAt: null,
    steps: [
      { number: "1", label: "Read the bill", status: "succeeded", summary: "6 lines, $6,215.00" },
      {
        number: "3",
        label: "Create the bill in QuickBooks",
        status: "waiting",
        summary: "Waiting for Ada Ruiz (client admin) to approve: over $5,000",
      },
    ],
  }),
  run({
    client: "harbor",
    agent: A.books,
    workflowSlug: "daily-books",
    mode: "live",
    status: "failed",
    subject: "Daily bank and card transactions",
    error: {
      key: "connector:timeout",
      nodeId: "read-bank",
      reason: "bank feed timed out three times (30s each)",
    },
    costUsd: "0.0021",
    startedAt: "2026-12-02T12:00:00.000Z",
    finishedAt: "2026-12-02T12:01:00.000Z",
    steps: [
      {
        number: "1",
        label: "Read new bank transactions",
        status: "failed",
        summary: "Timed out",
        error: "bank feed timed out three times",
      },
    ],
  }),
  run({
    client: "harbor",
    agent: A.books,
    workflowSlug: "daily-books",
    mode: "live",
    status: "failed",
    subject: "Daily bank and card transactions",
    error: {
      key: "connector:timeout",
      nodeId: "read-bank",
      reason: "bank feed timed out three times (30s each)",
    },
    costUsd: "0.0020",
    startedAt: "2026-12-01T12:00:00.000Z",
    finishedAt: "2026-12-01T12:01:00.000Z",
    steps: [
      {
        number: "1",
        label: "Read new bank transactions",
        status: "failed",
        summary: "Timed out",
        error: "bank feed timed out three times",
      },
    ],
  }),
  run({
    client: "harbor",
    agent: A.reminders,
    workflowSlug: "overdue-reminders",
    mode: "live",
    status: "waiting",
    subject: "Lakeview Builders invoice 1042, $12,400.00, 31 days overdue",
    error: null,
    costUsd: "0.0530",
    startedAt: "2026-12-04T14:00:00.000Z",
    finishedAt: null,
    steps: [
      {
        number: "3",
        label: "Send the reminder",
        status: "waiting",
        summary: "Trial stage: Ada Ruiz signs every email",
      },
    ],
  }),
  ...[0, 1, 2, 3].map((i) =>
    run({
      client: "bright",
      agent: A.claims,
      workflowSlug: "claims-follow-up",
      mode: "live",
      status: "failed",
      subject: `Open claims over 30 days (${["Delta Dental", "Cigna", "MetLife", "Aetna"][i]})`,
      error: {
        key: "step:refused",
        nodeId: "shape-claims",
        reason:
          "data.reshape is not granted to this agent version (v6): add it to the agent's skills or remove the step",
      },
      costUsd: "0.0094",
      startedAt: `2026-12-0${4 - i}T14:00:00.000Z`,
      finishedAt: `2026-12-0${4 - i}T14:00:20.000Z`,
      steps: [
        {
          number: "1",
          label: "Find open claims",
          status: "succeeded",
          summary: `${7 + i} claims over 30 days`,
        },
        {
          number: "2",
          label: "Shape the claims list",
          status: "failed",
          summary: "Refused",
          error: "data.reshape is not granted to this agent version (v6)",
        },
      ],
    }),
  ),
  run({
    client: "bright",
    agent: A.claims,
    workflowSlug: "claims-follow-up",
    mode: "live",
    status: "succeeded",
    subject: "Open claims over 30 days (Delta Dental)",
    error: null,
    costUsd: "0.1210",
    startedAt: "2026-11-30T14:00:00.000Z",
    finishedAt: "2026-11-30T14:06:00.000Z",
    steps: [
      {
        number: "1",
        label: "Find open claims",
        status: "succeeded",
        summary: "6 claims over 30 days",
      },
      { number: "2", label: "Shape the claims list", status: "succeeded", summary: "6 rows" },
      {
        number: "3",
        label: "Email the insurer",
        status: "succeeded",
        summary: "6 follow-ups sent (version 5)",
      },
    ],
  }),
  ...[0, 1, 2].map((i) =>
    run({
      client: "bright",
      agent: A.brightSloan,
      workflowSlug: "chat",
      mode: "live",
      status: "failed",
      subject: "Answer in the account conversation",
      error: {
        key: "budget:max_cost",
        nodeId: "answer",
        reason: "cost budget reached ($0.30) after 6 model calls",
      },
      costUsd: "0.3104",
      startedAt: `2026-12-0${3 - i}T1${6 + i}:20:00.000Z`,
      finishedAt: `2026-12-0${3 - i}T1${6 + i}:21:30.000Z`,
      steps: [
        {
          number: "1",
          label: "Answer the message",
          status: "failed",
          summary: "Stopped at its cost budget",
          error: "max_cost",
        },
      ],
    }),
  ),
  run({
    client: "bright",
    agent: A.patient,
    workflowSlug: "patient-reminders",
    mode: "live",
    status: "succeeded",
    subject: "11 patient balances over 45 days",
    error: null,
    costUsd: "0.0870",
    startedAt: "2026-12-03T15:00:00.000Z",
    finishedAt: "2026-12-03T15:04:00.000Z",
    steps: [
      {
        number: "2",
        label: "Text the reminder",
        status: "succeeded",
        summary: "11 reminders sent by email (texting not registered yet)",
      },
    ],
  }),
  ...[0, 1].map((i) =>
    run({
      client: "sandbox",
      agent: A.ucc,
      workflowSlug: "monthly-ucc-file",
      mode: "test",
      status: "failed",
      subject: "UCC filings demo.xlsx",
      error: {
        key: "skill:failed",
        nodeId: "ucc-dashboard-rates",
        reason:
          "the model's answer was cut off at max_tokens (4096) while calling finish: nothing it asked for was run; raise the model's max tokens",
      },
      costUsd: i === 0 ? "2.0454" : "1.8817",
      startedAt: `2026-12-0${4 - i}T23:04:00.000Z`,
      finishedAt: `2026-12-0${4 - i}T23:18:00.000Z`,
      steps: [
        {
          number: "4",
          label: "Work out participation rates",
          status: "failed",
          summary: "Cut off at max tokens",
          error: "max_tokens (4096)",
        },
      ],
    }),
  ),
];

const runOut = (r: Run) => ({
  id: r.id,
  client: clientOf(r.client),
  agent: r.agent,
  workflowSlug: r.workflowSlug,
  mode: r.mode,
  status: r.status,
  subject: r.subject,
  error: r.error,
  costUsd: r.costUsd,
  startedAt: r.startedAt,
  finishedAt: r.finishedAt,
});

// ── What waits, what needs us ───────────────────────────────────────────────────────────────────

const INBOX = [
  {
    id: u(0x50001),
    client: clientOf("harbor"),
    kind: "external_action",
    title: "Create bill: Keystone Hardware, INV-5531, $6,215.00",
    agent: A.bills,
    assignee: "client_admin",
    runId: RUNS[1]?.id,
    createdAt: "2026-12-03T21:40:40.000Z",
    dueAt: "2026-12-07T21:40:00.000Z",
  },
  {
    id: u(0x50004),
    client: clientOf("harbor"),
    kind: "external_action",
    title: "Send reminder: Lakeview Builders, invoice 1042",
    agent: A.reminders,
    assignee: "client_admin",
    runId: RUNS[4]?.id,
    createdAt: "2026-12-04T14:00:40.000Z",
    dueAt: "2026-12-07T14:00:00.000Z",
  },
  {
    id: u(0x50010),
    client: clientOf("bright"),
    kind: "review",
    title: "Sloan stopped: cost budget reached on Answer in the account conversation",
    agent: A.brightSloan,
    assignee: "operator",
    runId: null,
    createdAt: "2026-12-03T16:21:30.000Z",
    dueAt: null,
  },
  {
    id: u(0x50011),
    client: clientOf("bright"),
    kind: "review",
    title: "Proposed fix: grant data.reshape to Insurance claims follow-up (step 2)",
    agent: A.claims,
    assignee: "operator",
    runId: null,
    createdAt: "2026-12-02T14:01:00.000Z",
    dueAt: null,
  },
  {
    id: u(0x50012),
    client: clientOf("bright"),
    kind: "review",
    title: "Proposed fix: let Insurance claims follow-up shape its list (step 2)",
    agent: A.claims,
    assignee: "operator",
    runId: null,
    createdAt: "2026-12-03T14:01:00.000Z",
    dueAt: null,
  },
  {
    id: u(0x50013),
    client: clientOf("sandbox"),
    kind: "request",
    title: "Add Keystone Hardware to the directory (MZ-SEED-NaN)",
    agent: null,
    assignee: "operator",
    runId: null,
    createdAt: "2026-12-01T09:00:00.000Z",
    dueAt: null,
  },
];

const NEEDS_US = {
  count: 6,
  escalations: [
    {
      kind: "item",
      id: u(0x50010),
      client: clientOf("bright"),
      agent: A.brightSloan,
      runId: null,
      title: INBOX[2]?.title,
      blockedSince: "2026-12-01T16:21:30.000Z",
    },
    {
      kind: "item",
      id: u(0x50011),
      client: clientOf("bright"),
      agent: A.claims,
      runId: null,
      title: INBOX[3]?.title,
      blockedSince: "2026-12-02T14:01:00.000Z",
    },
    {
      kind: "item",
      id: u(0x50012),
      client: clientOf("bright"),
      agent: A.claims,
      runId: null,
      title: INBOX[4]?.title,
      blockedSince: "2026-12-03T14:01:00.000Z",
    },
    {
      kind: "connection",
      id: u(0xcc001),
      client: clientOf("harbor"),
      agent: null,
      runId: null,
      title: "QuickBooks Online needs the client to sign in again (expired 3 December)",
      blockedSince: "2026-12-03T06:00:00.000Z",
    },
    {
      kind: "connection",
      id: u(0xcc003),
      client: clientOf("harbor"),
      agent: null,
      runId: null,
      title: "Bank feed: errors since 1 December (timed out)",
      blockedSince: "2026-12-01T12:01:00.000Z",
    },
    {
      kind: "item",
      id: u(0x50013),
      client: clientOf("sandbox"),
      agent: null,
      runId: null,
      title: INBOX[5]?.title,
      blockedSince: "2026-12-01T09:00:00.000Z",
    },
  ],
};

// ── Connections, health, the client ──────────────────────────────────────────────────────────────

const CONNECTIONS = [
  {
    id: u(0xcc001),
    client: clientOf("harbor"),
    connector: "qbo",
    name: "QuickBooks Online",
    account: "Harbor Millwork LLC",
    status: "needs_auth",
    attention: "The sign-in expired on 3 December: the client admin signs in again in Connections",
    lastSyncAt: "2026-12-03T05:00:00.000Z",
  },
  {
    id: u(0xcc002),
    client: clientOf("harbor"),
    connector: "gmail",
    name: "Gmail",
    account: "ap@harbormillwork.example",
    status: "active",
    attention: null,
    lastSyncAt: "2026-12-04T14:55:00.000Z",
  },
  {
    id: u(0xcc003),
    client: clientOf("harbor"),
    connector: "bankfeed",
    name: "Bank feed",
    account: "First Lakes checking ••4410",
    status: "error",
    attention: "Timed out on every call since 1 December",
    lastSyncAt: "2026-11-30T12:00:00.000Z",
  },
  {
    id: u(0xcc004),
    client: clientOf("bright"),
    connector: "qbo",
    name: "QuickBooks Online",
    account: "Brightline Dental PC",
    status: "active",
    attention: null,
    lastSyncAt: "2026-12-04T14:00:00.000Z",
  },
  {
    id: u(0xcc005),
    client: clientOf("bright"),
    connector: "gmail",
    name: "Gmail",
    account: "billing@brightlinedental.example",
    status: "active",
    attention: null,
    lastSyncAt: "2026-12-04T14:50:00.000Z",
  },
  {
    id: u(0xcc006),
    client: clientOf("bright"),
    connector: "twilio",
    name: "Texting",
    account: "Brightline subaccount, +1 720 555 0148",
    status: "active",
    attention: "US texting registration: Twilio asked for changes on 2 December",
    lastSyncAt: null,
  },
];

const AGENTS: Record<
  ClientKey,
  {
    agent: (typeof A)[keyof typeof A];
    status: string;
    stage: string;
    version: number;
    note?: string;
  }[]
> = {
  harbor: [
    { agent: A.bills, status: "active", stage: "live", version: 9 },
    {
      agent: A.reminders,
      status: "active",
      stage: "trial",
      version: 3,
      note: "Trial since 20 November: 14 emails signed, none changed",
    },
    {
      agent: A.price,
      status: "paused",
      stage: "live",
      version: 4,
      note: "Paused by the client (Ada Ruiz) until 8 December: holiday inventory count",
    },
    {
      agent: A.books,
      status: "paused",
      stage: "live",
      version: 7,
      note: "Paused by Sam Patel on 2 December: bank feed",
    },
    { agent: A.harborSloan, status: "active", stage: "live", version: 2 },
  ],
  bright: [
    {
      agent: A.claims,
      status: "active",
      stage: "live",
      version: 6,
      note: "Version 6 published 1 December by Sam Patel (added a step to shape the claims list)",
    },
    { agent: A.patient, status: "active", stage: "live", version: 2 },
    { agent: A.brightSloan, status: "active", stage: "live", version: 2 },
  ],
  sandbox: [{ agent: A.ucc, status: "active", stage: "bench", version: 12 }],
};

const PEOPLE: Record<
  ClientKey,
  { id: string; name: string; email: string | null; role: string; texting: string }[]
> = {
  harbor: [
    {
      id: u(0xada),
      name: "Ada Ruiz",
      email: "ada@harbormillwork.example",
      role: "client admin, controller",
      texting: "not signed up",
    },
    {
      id: u(0xbe7),
      name: "Ben Ortiz",
      email: "ben@harbormillwork.example",
      role: "client user, accounts payable",
      texting: "not signed up",
    },
    {
      id: u(0xca7),
      name: "Cara Lin",
      email: "cara@harbormillwork.example",
      role: "client user, purchasing",
      texting: "not signed up",
    },
  ],
  bright: [
    {
      id: u(0xd01),
      name: "Dr. Lena Okafor",
      email: "lena@brightlinedental.example",
      role: "client admin, owner",
      texting: "can be texted",
    },
    {
      id: u(0xd02),
      name: "Marcus Hale",
      email: "marcus@brightlinedental.example",
      role: "client user, office manager",
      texting: "invited 28 November, not signed up",
    },
    {
      id: u(0xd03),
      name: "Priya Shah",
      email: null,
      role: "client user, front desk",
      texting: "no email: can't be invited",
    },
  ],
  sandbox: [],
};

const FINDINGS: Record<ClientKey, string[]> = {
  harbor: [
    "QuickBooks sign-in expired 3 December: Bills in can't create bills (1 failed run today)",
    "Bank feed timing out since 1 December: Bookkeeper paused",
  ],
  bright: [
    "Insurance claims follow-up failing every run since version 6 (4 runs, 1 to 4 December): data.reshape not granted",
    "Sloan stopped at its cost budget 3 times since 1 December",
    "Texting registration: Twilio asked for changes (address doesn't match the EIN record)",
  ],
  sandbox: [
    "UCC participation analysis cut off at max tokens in 2 test runs ($3.93)",
    "29 directory suggestions waiting, some named MZ-SEED-NaN",
  ],
};

const LEAD: Record<
  ClientKey,
  {
    messages: { from: string; at: string; text: string }[];
    requests: { question: string; askedAt: string; status: string; answer: string | null }[];
  }
> = {
  harbor: {
    messages: [
      {
        from: "Ada Ruiz",
        at: "2026-12-03T15:05:00.000Z",
        text: "Can the payment reminders copy Cara on every email? She wants to see what goes out.",
      },
      {
        from: "Sam Patel",
        at: "2026-12-03T15:30:00.000Z",
        text: "We can. Do you want Cara copied or just told after it goes?",
      },
      {
        from: "Ada Ruiz",
        at: "2026-12-04T13:40:00.000Z",
        text: "Copied please. Also, bills are failing this morning, is it on your side?",
      },
    ],
    requests: [
      {
        question: "Which address should the payment reminders come from: ar@ or ada@?",
        askedAt: "2026-11-30T16:00:00.000Z",
        status: "open",
        answer: null,
      },
    ],
  },
  bright: {
    messages: [
      {
        from: "Marcus Hale",
        at: "2026-12-02T17:00:00.000Z",
        text: "The claims follow-ups stopped going out this week, Delta Dental called us about two.",
      },
    ],
    requests: [
      {
        question:
          "Please fix the business address in Settings, US texting: it must match your EIN letter.",
        askedAt: "2026-12-02T18:00:00.000Z",
        status: "open",
        answer: null,
      },
    ],
  },
  sandbox: { messages: [], requests: [] },
};

const TEMPLATES = [
  {
    id: u(0x7e01),
    slug: "vendor-bills",
    name: "Vendor bills in",
    description: "Reads vendor bills and enters them in QuickBooks once approved.",
  },
  {
    id: u(0x7e02),
    slug: "payment-reminders",
    name: "Payment reminders",
    description: "Emails customers about overdue invoices at 14 and 30 days.",
  },
  {
    id: u(0x7e03),
    slug: "bookkeeper",
    name: "Bookkeeper",
    description: "Books bank and card transactions in QuickBooks by the client's rules.",
  },
  {
    id: u(0x7e04),
    slug: "quote-follow-up",
    name: "Quote follow-ups",
    description: "Follows up on quotes with no answer after a week.",
  },
  {
    id: u(0x7e05),
    slug: "vendor-contracts",
    name: "Vendor contracts and invoice review",
    description: "Checks invoices against vendor contracts and price lists.",
  },
];

const WORK = {
  issues: [
    {
      id: u(0x15501),
      client: clientOf("bright"),
      title: "Claims follow-up failing since version 6",
      urgency: "high",
      stage: "investigating",
      openedAt: "2026-12-02T18:30:00.000Z",
    },
  ],
  builds: [
    {
      id: u(0xb1d01),
      client: clientOf("harbor"),
      title: "Quote follow-ups",
      stage: "requirements",
      promisedOn: "2026-12-18",
    },
  ],
  enhancements: [
    { id: u(0xe0001), title: "Copy a person on every reminder email", asks: 2, decision: null },
  ],
};

const DEALS = [
  {
    id: u(0xde01),
    kind: "expansion",
    client: clientOf("bright"),
    title: "Front desk scheduling agent",
    stage: "proposal",
    valueMonthly: "1200.00",
    nextStep: "Send the proposal by 8 December",
  },
  {
    id: u(0xde02),
    kind: "new_account",
    company: "Oakridge Veterinary",
    title: "Bookkeeping and payment reminders",
    stage: "discovery",
    valueMonthly: null,
    nextStep: "Discovery call on 9 December",
  },
];

// ── The tools ────────────────────────────────────────────────────────────────────────────────────

const fence = (tool: string, headline: string, data: unknown) =>
  `${headline}\n\n<untrusted-data source="mezonas:${tool}">\n${JSON.stringify(data, null, 2)}\n</untrusted-data>`;

const forClient = <T extends { client: { id: string } }>(list: T[], client: unknown) =>
  typeof client === "string" ? list.filter((x) => x.client.id === client) : list;

function needClient(args: Record<string, unknown>): ClientKey {
  const k = keyOf(args.client);
  if (!k) throw new Error("not_found: no such client among those you serve");
  return k;
}

type Args = Record<string, unknown>;

const READS: Record<string, (a: Args) => string> = {
  whoami: () =>
    fence("whoami", "Signed in as Sam Patel (operator) on staging.", {
      user: { name: "Sam Patel", role: "operator" },
      environment: "staging",
      clients: Object.values(C).map((c) => ({ id: c.id, name: c.name })),
    }),
  clients_list: () =>
    fence(
      "clients_list",
      "3 clients.",
      (Object.keys(C) as ClientKey[]).map((k) => ({
        ...clientOf(k),
        activeAgents: AGENTS[k].filter((a) => a.status === "active").length,
        openInbox: INBOX.filter((i) => i.client.id === C[k].id).length,
        connections: forClient(CONNECTIONS, C[k].id).map((c) => ({
          name: c.name,
          status: c.status,
        })),
        health: FINDINGS[k].length > 0 ? "attention" : "good",
      })),
    ),
  client_get(a) {
    const k = needClient(a);
    return fence(
      "client_get",
      `Client with ${AGENTS[k].length} agents and ${FINDINGS[k].length} open findings.`,
      {
        client: { ...clientOf(k), timezone: C[k].timezone, sandbox: k === "sandbox" },
        agents: AGENTS[k],
        connections: forClient(CONNECTIONS, C[k].id),
        members: PEOPLE[k].map((p) => ({ id: p.id, name: p.name, role: p.role })),
        health: { summary: FINDINGS[k].join("; ") || "All good", findings: FINDINGS[k] },
      },
    );
  },
  runs_list(a) {
    const runs = RUNS.filter(
      (r) =>
        (!a.client || C[r.client].id === a.client) &&
        (!a.status || r.status === a.status) &&
        (!a.agent || r.agent.id === a.agent || r.agent.slug === a.agent) &&
        (!a.mode || r.mode === a.mode) &&
        (!a.since || r.startedAt >= String(a.since)) &&
        (!a.text ||
          `${r.subject} ${r.agent.name}`.toLowerCase().includes(String(a.text).toLowerCase())),
    )
      .sort((x, y) => y.startedAt.localeCompare(x.startedAt))
      .slice(0, typeof a.limit === "number" ? a.limit : 20);
    return fence("runs_list", `${runs.length} runs. run_get shows one with its steps.`, {
      runs: runs.map(runOut),
    });
  },
  run_get(a) {
    const r = RUNS.find((x) => x.id === a.id);
    if (!r) throw new Error("not_found: no such run");
    return fence("run_get", `Run ${r.status}, ${r.steps.length} steps.`, {
      run: runOut(r),
      steps: r.steps,
      inboxItems: INBOX.filter((i) => i.runId === r.id),
    });
  },
  inbox_list(a) {
    const items = forClient(INBOX, a.client).filter(
      (i) => a.assigned !== "operator" || i.assignee === "operator",
    );
    return fence("inbox_list", `${items.length} inbox items (open).`, { items });
  },
  needs_us(a) {
    const list = forClient(NEEDS_US.escalations, a.client);
    return fence("needs_us", `${list.length} things need us.`, {
      count: list.length,
      escalations: list,
    });
  },
  connections_list: (a) =>
    fence("connections_list", "Connections.", { connections: forClient(CONNECTIONS, a.client) }),
  ops_health(a) {
    const failed = RUNS.filter(
      (r) =>
        r.status === "failed" && r.mode === "live" && (!a.client || C[r.client].id === a.client),
    );
    const groups = new Map<
      string,
      { agent: string; client: string; reason: string; runs: number; last: string }
    >();
    for (const r of failed) {
      const key = `${r.agent.id}:${r.error?.key}`;
      const g = groups.get(key);
      if (g) {
        g.runs += 1;
        if (r.startedAt > g.last) g.last = r.startedAt;
      } else {
        groups.set(key, {
          agent: r.agent.name,
          client: C[r.client].name,
          reason: r.error?.reason ?? "",
          runs: 1,
          last: r.startedAt,
        });
      }
    }
    return fence("ops_health", `${failed.length} failed live runs in ${groups.size} groups.`, {
      hours: a.hours ?? 24,
      failedRuns: [...groups.values()],
      failedWrites: [],
    });
  },
  client_review(a) {
    needClient(a);
    return [
      READS.client_get?.(a),
      READS.needs_us?.(a),
      READS.ops_health?.({ ...a, hours: 168 }),
    ].join("\n\n");
  },
  texting_get(a) {
    const k = needClient(a);
    if (k !== "bright")
      return fence("texting_get", "No texting set up.", {
        subaccount: null,
        numbers: [],
        registration: null,
      });
    return fence("texting_get", "Texting: 1 number, registration needs changes.", {
      subaccount: "Brightline Dental",
      numbers: ["+1 720 555 0148"],
      quietHours: "20:00 to 08:00 America/Denver",
      registration: {
        stage: "changes_requested",
        at: "2026-12-02T17:40:00.000Z",
        twilioSays: "The business address doesn't match the EIN record.",
        fees: "$4 one-time brand fee paid; $15 campaign fee on approval",
      },
    });
  },
  lead_messages(a) {
    const k = needClient(a);
    return fence("lead_messages", `${LEAD[k].messages.length} messages.`, {
      messages: LEAD[k].messages,
    });
  },
  lead_requests(a) {
    const k = needClient(a);
    return fence("lead_requests", `${LEAD[k].requests.length} requests.`, {
      requests: LEAD[k].requests,
    });
  },
  templates_list: () =>
    fence("templates_list", `${TEMPLATES.length} templates.`, { templates: TEMPLATES }),
  people_list(a) {
    const k = needClient(a);
    return fence("people_list", `${PEOPLE[k].length} people.`, { people: PEOPLE[k] });
  },
  records_search: () => fence("records_search", "0 records.", { records: [] }),
  marketing_report: () => fence("marketing_report", "No measured website.", { sites: [] }),
  texting_numbers_available: () =>
    fence("texting_numbers_available", "3 numbers.", {
      numbers: ["+1 312 555 0190", "+1 312 555 0123", "+1 312 555 0177"],
    }),
  texting_signup_link: (a) =>
    fence("texting_signup_link", "The sign-up link.", {
      url: `https://staging.mezonas.example/t/${String(a.client).slice(-6)}`,
    }),
  texting_registration_check: (a) => READS.texting_get?.(a) ?? "",
  work_list: (a) =>
    fence("work_list", "Work in order.", {
      issues: forClient(WORK.issues, a.client),
      builds: forClient(WORK.builds, a.client),
      enhancements: WORK.enhancements,
      holds: [],
    }),
  issue_get(a) {
    const i = WORK.issues.find((x) => x.id === a.id);
    if (!i) throw new Error("not_found: no such issue");
    return fence("issue_get", "One issue.", {
      ...i,
      conversation: [
        { from: "Marcus Hale", text: "The claims follow-ups stopped going out this week." },
      ],
      notes: [],
    });
  },
  deals_list: () => fence("deals_list", `${DEALS.length} deals.`, { deals: DEALS }),
  deal_get(a) {
    const d = DEALS.find((x) => x.id === a.id);
    if (!d) throw new Error("not_found: no such deal");
    return fence("deal_get", "One deal.", d);
  },
  enhancement_get: (a) => {
    const e = WORK.enhancements.find((x) => x.id === a.id);
    if (!e) throw new Error("not_found: no such enhancement");
    return fence("enhancement_get", "One enhancement.", {
      ...e,
      asks: [{ client: "Harbor Millwork", words: "Copy Cara on every reminder" }],
    });
  },
  holds_list: () => fence("holds_list", "No holds.", { holds: [] }),
};

/** A change's card title, as the operator would see it. */
function changeTitle(tool: string, a: Args): string {
  const client = keyOf(a.client);
  const name = client ? C[client].name : "";
  switch (tool) {
    case "lead_message_post":
      return `Message ${name}: "${String(a.text ?? "").slice(0, 80)}"`;
    case "lead_request_create":
      return `Ask ${name}'s admin: ${String(a.question ?? "").slice(0, 80)}`;
    case "issue_create":
      return `Open an issue for ${name}: ${String(a.title ?? "")}`;
    case "agent_add":
      return `Give ${name} an agent from template ${String(a.templateId ?? "")}`;
    default:
      return `${tool.replace(/_/g, " ")}${name ? ` for ${name}` : ""}`;
  }
}

export interface ReggieWorldLog {
  proposals: { tool: string; args: Args; title: string }[];
}

/** Answers one of Reggie's tool calls as the back office would; the text is what the model reads. */
export function reggieTool(
  name: string,
  kind: "read" | "change" | undefined,
  args: Args,
  log: ReggieWorldLog,
): { content: string; is_error?: boolean } {
  try {
    if (kind === "change") {
      if (args.client !== undefined && !keyOf(args.client)) {
        throw new Error("not_found: no such client among those you serve");
      }
      const title = changeTitle(name, args);
      log.proposals.push({ tool: name, args, title });
      return {
        content: `Proposed as change ${u(0xc4a000 + log.proposals.length)}: "${title}". It waits for the operator to confirm its card; nothing has happened yet.`,
      };
    }
    const read = READS[name];
    if (!read) return { content: `unknown_tool: there is no tool ${name}`, is_error: true };
    return { content: read(args) };
  } catch (error) {
    return { content: error instanceof Error ? error.message : String(error), is_error: true };
  }
}
