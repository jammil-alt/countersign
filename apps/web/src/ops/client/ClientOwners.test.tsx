// v0.19 O4 (ARCHITECTURE §10.15): the client's area owners on the Agents tab. Each shows its name,
// area and processes; saving sends the whole of its settings as the next version (a model of any
// priced provider, notes, the review default); renaming sends the name alone; a memory note can
// be forgotten.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders } from "../../App";
import { fakeApi, OPERATOR_SESSION } from "../../test/fixtures";
import { lastRunChip, OwnersSection } from "./ClientOwners";

const CLIENT = "00000000-0000-4000-8000-00000000c001";
const OWNER = "00000000-0000-4000-8000-0000000000a1";
const NOTE = "00000000-0000-4000-8000-0000000000b1";

const PIA = {
  id: OWNER,
  tenantId: CLIENT,
  area: "purchasing",
  name: "Pia",
  avatar: null,
  version: 1,
  versionId: "00000000-0000-4000-8000-0000000000c1",
  model: null,
  notes: "",
  oversight: null,
  processes: [
    { agentId: "00000000-0000-4000-8000-0000000000d1", name: "Bills in", areaSet: false },
  ],
  memory: [
    {
      id: NOTE,
      note: "Acme puts the PO number in the footer",
      createdAt: "2026-11-12T10:00:00.000Z",
    },
  ],
};

function renderOwners(
  routes: Parameters<typeof fakeApi>[0],
  activity?: Parameters<typeof OwnersSection>[0]["activity"],
) {
  const api = fakeApi({
    "GET /api/session": () => OPERATOR_SESSION,
    [`GET /api/ops/clients/${CLIENT}/owners`]: () => ({ owners: [PIA] }),
    ...routes,
  });
  render(
    <MemoryRouter initialEntries={["/"]}>
      <AppProviders client={api.client}>
        <Routes>
          <Route path="*" element={<OwnersSection clientId={CLIENT} activity={activity} />} />
        </Routes>
      </AppProviders>
    </MemoryRouter>,
  );
  return api;
}

/** Staging, 2026-12-01: each owner is a card like an agent's; its settings open in a side sheet. */
async function openOwner() {
  await userEvent.click(await screen.findByTestId("ops-owner-card-purchasing-open"));
  return screen.findByTestId("ops-owner-purchasing");
}

