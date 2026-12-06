// The portal's sandbox (docs/plan.md §1.243; owner, 2026-12-04: the sandbox as an agent list).
// The list: every agent, where it stands, its supervisor and its last test, filtered by where it
// stands and by supervisor; Publish once a test passed. One agent: its steps as the lab draws them,
// Run a test on a form, a recent document, an upload or made-up data with test people, and
// Publish. One run: its steps, what it would do, and Send to me. A viewer reads only; an agent
// already running starts nothing. Every word in the reader's language.
import type { Locale, SandboxAgent, SandboxView } from "@countersign/core";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders, AppRoutes } from "../../App";
import { CLIENT_SESSION, fakeApi } from "../../test/fixtures";
import { SANDBOX_EMAIL, SANDBOX_RUN, sandboxRun } from "../../test/sandbox";
import { SOP_VIEW } from "../../test/sop";

const SLOW = 20_000;
const AGENT = "00000000-0000-4000-8000-0000000a0001";
const OTHER = "00000000-0000-4000-8000-0000000a0002";
const DOC = "00000000-0000-4000-8000-0000000dc001";
const MADE = "00000000-0000-4000-8000-0000000dc002";
const OURS = "00000000-0000-4000-8000-0000000e5002";
const PERSON = "00000000-0000-4000-8000-0000000c0001";

const ORDER_DESK: SandboxAgent = {
  id: AGENT,
  name: "Order desk",
  state: "live_with_draft",
  stage: "live",
  version: 4,
  liveVersion: 3,
  area: "Sales",
  supervisor: "Sam",
  lastTest: null,
  canPublish: false,
  documents: [],
  forms: [
    {
      workflow: "orders",
      label: "Send an order",
      input: {
        type: "object",
        properties: { note: { type: "string", title: "Note" } },
      },
    },
  ],
  running: false,
  canStart: true,
};

const BILL_CLERK: SandboxAgent = {
  id: OTHER,
  name: "Bill clerk",
  state: "draft",
  stage: "bench",
  version: 1,
  liveVersion: null,
  area: "Purchasing",
  supervisor: "Pia",
  lastTest: {
    runId: OURS,
    status: "passed",
    at: "2026-11-23T09:00:00.000Z",
    failedStep: null,
  },
  canPublish: true,
  documents: [
    {
      documentId: DOC,
      title: "Northside Lumber · $4,812.50",
      from: "ap@northside.example.com",
      at: "2026-11-23T15:00:00.000Z",
    },
  ],
  forms: [],
  running: false,
  canStart: true,
};

function view(over: Partial<SandboxView> = {}): SandboxView {
  return {
    agents: [ORDER_DESK, BILL_CLERK],
    runs: [
      {
        runId: OURS,
        agentId: OTHER,
        agentName: "Bill clerk",
        title: "Northside Lumber · $4,812.50",
        status: "done",
        startedAt: "2026-11-23T09:00:00.000Z",
        side: "ops",
        byName: "Mezonas",
        changes: 3,
        messages: 2,
      },
    ],
    use: { runs: 3, sends: 0, maxSends: 20 },
    canTry: true,
    canPublish: true,
    ...over,
  };
}

