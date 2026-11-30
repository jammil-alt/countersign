// The agent's Get it live list (AS1): a client's question answered on a call and recorded in
// place, the places its fixes link to, and which open build is the agent's current draft.
import type { AgentSetupList, SetupListItem } from "@countersign/core";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ApiProvider } from "../../api/useApi";
import { AGENT_DETAIL, AGENT_SUMMARY, fakeApi } from "../../test/fixtures";
import { currentBuild, fixPath, GetItLiveTab, stateLine, statePill } from "./GetItLiveTab";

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