describe("the client's area owners", () => {
  it("shows each owner as a card listing the agents it supervises, each linked", async () => {
    renderOwners({});
    const card = await screen.findByTestId("ops-owner-card-purchasing");
    expect(card).toHaveTextContent("Pia");
    expect(card).toHaveTextContent("Purchasing");
    expect(card).toHaveTextContent("Supervises 1 agent");
    const agents = within(card).getByTestId("ops-owner-card-purchasing-agents");
    expect(within(agents).getByRole("link", { name: "Bills in" })).toHaveAttribute(
      "href",
      "/ops/agents/00000000-0000-4000-8000-0000000000d1",
    );
    // The settings stay closed until the card is opened.
    expect(screen.queryByTestId("ops-owner-purchasing")).toBeNull();
  });

  it("gives each agent its last run and its state, linked to the run", async () => {
    const agentId = "00000000-0000-4000-8000-0000000000d1";
    const lastRun = {
      id: "00000000-0000-4000-8000-0000000000e1",
      status: "failed",
      at: "2026-12-01T15:04:00.000Z",
      waiting: false,
    };
    const row = { agentId, runs7d: 3, waitingRuns: 0, lastRun, perDay: [] };
    expect(lastRunChip(row)).toEqual({ state: "failed", words: "Failed" });
    expect(lastRunChip({ ...row, lastRun: { ...lastRun, status: "succeeded" } })?.state).toBe(
      "done",
    );
    expect(
      lastRunChip({ ...row, waitingRuns: 1, lastRun: { ...lastRun, status: "succeeded" } })?.state,
    ).toBe("waiting");
    expect(lastRunChip({ ...row, lastRun: null })).toBeNull();

    renderOwners({}, [row]);
    const status = await screen.findByTestId(`ops-owner-card-purchasing-agent-${agentId}-status`);
    expect(status).toHaveTextContent("Failed");
    expect(status.closest("a")).toHaveAttribute("href", `/ops/runs/${lastRun.id}`);
    // When, short, with its exact date and time on hover; no spark while nothing runs.
    const when = screen.getByTestId(`ops-owner-card-purchasing-agent-${agentId}-last`);
    expect(when).toHaveAttribute(
      "data-tip",
      expect.stringMatching(/^Last run \w{3}, Dec 1, 2026, /),
    );
    expect(screen.queryByTestId(`ops-owner-card-purchasing-agent-${agentId}-running`)).toBeNull();
  });

  it("shows the spark while a run is going", async () => {
    const agentId = "00000000-0000-4000-8000-0000000000d1";
    renderOwners({}, [
      {
        agentId,
        runs7d: 1,
        waitingRuns: 0,
        lastRun: { id: "r1", status: "running", at: new Date().toISOString(), waiting: false },
        perDay: [],
      },
    ]);
    const cue = await screen.findByTestId(`ops-owner-card-purchasing-agent-${agentId}-running`);
    expect(cue).toHaveAttribute("aria-label", "Running");
    expect(
      screen.getByTestId(`ops-owner-card-purchasing-agent-${agentId}-status`),
    ).toHaveTextContent("Running");
  });

  it("opens its settings in a side sheet, with its processes and what it remembers", async () => {
    renderOwners({});
    const sheet = await openOwner();
    expect(sheet).toHaveAttribute("role", "dialog");
    expect(sheet).toHaveTextContent("Pia");
    expect(within(sheet).getByTestId("ops-owner-purchasing-processes")).toHaveTextContent(
      "Bills in",
    );
    expect(within(sheet).getByTestId("ops-owner-purchasing-memory")).toHaveTextContent(
      "Acme puts the PO number in the footer",
    );
    await userEvent.click(within(sheet).getByTestId("ops-owner-purchasing-close"));
    await waitFor(() => expect(screen.queryByTestId("ops-owner-purchasing")).toBeNull());
  });

  it("saves Grok, the notes and the review default as the next version", async () => {
    const bodies: unknown[] = [];
    renderOwners({
      [`POST /api/ops/owners/${OWNER}/versions`]: ({ init }) => {
        bodies.push(JSON.parse(String(init.body)));
        return { owner: { ...PIA, version: 2 } };
      },
    });
    const card = await openOwner();
    const save = within(card).getByTestId("ops-owner-purchasing-save");
    expect(save).toBeDisabled();
    await userEvent.selectOptions(
      within(card).getByTestId("ops-owner-purchasing-model"),
      "xai:grok-4.7",
    );
    await userEvent.type(
      within(card).getByTestId("ops-owner-purchasing-notes"),
      "Freight under $20 needs no question.",
    );
    await userEvent.selectOptions(within(card).getByTestId("ops-owner-purchasing-review"), "all");
    await userEvent.click(save);
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toEqual({
      model: { id: "xai:grok-4.7" },
      notes: "Freight under $20 needs no question.",
      oversight: { review: "all", maxPerRun: 3, maxCostUsd: "0.25" },
    });
  });

  it("renames without a new version, and forgets a memory note", async () => {
    const calls: string[] = [];
    renderOwners({
      [`PATCH /api/ops/owners/${OWNER}`]: ({ init }) => {
        calls.push(`rename ${JSON.parse(String(init.body)).name}`);
        return { owner: { ...PIA, name: "Pip" } };
      },
      [`DELETE /api/ops/owners/${OWNER}/memory/${NOTE}`]: () => {
        calls.push("forget");
        return { ok: true };
      },
    });
    const card = await openOwner();
    const name = within(card).getByTestId("ops-owner-purchasing-name");
    await userEvent.clear(name);
    await userEvent.type(name, "Pip");
    await userEvent.click(within(card).getByTestId("ops-owner-purchasing-rename"));
    await userEvent.click(within(card).getByRole("button", { name: "Forget" }));
    await waitFor(() => expect(calls).toEqual(["rename Pip", "forget"]));
  });
});