function setup(path: string, current = view(), locale: Locale = "en") {
  const sent: { route: string; body: unknown }[] = [];
  const one = (a: SandboxAgent) => ({
    agent: a,
    runs: current.runs.filter((r) => r.agentId === a.id),
    canTry: current.canTry,
    canPublish: current.canPublish,
  });
  let reads = 0;
  const api = fakeApi({
    "GET /api/session": () => ({
      ...CLIENT_SESSION,
      language: { effective: locale, user: locale, client: null },
    }),
    "GET /api/feedback/status": () => ({ enabled: false }),
    "GET /api/sandbox": () => current,
    [`GET /api/services/${AGENT}/sop`]: () => SOP_VIEW,
    [`GET /api/services/${OTHER}/sop`]: () => SOP_VIEW,
    [`GET /api/sandbox/agents/${AGENT}`]: () => one(current.agents[0] as SandboxAgent),
    [`GET /api/sandbox/agents/${OTHER}`]: () => one(current.agents[1] as SandboxAgent),
    [`POST /api/sandbox/agents/${OTHER}/publish`]: () => {
      sent.push({ route: "publish", body: null });
      return { agent: { ...BILL_CLERK, state: "live", liveVersion: 1, canPublish: false } };
    },
    [`POST /api/sandbox/agents/${OTHER}/test-data`]: ({ init }) => {
      sent.push({ route: "make", body: JSON.parse(String(init.body)) });
      return { kind: "document", documentId: MADE, filename: "invoice-northside-1042.pdf" };
    },
    "GET /api/contacts": () => ({
      items: [
        {
          id: PERSON,
          name: "Dana Lee",
          phone: null,
          whatsapp: null,
          email: "dana@demo-client.example.com",
          language: null,
          consent: {},
          optedOut: null,
          canMessage: { sms: false, whatsapp: false },
          createdAt: "2026-11-01T00:00:00.000Z",
          updatedAt: "2026-11-01T00:00:00.000Z",
        },
      ],
    }),
    "POST /api/sandbox/runs": ({ init }) => {
      sent.push({ route: "start", body: JSON.parse(String(init.body)) });
      return { run: sandboxRun({ status: "running", steps: [], changes: [], notices: [] }) };
    },
    [`GET /api/sandbox/runs/${SANDBOX_RUN}`]: () => {
      reads += 1;
      // The first read is still running; the next has finished.
      return reads === 1
        ? { run: sandboxRun({ status: "running", changes: [], notices: [] }) }
        : { run: sandboxRun() };
    },
    [`POST /api/sandbox/runs/${SANDBOX_RUN}/changes/${SANDBOX_EMAIL}/send`]: () => {
      sent.push({ route: "send", body: null });
      const run = sandboxRun();
      return {
        run: {
          ...run,
          changes: run.changes.map((c) =>
            c.id === SANDBOX_EMAIL
              ? {
                  ...c,
                  sent: [
                    {
                      at: "2026-11-24T10:05:00.000Z",
                      byName: "Demo admin",
                      channel: "email" as const,
                      to: "admin@demo-client.example.com",
                    },
                  ],
                }
              : c,
          ),
        },
      };
    },
  });
  render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders client={api.client}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
  return { api, sent };
}

