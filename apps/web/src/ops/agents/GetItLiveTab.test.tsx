// The agent's Get it live list (AS1): a client's question answered on a call and recorded in
// place, the places its fixes link to, and which open build is the agent's current draft.
// AS4: Test this version in place, and the one button, Publish and start the trial (Turn on).
import type { AgentSetupList, SetupListItem, TurnOnAnswer } from "@countersign/core";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ApiProvider } from "../../api/useApi";
import { AGENT_DETAIL, AGENT_SUMMARY, FORK_BUNDLE, fakeApi, versionId } from "../../test/fixtures";
import {
  currentBuild,
  fixPath,
  GetItLiveTab,
  publishHeld,
  stateLine,
  statePill,
} from "./GetItLiveTab";

const ID = AGENT_SUMMARY.id;
const BASE = "/ops/clients/c/agents/material-costs";
const nothing = { who: null, by: null, at: null, how: null, waitingOn: null, since: null };

const question: SetupListItem = {
  id: "decision-floor",
  side: "client",
  holds: "trial",
  before: "trial",
  kind: "question",
  words: { what: "How sure must a check be?", why: "A question from the template." },
  state: { ...nothing, is: "waiting", waitingOn: "Harbor Millwork" },
  fix: { kind: "action", action: "record", label: "Answer on a call" },
  lines: [],
  setup: {
    id: "decision-floor",
    label: "How sure must a check be?",
    kind: "answer",
    hint: "",
    guards: "setup",
    done: false,
    byConnection: false,
    setsValue: true,
    suggested: "0.8",
    options: null,
    min: "0",
    max: "1",
    connector: null,
    value: null,
    files: 0,
    byName: null,
    side: null,
    at: null,
  },
};

const LIST: AgentSetupList = {
  agentId: ID,
  clientName: "Harbor Millwork",
  stage: "bench",
  version: null,
  items: [question],
  summary: {
    done: 0,
    total: 1,
    trial: { ours: 0, client: 1 },
    publish: 0,
    doneWords: "0 of 1 done.",
    holdWords: "The trial waits on 1 of Harbor Millwork's.",
  },
};

const V2 = versionId(2);
const RUN = "00000000-0000-4000-8000-0000000c0001";

const testItem: SetupListItem = {
  id: "test",
  side: "ours",
  holds: "trial",
  before: "trial",
  kind: "test",
  words: { what: "Tested on Harbor Millwork's data", why: "Test v2 once on a real example." },
  state: { ...nothing, is: "todo" },
  fix: { kind: "action", action: "test", label: "Test this version" },
  lines: [],
  setup: null,
  test: { is: "untested", version: 2, runId: null, at: null },
};

/** Nothing holds the trial: the list's own words, the draft v2 listed. */
const CLEAR: AgentSetupList = {
  ...LIST,
  version: { id: V2, number: 2, status: "draft" },
  items: [
    {
      ...testItem,
      holds: null,
      state: { ...nothing, is: "done" },
      fix: null,
      test: { is: "tested", version: 2, runId: RUN, at: null },
    },
  ],
  summary: {
    done: 1,
    total: 1,
    trial: { ours: 0, client: 0 },
    publish: 0,
    doneWords: "1 of 1 done.",
    holdWords: "Nothing holds the trial.",
  },
};

function answer(over: Partial<TurnOnAnswer>): TurnOnAnswer {
  return {
    agentId: ID,
    clientId: AGENT_SUMMARY.tenantId,
    clientName: "Harbor Millwork",
    versionId: V2,
    version: 2,
    started: false,
    stage: "bench",
    items: [],
    ...over,
  };
}

function renderTab(
  api: ReturnType<typeof fakeApi>,
  extra: Partial<Parameters<typeof GetItLiveTab>[0]> = {},
) {
  return render(
    <MemoryRouter>
      <ApiProvider client={api.client}>
        <GetItLiveTab
          agentId={ID}
          clientId="c"
          base={BASE}
          workflow="main"
          onChanged={() => {}}
          {...extra}
        />
      </ApiProvider>
    </MemoryRouter>,
  );
}

