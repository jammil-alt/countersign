// C2 the agent page (`/agents/:id`, Review 1): a header with its state and Pause, then three tabs.
// This month's figures sit above the tabs. Overview: its recent runs beside what waits on you from
// it, then its own view and upload for an agent that reads documents. Runs: its runs.
// Agent settings: what it does, when it runs, how to reach it, what it can reach, and who it contacts. The client admin pauses and resumes it (a pause we
// made is ours to lift); Run now starts a workflow from its form. Never a bundle or a cost.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders, AppRoutes } from "../../App";
import { EN } from "../../i18n/i18n";
import { connectionSummary, connectorCard, NO_CONNECTORS } from "../../test/connectors";
import { CLIENT_SESSION, fakeApi, Reply, tableService, tableView } from "../../test/fixtures";
import { formFields, triggerWords } from "./Agent";

const SVC = "00000000-0000-4000-8000-00000000b001";
const RUN = "00000000-0000-4000-8000-0000000f1001";
const OLD_RUN = "00000000-0000-4000-8000-0000000f1000";
const QBO = "00000000-0000-4000-8000-0000000a1001";
const NEW_RUN = "00000000-0000-4000-8000-0000000f1009";

const runs = (o: Partial<Record<string, number>> = {}) => ({
  total: 0,
  succeeded: 0,
  failed: 0,
  cancelled: 0,
  waiting: 0,
  going: 0,
  ...o,
});

const DETAIL = {
  service: {
    id: SVC,
    name: "Pia",
    description: "Checks every vendor invoice against your price history.",
    status: "active",
    instructions: "never shown",
  },
  thisMonth: {
    from: "2026-11-01",
    to: "2026-11-04",
    runs: runs({ total: 2, succeeded: 1, waiting: 1 }),
    documentsRead: 3,
    actions: 1,
    costUsd: "0.4000",
  },
  recentRuns: [
    {
      id: OLD_RUN,
      service: { id: SVC, name: "Pia" },
      status: "succeeded",
      startedAt: "2026-11-03T10:00:00.000Z",
      finishedAt: "2026-11-03T10:03:00.000Z",
    },
  ],
  packs: [],
};

const TABLE = tableView({
  services: [
    tableService(SVC, "Pia", {
      now: {
        runId: RUN,
        status: "running",
        step: { index: 2, total: 3, label: "Match items" },
        since: "2026-11-06T09:08:00.000Z",
        waitingOnYou: false,
      },
    }),
  ],
  recent: [
    {
      runId: RUN,
      service: { id: SVC, name: "Pia" },
      label: "Read the invoice",
      summary: "Read 14 line items",
      sources: [],
      at: "2026-11-06T09:09:00.000Z",
    },
    {
      runId: OLD_RUN,
      service: { id: SVC, name: "Pia" },
      label: "Looked for the bill",
      summary: "Looked for the bill in QuickBooks",
      sources: [],
      at: "2026-11-03T10:01:00.000Z",
    },
    {
      runId: OLD_RUN,
      service: { id: SVC, name: "Pia" },
      label: "Checked the bill",
      summary: "Checked the bill against the invoice",
      sources: [],
      at: "2026-11-03T10:02:00.000Z",
    },
  ],
});

const RUN_VIEW = {
  run: {
    id: RUN,
    service: { id: SVC, name: "Pia" },
    status: "running",
    startedAt: "2026-11-06T09:08:00.000Z",
    finishedAt: null,
  },
  steps: [
    {
      id: "s1",
      label: "Read the invoice",
      status: "succeeded",
      summary: "14 of 14 read",
      sources: [],
      startedAt: "2026-11-06T09:08:00.000Z",
      finishedAt: "2026-11-06T09:09:00.000Z",
    },
    {
      id: "s2",
      label: "Match items",
      status: "running",
      summary: null,
      sources: [],
      startedAt: "2026-11-06T09:09:00.000Z",
      finishedAt: null,
    },
    {
      id: "s3",
      label: "Update item costs",
      status: "pending",
      summary: null,
      sources: [],
      startedAt: null,
      finishedAt: null,
    },
  ],
  approvals: [],
  actions: [],
};

