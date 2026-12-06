// The back-office agent page (owner's redesign, 2026-11-29): its bar (which agent it is, versions,
// status, Try it, Edit workflow, Publish, the rest under More), the five tabs with Runs first, the old
// Build, Overview, Manual, Security, People, Triggers and Runs addresses, Settings' parts, the
// triggers on the Workflow tab and the test bench on Tests (run a suite, read a case's result, add
// a case).

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ApiProvider } from "../../api/useApi";
import {
  AGENT_DETAIL,
  AGENT_SUMMARY,
  fakeApi,
  PROCESS_BUNDLE,
  PROCESS_BUNDLE_INPUT,
  versionId,
} from "../../test/fixtures";
import { toolTitle } from "../builder/model";
import { AgentScreen } from "./AgentScreen";
import { toolsItWorksIn } from "./OverviewTab";

const ID = AGENT_SUMMARY.id;
const CLIENT = AGENT_SUMMARY.tenantId;
const BASE = `/ops/clients/${CLIENT}/agents/${AGENT_SUMMARY.slug}`;
const TEMPLATE_ID = "00000000-0000-4000-8000-00000000f001";
const SUITE_ID = "00000000-0000-4000-8000-00000000d001";
const CASE_ID = "00000000-0000-4000-8000-00000000d101";

const TEMPLATE = { ...AGENT_SUMMARY, kind: "template" as const, tenantId: null, bindings: {} };

const SUITE = {
  id: SUITE_ID,
  clientId: null,
  targetKind: "template",
  targetId: TEMPLATE_ID,
  versionId: versionId(2),
  version: 2,
  status: "done",
  total: 4,
  passed: 3,
  failed: 1,
  metrics: { passRate: 0.75, precision: 0.971, costPerCase: "0.11" },
  costUsd: "0.44",
  startedBy: null,
  createdAt: "2026-11-05T10:00:00.000Z",
  finishedAt: "2026-11-05T10:01:00.000Z",
};

const CASE = {
  id: CASE_ID,
  clientId: null,
  clientName: null,
  targetKind: "template",
  targetId: TEMPLATE_ID,
  name: "Hafele invoice",
  input: { workflow: "new-bill", payload: {} },
  fixtures: [],
  expected: { find: { found: true } },
  matcher: { kind: "subset", tolerances: {} },
  required: true,
  source: "manual",
  sourceRef: null,
  createdBy: null,
  createdAt: "2026-11-04T10:00:00.000Z",
  archivedAt: null,
};

function Probe() {
  const { pathname } = useLocation();
  return <span data-testid="location">{pathname}</span>;
}

const nothing = { who: null, by: null, at: null, how: null, waitingOn: null, since: null };

/** As apps/api answers GET /api/ops/agents/:id/setup-list (AS1). */
const SETUP_LIST = {
  agentId: ID,
  clientName: "Harbor Millwork",
  stage: "bench",
  version: { id: versionId(2), number: 2, status: "draft" },
  items: [
    {
      id: "copy",
      side: "auto",
      holds: null,
      before: null,
      kind: "copy",
      words: { what: "Built for Harbor Millwork", why: "Made for this client." },
      state: { ...nothing, is: "done", by: "operator", how: "item" },
      fix: null,
      lines: [],
      setup: null,
    },
    {
      id: "checks",
      side: "ours",
      holds: "publish",
      before: "publish",
      kind: "checks",
      words: { what: "The steps check out", why: "1 problem stops a publish." },
      state: { ...nothing, is: "todo" },
      fix: null,
      lines: [
        {
          label: "Find the bill (step 2)",
          words: "no qbo connection is bound",
          done: false,
          fix: { kind: "link", to: "workflow", workflow: "new-bill", label: "Open the step" },
        },
      ],
      setup: null,
    },
    {
      id: "scope",
      side: "client",
      holds: "trial",
      before: "trial",
      kind: "scope",
      words: { what: "Read and sign the scope", why: "Only their admin signs." },
      state: { ...nothing, is: "waiting", waitingOn: "Harbor Millwork" },
      fix: null,
      lines: [],
      setup: null,
    },
  ],
  summary: {
    done: 1,
    total: 3,
    trial: { ours: 1, client: 1 },
    publish: 1,
    doneWords: "1 of 3 done.",
    holdWords: "The trial waits on 1 of ours and 1 of Harbor Millwork's. 1 holds publishing.",
  },
};

function setup(path: string, routes: Parameters<typeof fakeApi>[0] = {}, base = BASE) {
  const api = fakeApi({
    [`GET /api/ops/agents/${ID}`]: () => AGENT_DETAIL,
    [`GET /api/ops/agents/${ID}/skills`]: () => ({ skills: [] }),
    [`GET /api/ops/agents/${ID}/setup-list`]: () => SETUP_LIST,
    ...routes,
  });
  render(
    <MemoryRouter initialEntries={[path]}>
      <ApiProvider client={api.client}>
        <Routes>
          <Route
            path={`${base}/*`}
            element={<AgentScreen agentId={ID} base={base} clientName="Harbor Millwork" />}
          />
        </Routes>
        <Probe />
      </ApiProvider>
    </MemoryRouter>,
  );
  return { api, user: userEvent.setup() };
}