describe("GetItLiveTab", () => {
  it("records a client's answer in place, as ours", async () => {
    let body: unknown = null;
    const api = fakeApi({
      [`GET /api/ops/agents/${ID}/setup-list`]: () => {
        return LIST;
      },
      [`POST /api/ops/agents/${ID}/setup/decision-floor`]: ({ init }) => {
        body = JSON.parse(String(init.body));
        return { goLive: {} };
      },
    });
    render(
      <MemoryRouter>
        <ApiProvider client={api.client}>
          <GetItLiveTab
            agentId={ID}
            clientId="c"
            base={BASE}
            workflow="main"
            onChanged={() => {}}
          />
        </ApiProvider>
      </MemoryRouter>,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByTestId("agent-get-live-record-decision-floor"));
    const input = screen.getByTestId("agent-get-live-value-decision-floor");
    expect(input).toHaveValue("0.8");
    await user.clear(input);
    await user.type(input, "0.9");
    await user.click(screen.getByTestId("agent-get-live-save-decision-floor"));
    await waitFor(() => expect(body).toEqual({ value: "0.9" }));
  });

  it("says each state in words, and links each fix to its place", () => {
    expect(statePill(question)).toEqual({ tone: "warning", words: "Waiting on Harbor Millwork" });
    const done = {
      ...question,
      state: {
        ...nothing,
        is: "done" as const,
        who: "Sam",
        by: "operator" as const,
        how: "call" as const,
      },
    };
    expect(statePill(done)).toBeNull();
    expect(stateLine(done)).toBe("Done by Sam · from our call");
    const place = { base: BASE, clientId: "c", workflow: "main" };
    expect(fixPath({ kind: "link", to: "try", workflow: null, label: "" }, place)).toBe(
      `${BASE}/workflows/main#try`,
    );
    expect(fixPath({ kind: "link", to: "connections", workflow: null, label: "" }, place)).toBe(
      "/ops/clients/c/connections",
    );
    expect(fixPath({ kind: "link", to: "area", workflow: null, label: "" }, place)).toBe(
      `${BASE}/settings/area`,
    );
  });

  it("keeps the one button off, in the list's words, while something holds the trial", async () => {
    const api = fakeApi({
      [`GET /api/ops/agents/${ID}/setup-list`]: () => ({ ...LIST, version: CLEAR.version }),
    });
    renderTab(api);
    expect(await screen.findByTestId("agent-get-live-publish")).toBeDisabled();
    expect(screen.getByTestId("agent-get-live-publish-why")).toHaveTextContent(
      "1 item holds it. The trial waits on 1 of Harbor Millwork's.",
    );
    // Turn on's own check isn't asked while the list holds it.
    expect(api.calls).not.toContain(`GET /api/ops/agents/${ID}/turn-on`);
    expect(
      publishHeld(
        { version: null, summary: { ...LIST.summary, trial: { ours: 0, client: 0 } } },
        undefined,
      ),
    ).toBe("It has no version yet.");
  });

  it("stays off while Turn on's own check holds it", async () => {
    const api = fakeApi({
      [`GET /api/ops/agents/${ID}/setup-list`]: () => CLEAR,
      [`GET /api/ops/agents/${ID}/turn-on`]: () =>
        answer({
          items: [
            { key: "tried", kind: "tried", title: "Not tried yet", owner: "operator", holds: true },
          ],
        }),
    });
    renderTab(api);
    await waitFor(() =>
      expect(screen.getByTestId("agent-get-live-publish-why")).toHaveTextContent(
        "Not yet: Not tried yet.",
      ),
    );
    expect(screen.getByTestId("agent-get-live-publish")).toBeDisabled();
  });

  it("publishes and starts the trial through Turn on once nothing holds it", async () => {
    let body: unknown = null;
    let stage: "bench" | "trial" = "bench";
    const api = fakeApi({
      [`GET /api/ops/agents/${ID}/setup-list`]: () => ({ ...CLEAR, stage }),
      [`GET /api/ops/agents/${ID}/turn-on`]: () => answer({}),
      [`POST /api/ops/agents/${ID}/turn-on`]: ({ init }) => {
        body = JSON.parse(String(init.body));
        stage = "trial";
        return answer({ started: true, stage: "trial" });
      },
    });
    renderTab(api);
    const button = await screen.findByTestId("agent-get-live-publish");
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.getByTestId("agent-get-live-publish-why")).toHaveTextContent(
      "Publishes v2 and starts the trial. Every write waits for a signature.",
    );
    await userEvent.setup().click(button);
    await waitFor(() => expect(body).toEqual({ versionId: V2 }));
    expect(await screen.findByTestId("agent-get-live-started")).toHaveTextContent("In its trial");
    expect(screen.getByTestId("agent-get-live-publish-done")).toHaveTextContent(
      "v2 is published and its trial has started: every write waits for a signature.",
    );
  });

  it("says what the trial still waits on when Turn on published but couldn't start it", async () => {
    const api = fakeApi({
      [`GET /api/ops/agents/${ID}/setup-list`]: () => CLEAR,
      [`GET /api/ops/agents/${ID}/turn-on`]: () => answer({}),
      [`POST /api/ops/agents/${ID}/turn-on`]: () =>
        answer({ refused: ["nobody is bound to the required role approver"] }),
    });
    renderTab(api);
    const button = await screen.findByTestId("agent-get-live-publish");
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.setup().click(button);
    expect(await screen.findByTestId("agent-get-live-publish-waits")).toHaveTextContent(
      "v2 is published. The trial hasn't started yet: nobody is bound to the required role approver.",
    );
  });

  it("tests the listed version in place, a draft included, and says how it went", async () => {
    let started: string | null = null;
    let test: SetupListItem["test"] = { is: "changed", version: 2, runId: null, at: null };
    const api = fakeApi({
      [`GET /api/ops/agents/${ID}/setup-list`]: () => ({
        ...LIST,
        version: { id: V2, number: 2, status: "draft" },
        items: [{ ...testItem, test }],
      }),
      [`POST /api/ops/agents/${ID}/versions/${V2}/test-run`]: ({ url }) => {
        started = url.pathname;
        test = { is: "going", version: 2, runId: RUN, at: null };
        return { runId: RUN, agentId: ID, versionId: V2 };
      },
    });
    renderTab(api, {
      agent: AGENT_SUMMARY,
      latest: { version: AGENT_DETAIL.versions[0] as never, bundle: FORK_BUNDLE },
    });
    expect(await screen.findByTestId("agent-get-live-pill-test")).toHaveTextContent(
      "Changed since its test",
    );
    const user = userEvent.setup();
    await user.click(screen.getByTestId("agent-get-live-test-open"));
    expect(screen.getByTestId("agent-test-run")).toHaveTextContent(
      "Test run of v2 (draft) on this client's data.",
    );
    await user.click(screen.getByTestId("agent-test-run-start"));
    await waitFor(() => expect(started).not.toBeNull());
    expect(await screen.findByTestId("agent-test-run-started")).toHaveTextContent(
      "The list updates when it finishes.",
    );
    await waitFor(() =>
      expect(screen.getByTestId("agent-get-live-pill-test")).toHaveTextContent("Testing"),
    );
    expect(
      statePill({ ...testItem, test: { is: "tested", version: 2, runId: RUN, at: null } }),
    ).toEqual({ tone: "positive", words: "Tested" });
  });

  it("opens Try it when the page doesn't hold the listed version", async () => {
    const api = fakeApi({
      [`GET /api/ops/agents/${ID}/setup-list`]: () => ({ ...LIST, items: [testItem] }),
    });
    renderTab(api);
    expect(await screen.findByTestId("agent-get-live-test-try")).toHaveAttribute(
      "href",
      `${BASE}/workflows/main#try`,
    );
  });

  it("keeps an open build only while it is the agent's current draft", () => {
    const build = { id: "b", title: "T", agentId: ID, createdAt: "2026-11-01T00:00:00.000Z" };
    const { agent, versions } = AGENT_DETAIL;
    // Draft v2 was made on 2 Nov, after the build opened.
    expect(currentBuild(build, agent, versions)).toBe(build);
    expect(currentBuild({ ...build, createdAt: "2026-11-15T00:00:00.000Z" }, agent, versions)).toBe(
      null,
    );
    expect(currentBuild({ ...build, agentId: "other" }, agent, versions)).toBeNull();
    // No draft: nothing of the build's left to publish.
    expect(
      currentBuild(
        build,
        agent,
        versions.filter((v) => v.status === "live"),
      ),
    ).toBeNull();
  });
});