/** Connectors as the portal lists them: QuickBooks used by Pia, and Gmail Pia still needs. */
const CONNECTORS = {
  ...NO_CONNECTORS,
  connected: [
    connectorCard({
      connector: "qbo",
      name: "QuickBooks Online",
      connections: [
        connectionSummary({
          id: QBO,
          // The company's name; never the QuickBooks realm id (9341455130122716).
          accountName: "Harbor Millwork",
          usedBy: [{ id: SVC, name: "Pia" }],
        }),
      ],
    }),
  ],
  waiting: [
    {
      agent: { id: SVC, name: "Pia" },
      connector: "gmail",
      connectorName: "Gmail",
      kind: "not_connected" as const,
      words: "Pia: connect Gmail",
    },
  ],
};

const trigger = (o: Record<string, unknown>) => ({
  job: "Check invoices",
  type: "event",
  event: null,
  cron: null,
  tz: null,
  skipsHolidays: false,
  clientCanRun: false,
  channels: [],
  lastStartedAt: null,
  ...o,
});

const TRIGGERS = {
  commandName: "pia",
  triggers: [
    trigger({ event: "document.extracted", lastStartedAt: "2026-11-06T09:08:00.000Z" }),
    trigger({
      job: "Weekly price review",
      type: "schedule",
      cron: "0 8 * * 1",
      skipsHolidays: true,
    }),
  ],
};

const CHANNELS = {
  account: [],
  agents: [
    {
      agentId: SVC,
      name: "Pia",
      channels: [
        {
          kind: "email",
          connectionId: "c1",
          connector: "resend",
          address: "pia.harbor-millwork-abc@in.mezonas.com",
          source: "agent",
        },
      ],
    },
  ],
};

const control = (pause: unknown = null) => ({
  services: [
    {
      id: SVC,
      name: "Pia",
      status: pause ? "paused" : "active",
      stage: "live",
      pause,
      accountAgent: false,
    },
  ],
});

const base = {
  "GET /api/session": () => ({ ...CLIENT_SESSION, lead: { name: "Ana Ruiz" } }),
  "GET /api/overview": () => new Reply(404, {}),
  "GET /api/feedback/status": () => ({ enabled: false }),
  [`GET /api/services/${SVC}`]: () => DETAIL,
  "GET /api/runs": () => ({ runs: DETAIL.recentRuns }),
  "GET /api/inbox": () => ({ items: [] }),
  [`GET /api/services/${SVC}/triggers`]: () => TRIGGERS,
  "GET /api/settings/channels": () => CHANNELS,
};

function inboxItem(id: string, serviceId: string, title: string) {
  return {
    id,
    kind: "external_action",
    title,
    payload: {},
    status: "open",
    runId: null,
    dueAt: null,
    createdAt: "2026-11-06T09:00:00.000Z",
    resolvedAt: null,
    resolvedBy: null,
    service: { id: serviceId, name: serviceId === SVC ? "Pia" : "Cole" },
  };
}

function renderAt(path: string, api: ReturnType<typeof fakeApi>) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders client={api.client}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
}