describe("AgentScreen", () => {
  it("shows the agent's bar and tabs, and publishes the newest draft", async () => {
    let published = false;
    const { api, user } = setup(BASE, {
      [`POST /api/ops/agents/${ID}/versions/${versionId(2)}/publish`]: () => {
        published = true;
        return { version: { ...AGENT_DETAIL.versions[0], status: "live" } };
      },
    });
    const bar = await screen.findByTestId("agent-bar");
    expect(within(bar).getByRole("heading", { name: "Material costs" })).toBeInTheDocument();
    // A newer draft beside it; the version it runs is in its status (agents/status), never
    // "Live · v1" for a published version that may still be in trial (QA 2026-11-22).
    expect(within(bar).getByTestId("agent-version-badges")).toHaveTextContent("Draft · v2");
    expect(within(bar).getByTestId("agent-version-badges")).not.toHaveTextContent("Live");
    // An agent's own status, never a run's word: its stage, then its version. The fixture
    // agent has no stage, so it reads as not started.
    expect(within(bar).getByTestId("agent-bar-status")).toHaveTextContent("Not started · v1");
    // Its client starts the bar's breadcrumb, a link to the client's page.
    expect(within(within(bar).getByTestId("agent-bar-crumbs")).getByRole("link")).toHaveTextContent(
      "Harbor Millwork",
    );
    // Back to the list it came from: its client's agents.
    expect(screen.getByTestId("agent-back")).toHaveTextContent("All Harbor Millwork agents");
    expect(screen.getByTestId("agent-back")).toHaveAttribute(
      "href",
      expect.stringMatching(/^\/ops\/clients\/[^/]+\/agents$/),
    );
    expect(within(bar).getByTestId("agent-kind")).toHaveTextContent("Client agent");
    expect(within(bar).getByTestId("agent-lineage-line")).toHaveTextContent(
      "Written for Harbor Millwork from no template.",
    );
    expect(
      within(within(bar).getByRole("navigation"))
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Get it live", "Runs", "Workflow", "Autonomy", "Tests", "Versions2", "Settings"]);
    // One line of actions: Try it opens the builder with Try it open, as it did; no Test run.
    expect(within(bar).getByTestId("agent-try")).toHaveAttribute(
      "href",
      expect.stringMatching(new RegExp(`^${BASE}/workflows/[^/]+#try$`)),
    );
    expect(within(bar).getByTestId("agent-edit-workflow")).toHaveAttribute(
      "href",
      expect.stringMatching(new RegExp(`^${BASE}/workflows/[^/]+$`)),
    );
    expect(within(bar).queryByTestId("agent-test-run")).toBeNull();
    // §1.253: What if beside Try it, on a client agent.
    expect(within(bar).getByTestId("agent-what-if")).toHaveTextContent("What if");
    // The rest under More: Request an action is there, not on the bar.
    expect(within(bar).queryByTestId("agent-request-action-open")).toBeNull();
    await user.click(within(bar).getByTestId("agent-more"));
    const more = within(bar).getByTestId("agent-more-panel");
    expect(within(more).getByTestId("agent-request-action-open")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(within(bar).queryByTestId("agent-more-panel")).toBeNull();

    await user.click(within(bar).getByTestId("agent-publish"));
    expect(await screen.findByTestId("agent-publish-done")).toHaveTextContent("v2 is live.");
    expect(published).toBe(true);
    expect(api.calls).toContain(`POST /api/ops/agents/${ID}/versions/${versionId(2)}/publish`);
  });

  // Wave 3b: once a version holds a v4 process (the builder's save, a template's v4 version or
  // its fork), every tab reads it: no "does not match the agent bundle schema".
  describe("a version that holds a process", () => {
    const V4_DETAIL = {
      ...AGENT_DETAIL,
      live: { ...AGENT_DETAIL.live, bundle: PROCESS_BUNDLE_INPUT },
      latest: { ...AGENT_DETAIL.latest, bundle: PROCESS_BUNDLE_INPUT },
    };
    const routes = { [`GET /api/ops/agents/${ID}`]: () => V4_DETAIL };

    it("shows About's steps in the builder's words, its first trigger first", async () => {
      setup(`${BASE}/settings/about`, routes);
      const chips = await screen.findByTestId("agent-chips-new-bill");
      expect(chips).toHaveTextContent("Started by hand");
      expect(chips).toHaveTextContent("Fork");
      expect(chips).toHaveTextContent("Do");
      expect(screen.getByTestId("agent-how-it-works")).toHaveTextContent("4 steps, 1 fork");
      // QA2 LB4: the skills its steps use (docs.find-support), not the definition's two, as the
      // Library's workflow card counts them.
      expect(screen.getByTestId("agent-bar-line")).toHaveTextContent("4 steps · 1 fork · 1 skill");
      expect(screen.getByTestId("agent-bar-line")).not.toHaveTextContent("2 skills");
      expect(screen.queryByText(/does not match the agent bundle schema/)).toBeNull();
    });

    // A workflow names its tools on its steps, not in the definition.
    it("lists the actions of a workflow's steps, nested ones too, each once", async () => {
      const bundle = structuredClone(PROCESS_BUNDLE);
      bundle.definition.extraTools = ["gmail.message.send"];
      const workflow = bundle.workflows[0]?.workflow;
      const branch = workflow?.steps[1];
      if (branch?.kind !== "fork") throw new Error("fixture");
      branch.paths[0]?.steps.push(
        {
          id: "look",
          kind: "do",
          name: "Look up the bill",
          doneBy: "rules",
          uses: { type: "action", action: "qbo.bill.get" },
          input: {},
        },
        {
          id: "again",
          kind: "do",
          name: "Update again",
          doneBy: "rules",
          uses: { type: "action", action: "qbo.bill.update_lines" },
          input: {},
        },
      );
      expect(toolsItWorksIn(bundle)).toEqual([
        "gmail.message.send",
        "qbo.bill.get",
        "qbo.bill.update_lines",
      ]);
      setup(`${BASE}/settings/about`, {
        [`GET /api/ops/agents/${ID}`]: () => ({
          ...V4_DETAIL,
          live: { ...V4_DETAIL.live, bundle },
          latest: { ...V4_DETAIL.latest, bundle },
        }),
      });
      const tools = await screen.findByTestId("agent-tools");
      expect(tools.children).toHaveLength(3);
      for (const id of ["gmail.message.send", "qbo.bill.get", "qbo.bill.update_lines"]) {
        expect(tools).toHaveTextContent(toolTitle({ id }));
      }
    });

    it("shows an older version's process, and edits the definition of one", async () => {
      setup(`${BASE}/workflow?version=1`, routes);
      const list = await screen.findByTestId("workflow-new-bill");
      // F6: drawn as the chart, read only.
      expect(await within(list).findByTestId("flow-box-update")).toHaveTextContent("Update bill");
      expect(within(list).queryByTestId("flow-tail")).toBeNull();
      cleanup();
      setup(`${BASE}/settings/definition`, routes);
      expect(await screen.findByTestId("agent-editor")).toBeInTheDocument();
      expect(screen.queryByText(/does not match/)).toBeNull();
    });

    it("test-runs its live version on the Versions tab", async () => {
      setup(`${BASE}/versions`, {
        ...routes,
        [`GET /api/ops/agents/${ID}/activation`]: () => ({
          ready: false,
          problems: [],
          requiredConnectors: [],
          testRun: null,
        }),
        "GET /api/ops/catalog/events": () => ({ events: [] }),
      });
      // The panel above the history and the test bench's own runs both read it.
      const selects = await screen.findAllByTestId("agent-test-run-workflow-select");
      for (const s of selects) expect(s).toHaveValue("new-bill");
      expect(screen.queryByText(/does not match/)).toBeNull();
    });
  });

  it("sends the old People tab to Settings", async () => {
    setup(`${BASE}/people`);
    expect(await screen.findByTestId("agent-people")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent(`${BASE}/settings`);
  });

  it("splits Settings into parts to read, parts that apply at once, and Definition", async () => {
    const { user } = setup(`${BASE}/settings`);
    // About (the old Overview) first.
    expect(await screen.findByTestId("agent-how-it-works")).toBeInTheDocument();
    expect(screen.getByTestId("agent-settings-about")).toHaveAttribute("aria-current", "page");
    expect(screen.getByTestId("agent-settings-parts")).toHaveTextContent(
      "ReadAboutSOPManualSecurityApplies at once",
    );

    await user.click(screen.getByTestId("agent-settings-access"));
    const access = await screen.findByTestId("agent-settings-access-part");
    expect(access).toHaveTextContent(
      "Applies at once, with no new version. Every change is logged.",
    );
    expect(within(access).getByTestId("agent-operation")).toBeInTheDocument();
    expect(within(access).getByTestId("agent-grants")).toBeInTheDocument();
    expect(screen.queryByTestId("agent-editor")).toBeNull();

    await user.click(screen.getByTestId("agent-settings-people"));
    expect(await screen.findByTestId("agent-people")).toBeInTheDocument();

    await user.click(screen.getByTestId("agent-settings-definition"));
    const definition = await screen.findByTestId("agent-settings-definition-part");
    expect(definition).toHaveTextContent("Saving makes a new draft version");
    expect(await within(definition).findByTestId("agent-editor")).toBeInTheDocument();
    expect(screen.queryByTestId("agent-settings-access-part")).toBeNull();
    expect(screen.getByTestId("location")).toHaveTextContent(`${BASE}/settings/definition`);
  });

  it("shows a client agent's SOP as its client reads it, and none for a template", async () => {
    setup(`${BASE}/sop`, {
      [`GET /api/ops/agents/${ID}/sop`]: () => new Promise(() => {}),
    });
    expect(await screen.findByTestId("agent-sop")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent(`${BASE}/settings/sop`);
    cleanup();
    setup(
      "/ops/templates/material-costs/settings",
      { [`GET /api/ops/agents/${ID}`]: () => ({ ...AGENT_DETAIL, agent: TEMPLATE }) },
      "/ops/templates/material-costs",
    );
    expect(await screen.findByTestId("agent-settings-parts")).not.toHaveTextContent("SOP");
  });

  it("sends the old Overview, Manual, Security and Build addresses to their new homes", async () => {
    setup(`${BASE}/security`);
    await screen.findByTestId("agent-settings");
    expect(screen.getByTestId("location")).toHaveTextContent(`${BASE}/settings/security`);
    cleanup();
    setup(`${BASE}/build`);
    // Not live yet: the page's own address is its Get it live list (AS1).
    expect(await screen.findByTestId("agent-get-live")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent(new RegExp(`${BASE}$`));
  });

  it("opens on its Get it live list until it is live, then on Runs (AS1)", async () => {
    const { user } = setup(BASE, { "GET /api/ops/runs": () => ({ runs: [], agents: [] }) });
    const list = await screen.findByTestId("agent-get-live");
    expect(screen.getByTestId("agent-get-live-done")).toHaveTextContent("1 of 3 done.");
    expect(screen.getByTestId("agent-get-live-holds")).toHaveTextContent(
      "The trial waits on 1 of ours and 1 of Harbor Millwork's.",
    );
    // The one button is there, off, saying what holds it (AS4 wires it).
    expect(screen.getByTestId("agent-get-live-publish")).toBeDisabled();
    expect(screen.getByTestId("agent-get-live-publish-why")).toHaveTextContent("2 items hold it.");
    // Ours, then the client's, each with its state; a problem names its step, with a way to it.
    expect(within(list).getByTestId("agent-get-live-ours")).toHaveTextContent("Ours");
    expect(within(list).getByTestId("agent-get-live-client")).toHaveTextContent(
      "Harbor Millwork's",
    );
    const checks = screen.getByTestId("agent-get-live-item-checks");
    expect(checks).toHaveTextContent("Find the bill (step 2)");
    expect(within(checks).getByRole("link", { name: "Open the step" })).toHaveAttribute(
      "href",
      `${BASE}/workflows/new-bill`,
    );
    expect(screen.getByTestId("agent-get-live-pill-scope")).toHaveTextContent(
      "Waiting on Harbor Millwork",
    );
    expect(screen.getByTestId("agent-get-live-item-copy")).toHaveAttribute("data-state", "done");
    // Runs is a tab away, at its own address.
    await user.click(screen.getByRole("link", { name: "Runs" }));
    expect(await screen.findByTestId("agent-runs-tab")).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent(`${BASE}/runs`);
    cleanup();

    // Live: Runs is where it opens, and the list has no tab.
    setup(BASE, {
      [`GET /api/ops/agents/${ID}`]: () => ({
        ...AGENT_DETAIL,
        agent: { ...AGENT_SUMMARY, stage: "live" },
      }),
      "GET /api/ops/runs": () => ({ runs: [], agents: [] }),
    });
    expect(await screen.findByTestId("agent-runs-tab")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Get it live" })).toBeNull();
    // Its id, under its name, to copy (owner, 2026-12-01).
    expect(screen.getByTestId("agent-bar-id")).toHaveTextContent(ID);
    cleanup();

    // A test copy only test-runs and has no report (staging, 2026-12-01: it showed "We couldn't
    // find this agent"): its Runs tab asks for none and lists its runs.
    let reportAsked = false;
    setup(BASE, {
      [`GET /api/ops/agents/${ID}`]: () => ({
        ...AGENT_DETAIL,
        agent: { ...AGENT_SUMMARY, stage: "live", testCopy: true },
      }),
      [`GET /api/ops/agents/${ID}/report`]: () => {
        reportAsked = true;
        return {};
      },
      "GET /api/ops/runs": () => ({ runs: [], agents: [] }),
    });
    expect(await screen.findByTestId("agent-runs-test-copy")).toBeInTheDocument();
    expect(screen.queryByTestId("agent-runs-figures")).toBeNull();
    expect(screen.queryByTestId("agent-full-report")).toBeNull();
    expect(reportAsked).toBe(false);
  });

  it("prefetches a tab's data on hover: a client agent's Runs, never a template's (1.6)", async () => {
    const client = setup(`${BASE}/settings`, { "GET /api/ops/runs": () => ({ runs: [] }) });
    await screen.findByTestId("agent-bar");
    expect(client.api.calls).not.toContain("GET /api/ops/runs");
    await client.user.hover(screen.getByRole("link", { name: "Runs" }));
    await waitFor(() => expect(client.api.calls).toContain("GET /api/ops/runs"));
    cleanup();

    // A template never runs for a client: it has no Runs tab.
    const template = setup(
      "/ops/templates/material-costs/settings",
      { [`GET /api/ops/agents/${ID}`]: () => ({ ...AGENT_DETAIL, agent: TEMPLATE }) },
      "/ops/templates/material-costs",
    );
    await screen.findByTestId("agent-bar");
    expect(screen.queryByRole("link", { name: "Runs" })).toBeNull();
    await template.user.hover(screen.getByRole("link", { name: /Versions/ }));
    expect(template.api.calls).not.toContain("GET /api/ops/runs");
    expect(template.api.calls).not.toContain(`GET /api/ops/agents/${ID}/activation`);
    expect(template.api.calls).not.toContain(`GET /api/ops/agents/${ID}/go-live`);
  });

  it("says a template is a template, and names its client copies", async () => {
    // The lab's view as it was left (its tab and search), for "All agents" to go back to.
    window.sessionStorage.setItem("mezonas.lab.query", "tab=all&q=bill");
    setup(
      "/ops/templates/material-costs/settings",
      {
        [`GET /api/ops/agents/${ID}`]: () => ({ ...AGENT_DETAIL, agent: TEMPLATE }),
        [`GET /api/ops/templates/${ID}/used-by`]: () => ({
          templateLiveVersion: 1,
          agents: [
            {
              agent: { ...AGENT_SUMMARY, id: "00000000-0000-4000-8000-00000000b009" },
              client: { id: CLIENT, name: "Demo client" },
              version: 1,
              baseVersion: 1,
              behind: 0,
              customizations: 0,
              conflicts: null,
            },
          ],
        }),
      },
      "/ops/templates/material-costs",
    );
    const bar = await screen.findByTestId("agent-bar");
    expect(within(bar).getByTestId("agent-kind")).toHaveTextContent("Template");
    expect(within(bar).getByTestId("agent-lineage-line")).toHaveTextContent(
      "Template. Edits here don't change clients' agents until you merge them in.",
    );
    expect(await within(bar).findByTestId("agent-lineage-copies")).toHaveTextContent(
      "Client copy: Demo client",
    );
    expect(screen.getByTestId("agent-back")).toHaveTextContent("All agents");
    expect(screen.getByTestId("agent-back")).toHaveAttribute("href", "/ops/lab?tab=all&q=bill");
    window.sessionStorage.removeItem("mezonas.lab.query");
  });

  it("says whose copy of which template a client agent is, and links its update", async () => {
    const agent = { ...AGENT_SUMMARY, templateId: TEMPLATE_ID };
    setup(BASE, {
      [`GET /api/ops/agents/${ID}`]: () => ({
        ...AGENT_DETAIL,
        agent,
        live: { ...AGENT_DETAIL.live, basedOnTemplateVersionId: versionId(3) },
        update: {
          available: true,
          behind: 1,
          baseVersionId: versionId(3),
          templateLiveVersionId: versionId(4),
          releaseNote: null,
        },
      }),
      [`GET /api/ops/agents/${TEMPLATE_ID}`]: () => ({
        ...AGENT_DETAIL,
        agent: { ...TEMPLATE, id: TEMPLATE_ID, name: "Bill clerk", slug: "bill-clerk" },
        versions: [{ ...AGENT_DETAIL.versions[0], id: versionId(3), version: 3 }],
      }),
    });
    const bar = await screen.findByTestId("agent-bar");
    expect(within(bar).getByTestId("agent-kind")).toHaveTextContent("Client copy");
    const line = within(bar).getByTestId("agent-lineage-line");
    await waitFor(() =>
      expect(line).toHaveTextContent("Harbor Millwork's copy of the Bill clerk template, v3."),
    );
    expect(within(bar).getByTestId("agent-lineage-template")).toHaveAttribute(
      "href",
      "/ops/templates/bill-clerk",
    );
    expect(within(bar).getByTestId("agent-lineage-update-link")).toHaveAttribute(
      "href",
      `/ops/agents/${ID}/merge?mode=update`,
    );
    expect(within(bar).getByTestId("agent-lineage-update-link")).toHaveTextContent(
      "Review the merge",
    );
    expect(line).toHaveTextContent("A newer template version is out (1 version behind).");
    expect(within(bar).queryByTestId("agent-lineage-recopy")).not.toBeInTheDocument();
  });

  it("takes a newer template version in one click when the draft has no changes of its own", async () => {
    // AS3: a copy whose only version is a draft forked from v3, with the template at v4.
    const agent = { ...AGENT_SUMMARY, templateId: TEMPLATE_ID };
    let taken = false;
    const { api, user } = setup(BASE, {
      [`GET /api/ops/agents/${ID}`]: () => ({
        ...AGENT_DETAIL,
        agent,
        live: null,
        latest: { ...AGENT_DETAIL.live, basedOnTemplateVersionId: versionId(3) },
        update: taken
          ? null
          : {
              available: true,
              behind: 1,
              baseVersionId: versionId(3),
              templateLiveVersionId: versionId(4),
              templateLiveVersion: 4,
              recopy: true,
              releaseNote: null,
            },
      }),
      [`GET /api/ops/agents/${TEMPLATE_ID}`]: () => ({
        ...AGENT_DETAIL,
        agent: { ...TEMPLATE, id: TEMPLATE_ID, name: "Bill clerk", slug: "bill-clerk" },
        versions: [{ ...AGENT_DETAIL.versions[0], id: versionId(3), version: 3 }],
      }),
      [`POST /api/ops/agents/${ID}/update`]: () => {
        taken = true;
        return { version: { ...AGENT_DETAIL.versions[0], version: 3, status: "draft" } };
      },
    });
    const bar = await screen.findByTestId("agent-bar");
    const take = await within(bar).findByTestId("agent-lineage-recopy");
    expect(take).toHaveTextContent("Take v4");
    expect(within(bar).getByTestId("agent-lineage-line")).toHaveTextContent(
      "This copy has no changes of its own, so it is copied in as a new version, with nothing to merge.",
    );
    expect(within(bar).getByTestId("agent-lineage-changes")).toHaveAttribute(
      "href",
      `/ops/agents/${ID}/merge?mode=update`,
    );
    await user.click(take);
    await waitFor(() => expect(api.calls).toContain(`POST /api/ops/agents/${ID}/update`));
    await waitFor(() =>
      expect(within(bar).queryByTestId("agent-lineage-recopy")).not.toBeInTheDocument(),
    );
  });

  it("names its connection and skills from the agent, without waiting on the catalogs", async () => {
    // QA (2026-11-22): "Qbo" and "Skills it uses: Loading…" while the builder's catalog and the
    // skills list were still on their way. Here neither ever answers.
    setup(BASE, {
      [`GET /api/ops/agents/${ID}`]: () => ({
        ...AGENT_DETAIL,
        names: {
          connectors: { qbo: "QuickBooks Online" },
          skills: { "docs.extract": "Read a document", "docs.find-support": "Find support" },
        },
      }),
      [`GET /api/ops/agents/${ID}/skills`]: () => new Promise(() => {}),
      [`GET /api/ops/agents/${ID}/builder-catalog`]: () => new Promise(() => {}),
    });
    cleanup();
    setup(`${BASE}/settings/about`, {
      [`GET /api/ops/agents/${ID}`]: () => ({
        ...AGENT_DETAIL,
        names: {
          connectors: { qbo: "QuickBooks Online" },
          skills: { "docs.extract": "Read a document", "docs.find-support": "Find support" },
        },
      }),
      [`GET /api/ops/agents/${ID}/skills`]: () => new Promise(() => {}),
      [`GET /api/ops/agents/${ID}/builder-catalog`]: () => new Promise(() => {}),
    });
    expect(await screen.findByTestId("agent-works-in")).toHaveTextContent("QuickBooks Online");
    expect(screen.getByTestId("agent-works-in")).not.toHaveTextContent("Qbo");
    expect(screen.getByTestId("agent-skills")).toHaveTextContent("Read a document");
    expect(screen.getByTestId("agent-skills")).toHaveTextContent("Find support");
  });

  it("offers no publish when the live version is the newest", async () => {
    setup(BASE, {
      [`GET /api/ops/agents/${ID}`]: () => ({
        ...AGENT_DETAIL,
        agent: { ...AGENT_DETAIL.agent, stage: "trial" },
        versions: [AGENT_DETAIL.versions[1]],
        latest: AGENT_DETAIL.live,
      }),
    });
    const bar = await screen.findByTestId("agent-bar");
    // The AP bill clerk as QA found it: switched on, in trial, running v1 (QA 2026-11-22).
    expect(within(bar).getByTestId("agent-bar-status")).toHaveTextContent("In trial · v1");
    expect(within(bar).getByTestId("agent-version-badges")).not.toHaveTextContent("Live");
    expect(within(bar).queryByTestId("agent-publish")).toBeNull();
  });

  it("shows its open build as a banner on Runs, where the page opens", async () => {
    const BUILD = "00000000-0000-4000-8000-0000000b0001";
    const at = "2026-11-15T10:00:00.000Z";
    const build = {
      id: BUILD,
      kind: "agent",
      title: "Material costs",
      client: { id: CLIENT, name: "Harbor Millwork" },
      phase: "draft",
      status: "open",
      agentId: ID,
      skillId: null,
      testAgentId: null,
      testClient: null,
      openItems: 0,
      waitingOnClient: 0,
      createdBy: null,
      createdAt: at,
      updatedAt: at,
      phaseAt: at,
      path: "new",
      templateId: null,
      promisedOn: null,
      origin: null,
      requirements: null,
      pipelineStage: "building",
      standing: "you",
      waitingOn: "operator",
      statusLine: "",
      stuck: false,
    };
    // A live agent opens on Runs; its draft v2 (2 Nov) was made in this build (opened 1 Nov).
    const live = {
      [`GET /api/ops/agents/${ID}`]: () => ({
        ...AGENT_DETAIL,
        agent: { ...AGENT_SUMMARY, stage: "live" },
      }),
      "GET /api/ops/runs": () => ({ runs: [], agents: [] }),
    };
    const opened = "2026-11-01T09:00:00.000Z";
    setup(BASE, {
      ...live,
      "GET /api/ops/builds": () => ({
        builds: [{ ...build, createdAt: opened }],
        items: [],
      }),
    });
    const bar = await screen.findByTestId("agent-bar");
    expect(
      within(within(bar).getByRole("navigation"))
        .getAllByRole("link")
        .map((l) => l.textContent?.replace(/\d+$/, "")),
    ).toEqual(["Runs", "Workflow", "Autonomy", "Tests", "Versions", "Settings"]);
    const banner = await screen.findByTestId("agent-build-banner");
    expect(banner).toHaveTextContent("Material costs");
    expect(within(banner).getByTestId("agent-build-open")).toHaveAttribute(
      "href",
      `/ops/builds/${BUILD}`,
    );
    // Back goes to the list of agents even while it is being built (staging, 2026-11-29): the
    // banner is the way to the build.
    expect(screen.queryByTestId("agent-back-build")).toBeNull();
    expect(screen.getByTestId("agent-back")).toHaveTextContent("All Harbor Millwork agents");
    // How far it is from live is the Get it live list's, not a card on Runs (AS1).
    expect(screen.queryByTestId("agent-getting-live")).toBeNull();
    cleanup();

    // AS1: an open build that isn't the agent's current draft (opened after it) shows no banner.
    const stale = setup(BASE, {
      ...live,
      "GET /api/ops/builds": () => ({ builds: [build], items: [] }),
    });
    expect(await screen.findByTestId("agent-runs-tab")).toBeInTheDocument();
    await waitFor(() => expect(stale.api.calls).toContain("GET /api/ops/builds"));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByTestId("agent-build-banner")).toBeNull();
  });

  it("shows the page's frame while the agent loads", async () => {
    let answer: (v: unknown) => void = () => {};
    setup(BASE, {
      [`GET /api/ops/agents/${ID}`]: () => new Promise((r) => (answer = r)),
    });
    const frame = await screen.findByTestId("agent-skeleton");
    // The back link to the client's agents, and the tabs, before the agent arrives (1.4).
    expect(within(frame).getByTestId("agent-back")).toHaveTextContent("All Harbor Millwork agents");
    expect(
      within(within(frame).getByRole("navigation"))
        .getAllByRole("link")
        .map((l) => l.textContent),
    ).toEqual(["Runs", "Workflow", "Autonomy", "Tests", "Versions", "Settings"]);
    answer(AGENT_DETAIL);
    expect(await screen.findByTestId("agent-bar")).toBeInTheDocument();
  });

  it("has a Tests tab of its own, with Try it for a test run", async () => {
    setup(`${BASE}/tests`);
    expect(await screen.findByTestId("agent-tests")).toBeInTheDocument();
    expect(await screen.findByTestId("agent-tests-try")).toHaveAttribute(
      "href",
      expect.stringMatching(/#try$/),
    );
    expect(screen.queryByTestId("agent-test-run")).toBeNull();
  });

  it("lists a client agent's triggers at the top of its Workflow tab", async () => {
    setup(`${BASE}/triggers`, {
      [`GET /api/ops/agents/${ID}/triggers`]: () => ({
        agentId: ID,
        versionId: versionId(1),
        live: true,
        commandName: "costs",
        address: null,
        triggers: [
          {
            workflow: "new-bill",
            workflowName: "New bill",
            enabled: true,
            triggerId: "t1",
            type: "event",
            first: true,
            summary: "When a bill is created",
            guards: {},
            lastFired: null,
          },
        ],
      }),
    });
    // The old Triggers address opens the Workflow tab, whose first part is the triggers (O7): the
    // latest version's, with when each last fired from the list. Above the chart they start as one
    // line (staging, 2026-12-02: the list took the chart's room), the list a click away.
    const folded = await screen.findByTestId("triggers-folded", {}, { timeout: 10_000 });
    expect(folded).toHaveTextContent("Event");
    expect(screen.queryByTestId("trigger-row-t1")).toBeNull();
    fireEvent.click(screen.getByTestId("triggers-fold"));
    const row = await screen.findByTestId("trigger-row-t1");
    expect(screen.getByTestId("location")).toHaveTextContent(`${BASE}/workflows/new-bill`);
    expect(screen.getByTestId("agent-workflow-top")).toBeInTheDocument();
    expect(row).toHaveTextContent("Event");
    expect(row).toHaveTextContent("When bill created");
    expect(row).toHaveTextContent("Never fired");
    expect(row).toHaveTextContent("On");
  });

  it("runs a client agent's template cases on the template's live version, and shows each result", async () => {
    let ran: unknown = null;
    const agent = { ...AGENT_SUMMARY, templateId: TEMPLATE_ID };
    const { user } = setup(`${BASE}/tests`, {
      [`GET /api/ops/agents/${ID}`]: () => ({ ...AGENT_DETAIL, agent }),
      [`GET /api/ops/agents/${TEMPLATE_ID}`]: () => ({
        ...AGENT_DETAIL,
        agent: { ...TEMPLATE, id: TEMPLATE_ID },
      }),
      "GET /api/ops/tests": ({ url }) => {
        expect(url.searchParams.get("target")).toBe(`template:${TEMPLATE_ID}`);
        expect(url.searchParams.get("client")).toBe(CLIENT);
        return { cases: [CASE], runs: [SUITE], requireTests: null };
      },
      "POST /api/ops/tests/run": ({ init }) => {
        ran = JSON.parse(String(init.body));
        return { suiteRun: SUITE };
      },
      [`GET /api/ops/tests/runs/${SUITE_ID}`]: () => ({
        suiteRun: SUITE,
        results: [
          {
            id: "00000000-0000-4000-8000-00000000d201",
            testCaseId: CASE_ID,
            name: "Hafele invoice",
            required: true,
            status: "fail",
            got: { find: { found: false } },
            diff: { "find.found": { expected: true, got: false } },
            costUsd: "0.11",
            runId: null,
            createdAt: "2026-11-05T10:01:00.000Z",
          },
        ],
      }),
      "GET /api/ops/runs": () => ({ runs: [], agents: [] }),
    });
    const summary = await screen.findByTestId("agent-tests-summary");
    expect(summary).toHaveTextContent("3 of 4 pass");
    expect(summary).toHaveTextContent("97.1%");
    expect(summary).toHaveTextContent("$0.11");
    expect(screen.getByTestId(`agent-test-case-${CASE_ID}`)).toHaveTextContent("Hafele invoice");
    expect(screen.getByTestId("agent-test-runs")).toBeInTheDocument();

    await user.click(await screen.findByRole("button", { name: "Run v1" }));
    expect(ran).toEqual({
      targetKind: "template",
      targetId: TEMPLATE_ID,
      versionId: versionId(1),
      clientId: CLIENT,
    });
    expect(await screen.findByTestId(`agent-test-result-${CASE_ID}-status`)).toHaveTextContent(
      "Fail",
    );
  });

  it("adds a shared case to a template, checking it first", async () => {
    let created: unknown = null;
    const { user } = setup(
      "/ops/templates/material-costs/tests",
      {
        [`GET /api/ops/agents/${ID}`]: () => ({ ...AGENT_DETAIL, agent: TEMPLATE }),
        "GET /api/ops/tests": () => ({ cases: [], runs: [], requireTests: null }),
        "POST /api/ops/tests": ({ init }) => {
          created = JSON.parse(String(init.body));
          return { case: { ...CASE, targetId: ID } };
        },
      },
      "/ops/templates/material-costs",
    );
    expect(await screen.findByTestId("agent-tests-summary")).toHaveTextContent(
      "No test cases yet.",
    );
    expect(screen.getByTestId("agent-tests-run")).toBeDisabled();
    expect(screen.queryByTestId("agent-test-runs")).toBeNull();

    await user.click(screen.getByTestId("agent-test-case-add"));
    await user.type(screen.getByTestId("agent-test-case-name-input"), "Hafele invoice");
    await user.click(screen.getByTestId("agent-test-case-save"));
    expect(screen.getByTestId("agent-test-case-problems")).toHaveTextContent(
      "A template case expects the outputs of one or more steps",
    );
    expect(created).toBeNull();

    await user.click(screen.getByTestId("agent-test-case-expected-input"));
    await user.paste('{"find": {"found": true}}');
    await user.click(screen.getByTestId("agent-test-case-save"));
    await screen.findByTestId("agent-test-case-add");
    expect(created).toEqual({
      targetKind: "template",
      targetId: ID,
      name: "Hafele invoice",
      input: { workflow: "new-bill", payload: {} },
      expected: { find: { found: true } },
      required: true,
    });
  });
});