describe("the portal's sandbox", () => {
  it(
    "lists every agent with where it stands, its supervisor and last test, and filters them",
    async () => {
      setup("/sandbox");
      const table = await screen.findByTestId("sandbox-agents");
      expect(screen.getByTestId("portal-nav-sandbox")).toHaveAttribute("aria-current", "page");
      const desk = within(table).getByTestId(`sandbox-row-${AGENT}`);
      expect(desk).toHaveTextContent("Sam");
      expect(desk).toHaveTextContent("Sales");
      expect(desk).toHaveTextContent("Live");
      expect(desk).toHaveTextContent("Changes waiting");
      expect(desk).toHaveTextContent("Not tested");
      expect(within(desk).getByTestId(`sandbox-action-${AGENT}`)).toHaveTextContent("Test");
      const clerk = within(table).getByTestId(`sandbox-row-${OTHER}`);
      expect(clerk).toHaveTextContent("Draft");
      expect(clerk).toHaveTextContent("Not published yet");
      expect(clerk).toHaveTextContent("Passed");
      expect(within(clerk).getByTestId(`sandbox-publish-${OTHER}`)).toBeEnabled();

      // By supervisor, then by where it stands.
      await userEvent.selectOptions(screen.getByTestId("sandbox-supervisor"), "Pia");
      expect(screen.queryByTestId(`sandbox-row-${AGENT}`)).toBeNull();
      expect(screen.getByTestId(`sandbox-row-${OTHER}`)).toBeInTheDocument();
      await userEvent.selectOptions(screen.getByTestId("sandbox-supervisor"), "");
      await userEvent.click(screen.getByTestId("sandbox-show-live"));
      expect(screen.getByTestId(`sandbox-row-${AGENT}`)).toBeInTheDocument();
      expect(screen.queryByTestId(`sandbox-row-${OTHER}`)).toBeNull();
    },
    SLOW,
  );

  it(
    "publishes a tested draft from the list",
    async () => {
      const { sent } = setup("/sandbox");
      await userEvent.click(await screen.findByTestId(`sandbox-publish-${OTHER}`));
      await waitFor(() => expect(sent.map((s) => s.route)).toEqual(["publish"]));
    },
    SLOW,
  );

  it(
    "opens an agent with its steps, starts a test with a form and a test person, and sends the email to the reader",
    async () => {
      const { sent } = setup(`/sandbox/agents/${AGENT}`);
      expect(await screen.findByTestId("workflow-chart")).toBeInTheDocument();
      expect(screen.getByTestId("sandbox-agent-state")).toHaveTextContent(
        "The live version keeps running until you publish.",
      );
      // Not tested yet: Publish waits for a passing test, and says so.
      expect(screen.getByTestId(`sandbox-publish-${AGENT}`)).toBeDisabled();
      expect(screen.getByTestId("sandbox-agent-state")).toHaveTextContent(
        "Publish once a test of this version passes.",
      );
      const form = await screen.findByTestId("sandbox-form-orders");
      await userEvent.type(within(form).getByLabelText("Note"), "rush");
      await screen.findByRole("option", { name: "Dana Lee" });
      await userEvent.selectOptions(screen.getByTestId("sandbox-people-pick"), PERSON);
      await userEvent.click(screen.getByTestId("sandbox-run-test"));
      await waitFor(() =>
        expect(sent[0]).toEqual({
          route: "start",
          body: {
            agentId: AGENT,
            workflow: "orders",
            input: { note: "rush" },
            testPeople: [{ personId: PERSON }],
          },
        }),
      );
      // The run's page, read again until it has finished.
      expect(await screen.findByTestId("portal-sandbox-run")).toBeInTheDocument();
      expect(await screen.findByTestId("sandbox-run-status")).toHaveTextContent("Running");
      await waitFor(
        () => expect(screen.getByTestId("sandbox-run-status")).toHaveTextContent("Done"),
        { timeout: 5_000 },
      );
      expect(screen.getByTestId("sandbox-run-not-written")).toBeInTheDocument();
      const email = screen.getByTestId(`sandbox-change-${SANDBOX_EMAIL}`);
      await userEvent.click(within(email).getByTestId(`sandbox-change-${SANDBOX_EMAIL}-send`));
      await waitFor(() => expect(sent.map((s) => s.route)).toEqual(["start", "send"]));
      expect(
        await within(email).findByTestId(`sandbox-change-${SANDBOX_EMAIL}-sent`),
      ).toHaveTextContent("Sent to Demo admin");
    },
    SLOW,
  );

  it(
    "makes up a document to test on, as the lab's Try it does, and starts the test on it",
    async () => {
      const { sent } = setup(`/sandbox/agents/${OTHER}`);
      await userEvent.click(await screen.findByTestId("sandbox-from-makeUp"));
      await userEvent.type(screen.getByTestId("sandbox-notes"), "a price that's up 12%");
      await userEvent.click(screen.getByTestId("sandbox-make-up"));
      expect(await screen.findByTestId("sandbox-made")).toHaveTextContent(
        "invoice-northside-1042.pdf",
      );
      expect(sent[0]).toEqual({ route: "make", body: { notes: "a price that's up 12%" } });
      await userEvent.click(screen.getByTestId("sandbox-run-test"));
      await waitFor(() =>
        expect(sent[1]).toEqual({ route: "start", body: { agentId: OTHER, documentId: MADE } }),
      );
    },
    SLOW,
  );

  it(
    "starts nothing for a viewer, says why, and reads in the reader's language",
    async () => {
      setup(`/sandbox/agents/${AGENT}`, view({ canTry: false, canPublish: false }), "de");
      expect(await screen.findByTestId("sandbox-read-only")).toHaveTextContent(
        "Nur wer unterschreiben darf",
      );
      expect(screen.queryByTestId("sandbox-run-test")).toBeNull();
    },
    SLOW,
  );

  it(
    "waits while the agent is running",
    async () => {
      setup(
        `/sandbox/agents/${AGENT}`,
        view({ agents: [{ ...ORDER_DESK, running: true }, BILL_CLERK] }),
      );
      expect(await screen.findByTestId("sandbox-agent-running")).toHaveTextContent(
        "Order desk is running in the sandbox.",
      );
      expect(screen.getByTestId("sandbox-run-test")).toBeDisabled();
    },
    SLOW,
  );
});