describe("the agent page", () => {
  it("opens on its own view, what it is doing now and its latest work; runs and access are tabs", async () => {
    const asked: (string | null)[] = [];
    const api = fakeApi({
      ...base,
      "GET /api/runs": ({ url }) => {
        asked.push(url.searchParams.get("agents"));
        return {
          runs: DETAIL.recentRuns.map((r) => ({
            ...r,
            subject: {
              kind: "document",
              vendor: "Northline Panel Supply",
              number: "20418",
              filename: null,
            },
          })),
        };
      },
      "GET /api/inbox": () => ({
        items: [
          inboxItem("i1", SVC, "Approve the bill for Northline Panel Supply"),
          inboxItem("i2", "other", "Someone else's"),
          // A go-live sign-off: its trial in numbers and what approving does, under its title.
          {
            ...inboxItem("i3", SVC, "Pia going live"),
            kind: "approval",
            payload: {
              goLive: {
                agentId: SVC,
                summary: { runs: 4, failed: 1, changesMade: 2, signed: 2, rejected: 0 },
                text: "In its trial: 4 runs (1 failed), 2 changes made, 2 approved, 0 rejected.",
                ask: "Approve and it works on its own within the permissions you set.",
              },
            },
          },
        ],
      }),
      "GET /api/table": () => TABLE,
      [`GET /api/runs/${RUN}`]: () => RUN_VIEW,
      "GET /api/portal/connectors": () => CONNECTORS,
      "GET /api/controls": () => control(),
      [`GET /api/services/${SVC}/view`]: () => ({
        service: { id: SVC, name: "Pia" },
        kpis: [
          {
            id: "k1",
            label: "Overcharges caught",
            period: "month",
            format: "money",
            value: "3940.00",
            display: "$3,940.00",
            currency: "USD",
            sources: [],
            from: "2026-11-01",
            to: "2026-11-04",
          },
        ],
        panels: [],
      }),
    });
    const { container } = renderAt(`/agents/${SVC}`, api);
    expect(await screen.findByRole("heading", { name: "Pia" })).toBeInTheDocument();
    expect(screen.getByText(DETAIL.service.description)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId("agent-state")).toHaveTextContent("Working"));
    // No Weekly Table or Sloan buttons; the lead is in the avatar menu, not here.
    expect(screen.queryByRole("link", { name: "Ask Sloan" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Open the Weekly Table" })).toBeNull();
    expect(screen.queryByTestId("agent-lead")).toBeNull();
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Runs" })).toHaveAttribute(
      "href",
      `/agents/${SVC}/runs`,
    );
    expect(
      within(screen.getByRole("main")).getByRole("link", { name: "Agent settings" }),
    ).toHaveAttribute("href", `/agents/${SVC}/settings`);
    // It reads no documents: no upload here.
    expect(screen.queryByTestId("agent-documents")).toBeNull();

    // Overview: its recent runs on the left, titled by what they are about, with all of them a
    // click away; what waits on you from it on the right, opening in the Inbox.
    const recent = await screen.findByTestId(`agent-recent-run-${OLD_RUN}`);
    expect(recent).toHaveTextContent("Northline Panel Supply · Invoice 20418");
    expect(recent).toHaveTextContent("Took 3 min");
    expect(within(recent).getByRole("link")).toHaveAttribute("href", `/runs/${OLD_RUN}`);
    expect(screen.getByTestId("agent-recent-all")).toHaveAttribute("href", `/agents/${SVC}/runs`);
    const action = await screen.findByTestId("agent-action-i1");
    expect(action).toHaveTextContent("Approve the bill for Northline Panel Supply");
    expect(within(action).getByRole("link", { name: "Review and approve" })).toHaveAttribute(
      "href",
      "/inbox?item=i1",
    );
    expect(action).toHaveTextContent("Asked");
    // Another agent's item is not this one's.
    expect(screen.queryByTestId("agent-action-i2")).toBeNull();
    expect(screen.getByTestId("agent-action-i3-line")).toHaveTextContent(
      "In its trial: 4 runs (1 failed), 2 changes made, 2 approved, 0 rejected. Approve and it works on its own",
    );
    // Its id, under what it does, to copy (owner, 2026-12-01).
    expect(screen.getByTestId("agent-id")).toHaveTextContent(SVC);
    // The runs sit beside the action items, not under them.
    expect(screen.getByTestId("agent-recent").closest(".ui-split__main")).not.toBeNull();
    expect(screen.getByTestId("agent-actions").closest(".ui-split__rail")).not.toBeNull();

    // Its own figures come first, above the tabs: this month's, as a strip of tiles with its
    // template's KPIs, and the full report a click away. No pack reports: no empty block of its own.
    expect(screen.queryByTestId("agent-own-view")).toBeNull();
    const month = screen.getByTestId("agent-month");
    expect(
      month.compareDocumentPosition(
        within(screen.getByRole("main")).getByRole("link", { name: "Overview" }),
      ),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(within(month).getByTestId("agent-full-report")).toHaveAttribute(
      "href",
      `/reports?service=${SVC}`,
    );
    expect(await screen.findByTestId("agent-kpi-k1")).toHaveTextContent(
      "Overcharges caught$3,940.00",
    );
    const runsTile = screen.getByTestId("portal-service-runs");
    expect(runsTile).toHaveTextContent("Runs21 done, 1 waiting on you");
    expect(runsTile).toHaveAttribute("href", `/agents/${SVC}/runs`);
    // A run done this month: its accent is positive, beside its words.
    expect(runsTile).toHaveAttribute("data-tone", "positive");
    expect(screen.getByTestId("portal-service-documents")).toHaveTextContent("Documents read3");
    // Nothing waits on you from it, and it changed nothing: those tiles are left out.
    expect(screen.queryByTestId("agent-kpi-waiting")).toBeNull();
    expect(screen.queryByTestId("agent-reach")).toBeNull();

    // Runs: its runs, the list filtered to it; the figures stay above.
    await userEvent.click(within(screen.getByRole("main")).getByRole("link", { name: "Runs" }));
    const row = await screen.findByTestId(`portal-service-run-${OLD_RUN}`);
    expect(screen.getByTestId("agent-month")).toBeInTheDocument();
    expect(within(row).getByRole("link")).toHaveAttribute("href", `/runs/${OLD_RUN}`);
    expect(row).toHaveTextContent("Took 3 min");
    expect(row).toHaveTextContent("Done");
    expect(asked).toContain(SVC);

    // Agent settings: what it does and its jobs, when it runs, how to reach it, and what it can
    // reach, verb by verb (changes are made on Accounts).
    await userEvent.click(
      within(screen.getByRole("main")).getByRole("link", { name: "Agent settings" }),
    );
    const about = await screen.findByTestId("agent-about");
    expect(about).toHaveTextContent("What Pia does");
    expect(about).toHaveTextContent(DETAIL.service.description);
    expect(await within(about).findByTestId("agent-jobs")).toHaveTextContent(
      "Check invoicesWeekly price review",
    );
    expect(await screen.findByTestId("agent-trigger-0")).toHaveTextContent(
      "When a document has been read",
    );
    expect(screen.getByTestId("agent-trigger-0")).toHaveTextContent("Last started");
    expect(screen.getByTestId("agent-trigger-1")).toHaveTextContent(
      "Every Monday at 08:00Weekly price review · Skips holidaysNot started yet",
    );
    const contact = await screen.findByTestId("agent-contact");
    expect(contact).toHaveTextContent("pia.harbor-millwork-abc@in.mezonas.com");
    expect(within(contact).getByTestId("agent-contact-command")).toHaveTextContent("/pia");
    // Connectors C5: the connectors it uses, Ready or what it needs, each opening the connector's
    // page with this agent picked; what it may do per record type is on that page.
    const reach = await screen.findByTestId("agent-reach-qbo");
    expect(reach).toHaveTextContent("QuickBooks Online · Harbor Millwork");
    expect(reach).toHaveAttribute("href", `/connectors/qbo?for=${SVC}`);
    expect(within(reach).getByTestId("agent-reach-qbo-state")).toHaveTextContent("Ready");
    const gmail = screen.getByTestId("agent-reach-gmail");
    expect(gmail).toHaveTextContent("Pia: connect Gmail");
    expect(within(gmail).getByTestId("agent-reach-gmail-state")).toHaveTextContent(
      "Needs something",
    );
    expect(gmail).toHaveAttribute("href", `/connectors/gmail?for=${SVC}`);
    expect(screen.queryByTestId(`agent-reach-qbo-update`)).toBeNull();
    // Never the bundle, the instructions or the cost.
    expect(container.textContent).not.toMatch(/0\.4000|never shown/);
  });

  // QA round 1: the header, Right now and History agree on a run waiting on your approval.
  it("shows a run waiting on your approval as waiting on you everywhere, with its wait apart", async () => {
    const waiting = {
      id: RUN,
      service: { id: SVC, name: "Pia" },
      status: "running",
      startedAt: "2026-11-05T23:44:00.000Z",
      finishedAt: null,
      waitingOnYou: true,
      waitedMs: 21 * 3_600_000,
    };
    const api = fakeApi({
      ...base,
      "GET /api/table": () =>
        tableView({
          services: [
            tableService(SVC, "Pia", {
              now: {
                runId: RUN,
                status: "running",
                step: { index: 3, total: 4, label: "Itemize the bill" },
                since: "2026-11-06T00:44:00.000Z",
                waitingOnYou: true,
              },
              runsNow: { running: 0, waitingOnYou: 1 },
            }),
          ],
        }),
      [`GET /api/services/${SVC}`]: () => ({
        ...DETAIL,
        recentRuns: [
          waiting,
          {
            ...DETAIL.recentRuns[0],
            startedAt: "2026-11-03T10:00:00.000Z",
            finishedAt: "2026-11-04T08:00:00.000Z",
            waitingOnYou: false,
            waitedMs: 21 * 3_600_000,
          },
        ],
      }),
      [`GET /api/runs/${RUN}`]: () => ({ ...RUN_VIEW, run: waiting }),
      "GET /api/runs": () => ({
        runs: [
          waiting,
          {
            ...DETAIL.recentRuns[0],
            startedAt: "2026-11-03T10:00:00.000Z",
            finishedAt: "2026-11-04T08:00:00.000Z",
            waitingOnYou: false,
            waitedMs: 21 * 3_600_000,
          },
        ],
      }),
      "GET /api/portal/connectors": () => CONNECTORS,
      "GET /api/controls": () => control(),
    });
    renderAt(`/agents/${SVC}`, api);
    await waitFor(() =>
      expect(screen.getByTestId("agent-state")).toHaveTextContent("Waiting on you"),
    );
    expect(await screen.findByTestId(`agent-recent-run-${RUN}-state`)).toHaveTextContent(
      "Waiting on you",
    );
    await userEvent.click(within(screen.getByRole("main")).getByRole("link", { name: "Runs" }));
    const row = await screen.findByTestId(`portal-service-run-${RUN}`);
    expect(within(row).getByTestId(`portal-service-run-${RUN}-state`)).toHaveAttribute(
      "data-state",
      "waiting",
    );
    expect(row).not.toHaveTextContent("Running");
    // Took is the working time: 22 h in all, 21 of them waiting on you.
    const old = screen.getByTestId(`portal-service-run-${OLD_RUN}`);
    expect(old).toHaveTextContent("Took 1 h");
    expect(old).toHaveTextContent("Waited 21 h on you");
  });

  it("filters its recent runs by status", async () => {
    const asked: (string | null)[] = [];
    const api = fakeApi({
      ...base,
      "GET /api/runs": ({ url }) => {
        asked.push(url.searchParams.get("statuses"));
        return { runs: url.searchParams.get("statuses") ? [] : DETAIL.recentRuns };
      },
    });
    renderAt(`/agents/${SVC}`, api);
    expect(await screen.findByTestId(`agent-recent-run-${OLD_RUN}`)).toBeInTheDocument();
    await userEvent.click(screen.getByTestId("agent-recent-filter-notFinished"));
    expect(await screen.findByTestId("agent-recent")).toHaveTextContent("No runs match.");
    expect(asked).toContain("failed,cancelled");
  });

  it("still shows the agent when only its own route answers", async () => {
    const api = fakeApi(base);
    renderAt(`/services/${SVC}`, api);
    expect(await screen.findByRole("heading", { name: "Pia" })).toBeInTheDocument();
    expect(screen.getByTestId("agent-state")).toHaveTextContent("Ready");
    // Its runs still list; nothing waits on you from it, and the column says so.
    expect(await screen.findByTestId(`agent-recent-run-${OLD_RUN}`)).toBeInTheDocument();
    expect(await screen.findByTestId("agent-actions")).toHaveTextContent(
      "Nothing waits on you from Pia.",
    );
    expect(screen.queryByTestId("agent-reach")).toBeNull();
  });

  it("offers upload, the latest documents and forwarding to an agent that reads documents", async () => {
    const api = fakeApi({
      ...base,
      [`GET /api/services/${SVC}`]: () => ({ ...DETAIL, readsDocuments: true }),
      "GET /api/documents": () => ({ documents: [] }),
      "GET /api/connections/upload/forwarding": () => ({
        forwarding: {
          available: true,
          address: "ap-7f3k@in.mezonas.com",
          allowedSenders: [],
          accepted: 0,
          dropped: 0,
          lastReceivedAt: null,
          lastDroppedAt: null,
          lastDropReason: null,
        },
      }),
    });
    renderAt(`/agents/${SVC}`, api);
    const docs = await screen.findByTestId("agent-documents");
    expect(within(docs).getByTestId("portal-upload-drop")).toBeInTheDocument();
    expect(await within(docs).findByTestId("portal-forwarding-address")).toHaveTextContent(
      "ap-7f3k@in.mezonas.com",
    );
    expect(within(docs).getByRole("link", { name: "All documents" })).toHaveAttribute(
      "href",
      "/upload",
    );
  });

  it("shows the client admin who it contacts on Agent settings, reached from the old Access address", async () => {
    const api = fakeApi({
      ...base,
      "GET /api/portal/connectors": () => CONNECTORS,
      "GET /api/controls": () => control(),
      "GET /api/people": () => ({
        items: [
          {
            agentId: SVC,
            agentName: "Pia",
            roles: [
              { role: "supplier", description: "Who quotes our sheet goods", required: false },
            ],
            people: {},
            missing: [],
            contacts: [],
          },
          {
            agentId: "00000000-0000-4000-8000-00000000b009",
            agentName: "Cole",
            roles: [],
            people: {},
            missing: [],
            contacts: [],
          },
        ],
      }),
    });
    renderAt(`/agents/${SVC}/access`, api);
    const contacts = await screen.findByTestId("agent-contacts");
    // The heading names the agent once its name has loaded (a separate call): wait for it.
    await waitFor(() => expect(contacts).toHaveTextContent("Who Pia contacts"));
    expect(await within(contacts).findByTestId(`people-${SVC}`)).toBeInTheDocument();
    expect(within(contacts).queryByText("Cole")).toBeNull();
  });

  it("shows not found for an agent that isn't the client's", async () => {
    const api = fakeApi({
      ...base,
      [`GET /api/services/${SVC}`]: () =>
        new Reply(404, { error: { code: "not_found", message: "service not found" } }),
    });
    renderAt(`/agents/${SVC}`, api);
    // A calm dead end with the way home, never "Try again".
    const end = await screen.findByTestId("error-not-found");
    expect(end).toHaveTextContent("We couldn't find this agent.");
    expect(within(end).getByTestId("error-back")).toHaveAttribute("href", "/");
    expect(screen.queryByText("Try again")).toBeNull();
  });

  it("lets the client admin pause it with a reason, and resume their own pause", async () => {
    const sent: { path: string; body: unknown }[] = [];
    let pause: unknown = null;
    const api = fakeApi({
      ...base,
      "GET /api/table": () => TABLE,
      "GET /api/controls": () => control(pause),
      [`POST /api/services/${SVC}/pause`]: ({ init }) => {
        const body = JSON.parse(String(init.body));
        sent.push({ path: "pause", body });
        pause = {
          side: "client",
          reason: body.reason,
          at: "2026-11-06T10:00:00.000Z",
          until: null,
          canResume: true,
        };
        return { service: control(pause).services[0] };
      },
      [`POST /api/services/${SVC}/resume`]: () => {
        sent.push({ path: "resume", body: null });
        pause = null;
        return { service: control().services[0], missedEvents: 0, missed: null };
      },
    });
    renderAt(`/agents/${SVC}`, api);
    await userEvent.click(await screen.findByTestId("agent-pause"));
    expect(screen.getByTestId("agent-pause-confirm")).toBeDisabled();
    await userEvent.type(screen.getByTestId("agent-pause-reason"), "Year-end close");
    await userEvent.click(screen.getByTestId("agent-pause-confirm"));
    expect(await screen.findByTestId("agent-paused")).toHaveTextContent(
      "Paused by you: Year-end close",
    );
    await userEvent.click(screen.getByTestId("agent-resume"));
    await waitFor(() => expect(screen.queryByTestId("agent-paused")).toBeNull());
    // Nothing came in while it was paused: nothing more to say.
    expect(screen.queryByTestId("agent-missed-events")).toBeNull();
    expect(sent).toEqual([
      { path: "pause", body: { reason: "Year-end close" } },
      { path: "resume", body: null },
    ]);
  });

  // H7: the resume screen says what the go-live panel says: how many came in while it was paused,
  // and that none started by itself. Running them is ours, so it says to ask.
  const MISSED = { from: "2026-11-06T10:00:00.000Z", to: "2026-11-08T09:30:00.000Z" };
  const PAUSED = {
    side: "client",
    reason: "Year-end close",
    at: MISSED.from,
    until: null,
    canResume: true,
  };
  // `pauseShows: false`: the controls still read it as running after a pause (as when it is lifted
  // elsewhere before the page reloads), so only the pause's own answer can clear the notice.
  const resumeWith = (missed: unknown, { pauseShows = true } = {}) => {
    let pause: unknown = PAUSED;
    return fakeApi({
      ...base,
      "GET /api/table": () => TABLE,
      "GET /api/controls": () => control(pause),
      [`POST /api/services/${SVC}/resume`]: () => {
        pause = null;
        return {
          service: control().services[0],
          missedEvents: (missed as { count: number } | null)?.count ?? 0,
          missed,
        };
      },
      [`POST /api/services/${SVC}/pause`]: () => {
        if (pauseShows) pause = PAUSED;
        return { service: control(pause).services[0] };
      },
    });
  };
  const between = `between ${EN.fmt.time(MISSED.from)} and ${EN.fmt.time(MISSED.to)}`;

  it("says on resume how many events came in while it was paused, and that none started", async () => {
    renderAt(`/agents/${SVC}`, resumeWith({ count: 2, more: false, ...MISSED }));
    await userEvent.click(await screen.findByTestId("agent-resume"));
    const notice = await screen.findByTestId("agent-missed-events");
    expect(screen.getByTestId("agent-missed-events-count")).toHaveTextContent(
      `2 events came in while it was paused, ${between}, that it would have started on. None started by itself.`,
    );
    expect(notice).toHaveTextContent("Ask your lead if you want any of them run.");
    // No way to run them here: that is ours.
    expect(within(notice).queryByRole("button")).toBeNull();
    // Paused again: the old count goes.
    await userEvent.click(await screen.findByTestId("agent-pause"));
    await userEvent.type(screen.getByTestId("agent-pause-reason"), "Again");
    await userEvent.click(screen.getByTestId("agent-pause-confirm"));
    await screen.findByTestId("agent-paused");
    expect(screen.queryByTestId("agent-missed-events")).toBeNull();
  });

  it("drops the count once it is paused again, even before the page shows the pause", async () => {
    renderAt(
      `/agents/${SVC}`,
      resumeWith({ count: 2, more: false, ...MISSED }, { pauseShows: false }),
    );
    await userEvent.click(await screen.findByTestId("agent-resume"));
    await screen.findByTestId("agent-missed-events");
    await userEvent.click(await screen.findByTestId("agent-pause"));
    await userEvent.type(screen.getByTestId("agent-pause-reason"), "Again");
    await userEvent.click(screen.getByTestId("agent-pause-confirm"));
    await waitFor(() => expect(screen.queryByTestId("agent-pause-reason")).toBeNull());
    expect(screen.queryByTestId("agent-paused")).toBeNull();
    expect(screen.queryByTestId("agent-missed-events")).toBeNull();
  });

  it("says one event in the singular", async () => {
    renderAt(`/agents/${SVC}`, resumeWith({ count: 1, more: false, ...MISSED }));
    await userEvent.click(await screen.findByTestId("agent-resume"));
    expect(await screen.findByTestId("agent-missed-events-count")).toHaveTextContent(
      `1 event came in while it was paused, ${between}, that it would have started on. It didn't start by itself.`,
    );
  });

  it("says 'or more' when more came in than one look reads", async () => {
    renderAt(`/agents/${SVC}`, resumeWith({ count: 3, more: true, ...MISSED }));
    await userEvent.click(await screen.findByTestId("agent-resume"));
    expect(await screen.findByTestId("agent-missed-events-count")).toHaveTextContent(
      `3 or more events came in while it was paused, ${between}`,
    );
  });

  it("says when more came in than one look reads and none of those read would start it", async () => {
    renderAt(`/agents/${SVC}`, resumeWith({ count: 0, more: true, ...MISSED }));
    await userEvent.click(await screen.findByTestId("agent-resume"));
    expect(await screen.findByTestId("agent-missed-events-count")).toHaveTextContent(
      `More events came in while it was paused, ${between}, than we can check at once. Some may be ones it would have started on. None started by itself.`,
    );
  });

  it("says nothing on resume when none came in", async () => {
    renderAt(`/agents/${SVC}`, resumeWith({ count: 0, more: false, ...MISSED }));
    await userEvent.click(await screen.findByTestId("agent-resume"));
    await waitFor(() => expect(screen.queryByTestId("agent-paused")).toBeNull());
    expect(screen.queryByTestId("agent-missed-events")).toBeNull();
  });

  it("doesn't offer to resume a pause we made", async () => {
    const api = fakeApi({
      ...base,
      "GET /api/controls": () =>
        control({
          side: "operator",
          reason: "Checking a vendor mapping",
          at: "2026-11-06T10:00:00.000Z",
          until: null,
          canResume: false,
        }),
    });
    renderAt(`/agents/${SVC}`, api);
    const notice = await screen.findByTestId("agent-paused");
    expect(notice).toHaveTextContent("Paused by us: Checking a vendor mapping");
    expect(notice).toHaveTextContent("We paused it. Ask your lead to resume it.");
    expect(screen.queryByTestId("agent-resume")).toBeNull();
    expect(screen.queryByTestId("agent-pause")).toBeNull();
  });

  it("gives a client user no pause, and never asks for the controls", async () => {
    const api = fakeApi({
      ...base,
      "GET /api/session": () => ({
        ...CLIENT_SESSION,
        tenants: [
          { id: CLIENT_SESSION.activeTenantId ?? "", name: "Demo client", role: "client_user" },
        ],
      }),
    });
    renderAt(`/agents/${SVC}`, api);
    await screen.findByRole("heading", { name: "Pia" });
    expect(screen.queryByTestId("agent-pause")).toBeNull();
    expect(api.calls).not.toContain("GET /api/controls");
  });

  it("starts a workflow from its form with Run now", async () => {
    const posted: unknown[] = [];
    const api = fakeApi({
      ...base,
      [`GET /api/services/${SVC}/run-forms`]: () => ({
        forms: [
          {
            workflow: "check-quote",
            label: "Check a quote",
            input: {
              type: "object",
              properties: { vendor: { type: "string", title: "Vendor" } },
              required: ["vendor"],
            },
          },
          // A form we can't draw yet is left out.
          {
            workflow: "bulk",
            label: "Bulk",
            input: { type: "object", properties: { rows: { type: "array" } } },
          },
        ],
      }),
      [`POST /api/services/${SVC}/workflows/check-quote/run`]: ({ init }) => {
        posted.push(JSON.parse(String(init.body)));
        return { runId: NEW_RUN };
      },
    });
    renderAt(`/agents/${SVC}`, api);
    const card = await screen.findByTestId("agent-run-now");
    expect(within(card).queryByText("Bulk")).toBeNull();
    await userEvent.type(within(card).getByRole("textbox", { name: "Vendor" }), "Rugby");
    await userEvent.click(within(card).getByTestId("agent-run-check-quote"));
    expect(await within(card).findByRole("link", { name: "Open the run" })).toHaveAttribute(
      "href",
      `/runs/${NEW_RUN}`,
    );
    expect(posted).toEqual([{ input: { vendor: "Rugby" } }]);
  });

  it("reads in the client's language", async () => {
    const api = fakeApi({
      ...base,
      "GET /api/session": () => ({
        ...CLIENT_SESSION,
        language: { effective: "de", user: "de", client: null },
      }),
      "GET /api/table": () => TABLE,
      "GET /api/portal/connectors": () => CONNECTORS,
    });
    renderAt(`/agents/${SVC}/settings`, api);
    await waitFor(() => expect(screen.getByTestId("agent-state")).toHaveTextContent("Arbeitet"));
    expect(await screen.findByTestId("agent-reach-qbo-state")).toHaveTextContent("Bereit");
    expect(
      within(screen.getByRole("main")).getByRole("link", { name: "Abläufe" }),
    ).toBeInTheDocument();
  });
});

describe("run forms", () => {
  it("draws plain fields and leaves out anything else", () => {
    expect(formFields({})).toEqual([]);
    expect(
      formFields({
        properties: {
          a: { type: "string" },
          b: { type: "integer", title: "Count" },
          c: { type: "boolean" },
          d: { enum: ["x", "y"] },
        },
        required: ["b"],
      }),
    ).toEqual([
      { key: "a", label: "a", kind: "text", choices: [], required: false },
      { key: "b", label: "Count", kind: "number", choices: [], required: true },
      { key: "c", label: "c", kind: "boolean", choices: [], required: false },
      { key: "d", label: "d", kind: "choice", choices: ["x", "y"], required: false },
    ]);
    expect(formFields({ properties: { rows: { type: "array" } } })).toBeNull();
  });
});

describe("trigger words", () => {
  const words = (o: Record<string, unknown>, name: string | null = "pia") =>
    triggerWords(trigger(o) as Parameters<typeof triggerWords>[0], name, EN);
  it("says each kind of trigger plainly, never its rules", () => {
    expect(words({ type: "schedule", cron: "0 7 * * 1-5" })).toBe("Weekdays at 07:00");
    expect(words({ type: "schedule", cron: "30 18 * * *" })).toBe("Every day at 18:30");
    expect(words({ type: "schedule", cron: "*/5 * * * *" })).toBe("On a schedule");
    expect(words({ type: "manual", clientCanRun: true })).toBe("When you start it with Run now");
    expect(words({ type: "command" })).toBe("When someone types /pia in a thread");
    expect(words({ type: "message", channels: ["email", "sms"] })).toBe(
      "When someone messages it by Email or Text",
    );
    expect(words({ event: "some.internal_event" })).toBe("When something it watches happens");
  });
});
