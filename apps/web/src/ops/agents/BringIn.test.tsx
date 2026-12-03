// Bring in agents and Send up: the screens' main states (refused, conflicts then resolved, landed
// and published) and the export's group, link and download.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ApiProvider } from "../../api/useApi";
import { AGENT_SUMMARY, fakeApi, Reply, versionId } from "../../test/fixtures";
import { BringInScreen } from "./BringIn";
import { SendUp } from "./SendUp";

const CLIENT = "00000000-0000-4000-8000-00000000a001";
const AGENT = "00000000-0000-4000-8000-00000000b001";
const VERSION = {
  id: versionId(7),
  version: 7,
  status: "draft",
  agentId: "00000000-0000-4000-8000-00000000b001",
  bundleHash: "h",
  changeNote: "",
  releaseNote: null,
  authorId: null,
  basedOnTemplateVersionId: null,
  mergedFromVersionIds: null,
  parentVersionId: null,
  authorType: "import",
  createdAt: "2026-12-03T10:00:00.000Z",
};
const landing = (over: Record<string, unknown> = {}) => ({
  slug: "invoice-review",
  name: "Invoice review",
  kind: "client",
  landed: "merged",
  agentId: AGENT,
  version: VERSION,
  liveVersionId: versionId(6),
  conflicts: [],
  approvals: [],
  widenings: [],
  labels: { "workflow:main": "Main", "step:send": "Send the payment" },
  ...over,
});
const CONFLICT = {
  path: "bundle#/definition/instructions",
  kind: "field",
  entity: "bundle",
  base: "Itemize bills.",
  ours: "Itemize every bill.",
  theirs: "Itemize each bill.",
};
const clients = {
  clients: [
    {
      id: CLIENT,
      name: "Demo client",
      timezone: "UTC",
      createdAt: "2026-11-01T00:00:00.000Z",
      agents: 1,
      openInbox: 0,
    },
  ],
};

function bringIn(routes: Parameters<typeof fakeApi>[0]) {
  const api = fakeApi({ "GET /api/ops/clients": () => clients, ...routes });
  render(
    <MemoryRouter>
      <ApiProvider client={api.client}>
        <BringInScreen />
      </ApiProvider>
    </MemoryRouter>,
  );
  return { api, user: userEvent.setup() };
}

describe("BringInScreen", () => {
  it("shows refusals in words, naming the agent and step", async () => {
    const { user } = bringIn({
      "POST /api/ops/agents/import": () =>
        new Reply(422, {
          error: {
            code: "import_refused",
            message: "refused",
            details: {
              refusals: [
                {
                  code: "handoff_step_missing",
                  agent: "invoice-review",
                  agentName: "Invoice review",
                  workflow: "main",
                  workflowName: "Main",
                  at: "send",
                  stepName: "Send the payment",
                  message: "Needs the Odoo connector: release it first.",
                },
              ],
            },
          },
        }),
    });
    await user.type(screen.getByTestId("bring-in-link"), "https://example.com/f.json");
    await user.selectOptions(screen.getByTestId("bring-in-client"), "templates");
    await user.click(screen.getByTestId("bring-in-submit"));
    const box = await screen.findByTestId("bring-in-refused");
    expect(box.textContent).toContain("nothing was changed");
    expect(box.textContent).toContain("Invoice review · Main · step Send the payment");
    expect(box.textContent).not.toContain("invoice-review");
    expect(box.textContent).toContain("Odoo connector");
  });

  it("sends choices for conflicts, then lists what landed and publishes together", async () => {
    let bodies: Record<string, unknown>[] = [];
    const { user } = bringIn({
      "POST /api/ops/agents/import": ({ init }) => {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        bodies.push(body);
        return body.resolutions
          ? {
              clientId: CLIENT,
              agents: [
                landing({
                  approvals: [
                    {
                      workflow: "main",
                      at: "send",
                      what: "approval",
                      from: "not_required",
                      to: "required",
                      reason: "looser_than_live",
                    },
                    { what: "person_on_reject", from: "continue", to: "stop", reason: "new_step" },
                  ],
                  widenings: ["The agent may now read Gmail."],
                }),
              ],
            }
          : new Reply(409, {
              error: {
                code: "import_conflicts",
                message: "conflicts",
                details: { agents: [landing({ conflicts: [CONFLICT], version: null })] },
              },
            });
      },
      "POST /api/ops/agents/import/publish": () => ({ versions: [VERSION] }),
    });
    await user.type(screen.getByTestId("bring-in-link"), "https://example.com/f.json");
    await screen.findByRole("option", { name: "Demo client" });
    expect((screen.getByTestId("bring-in-submit") as HTMLButtonElement).disabled).toBe(true);
    await user.selectOptions(screen.getByTestId("bring-in-client"), CLIENT);
    await user.click(screen.getByTestId("bring-in-submit"));
    await screen.findByTestId("bring-in-conflicts");
    expect(screen.getByText("Itemize every bill.")).toBeTruthy();
    expect(screen.getByText("Itemize each bill.")).toBeTruthy();
    expect((screen.getByTestId("bring-in-resolve") as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByTestId("merge-conflict-0-theirs"));
    await user.click(screen.getByTestId("bring-in-resolve"));
    await screen.findByTestId("bring-in-landed");
    expect(bodies[1]?.resolutions).toEqual({
      "invoice-review": [{ path: CONFLICT.path, choice: "theirs" }],
    });
    expect(bodies[1]?.clientId).toBe(CLIENT);
    const approvals = screen.getByTestId("bring-in-approvals-invoice-review").textContent ?? "";
    expect(approvals).toContain(
      "Main · Send the payment: Approval on this step, the file loosened it",
    );
    expect(approvals).toContain("What a turn-down does, a new step here");
    expect(approvals).not.toContain("looser_than_live");
    expect(screen.getByTestId("bring-in-widenings-invoice-review").textContent).toContain("Gmail");

    await user.click(screen.getByTestId("bring-in-publish"));
    await user.click(screen.getByTestId("bring-in-publish-confirm"));
    await waitFor(() => expect(screen.getByTestId("bring-in-published")).toBeTruthy());
    bodies = [];
  });
});

describe("SendUp", () => {
  it("shows the group and the link, and asks for the drafts when chosen", async () => {
    const queries: string[] = [];
    const api = fakeApi({
      [`GET /api/ops/agents/${AGENT}/export`]: ({ url }) => {
        queries.push(url.search);
        return {
          fileId: "f1",
          hash: "h",
          downloadUrl: "https://example.com/dl",
          expiresAt: "2026-12-03T10:15:00.000Z",
          agents: [
            { agentId: AGENT, slug: "a", name: "Invoice review", versionId: versionId(1) },
            { agentId: "x", slug: "b", name: "Payment run", versionId: versionId(2) },
          ],
          warnings: [],
        };
      },
    });
    render(
      <MemoryRouter>
        <ApiProvider client={api.client}>
          <SendUp agent={AGENT_SUMMARY as never} />
        </ApiProvider>
      </MemoryRouter>,
    );
    const user = userEvent.setup();
    await user.click(screen.getByTestId("agent-send-up"));
    await user.click(screen.getByTestId("send-up-drafts"));
    expect(queries).toEqual([]);
    await user.click(screen.getByTestId("send-up-make"));
    await screen.findByTestId("send-up-agents");
    expect(screen.getByTestId("send-up-group").textContent).toContain("2 agents");
    expect(screen.getByText("Payment run")).toBeTruthy();
    expect(screen.getByTestId("send-up-copy")).toBeTruthy();
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain("drafts=1");
  });
});

describe("BringInScreen publish", () => {
  it("says in words when production changed since the import", async () => {
    const { user } = bringIn({
      "POST /api/ops/agents/import": () => ({ clientId: CLIENT, agents: [landing()] }),
      "POST /api/ops/agents/import/publish": () =>
        new Reply(409, { error: { code: "reimport", message: "stale" } }),
    });
    await user.type(screen.getByTestId("bring-in-link"), "https://example.com/f.json");
    await user.selectOptions(screen.getByTestId("bring-in-client"), "templates");
    await user.click(screen.getByTestId("bring-in-submit"));
    await user.click(await screen.findByTestId("bring-in-publish"));
    await user.click(screen.getByTestId("bring-in-publish-confirm"));
    const e = await screen.findByTestId("bring-in-publish-error");
    expect(e.textContent).toContain("Production changed since this was brought in");
  });
});

describe("BringInScreen errors", () => {
  it("shows every handoff problem when the publish is refused", async () => {
    const { user } = bringIn({
      "POST /api/ops/agents/import": () => ({ clientId: CLIENT, agents: [landing()] }),
      "POST /api/ops/agents/import/publish": () =>
        new Reply(422, {
          error: {
            code: "import_refused",
            message: "refused",
            details: {
              refusals: [
                { code: "handoff_step_missing", agentName: "Invoice review", message: "First." },
                { code: "handoff_field_missing", agentName: "Payment run", message: "Second." },
              ],
            },
          },
        }),
    });
    await user.type(screen.getByTestId("bring-in-link"), "https://example.com/f.json");
    await user.selectOptions(screen.getByTestId("bring-in-client"), "templates");
    await user.click(screen.getByTestId("bring-in-submit"));
    await user.click(await screen.findByTestId("bring-in-publish"));
    await user.click(screen.getByTestId("bring-in-publish-confirm"));
    const box = await screen.findByTestId("bring-in-publish-refused");
    expect(box.textContent).toContain("2 problems");
    expect(box.textContent).toContain("First.");
    expect(box.textContent).toContain("Second.");
  });

  it("shows a failure inside the conflicts card, and sends no client for templates", async () => {
    const bodies: Record<string, unknown>[] = [];
    const { user } = bringIn({
      "POST /api/ops/agents/import": ({ init }) => {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        bodies.push(body);
        return body.resolutions
          ? new Reply(500, { error: { code: "server_error", message: "Something broke." } })
          : new Reply(409, {
              error: {
                code: "import_conflicts",
                message: "conflicts",
                details: { agents: [landing({ conflicts: [CONFLICT], version: null })] },
              },
            });
      },
    });
    await user.type(screen.getByTestId("bring-in-link"), "https://example.com/f.json");
    await user.selectOptions(screen.getByTestId("bring-in-client"), "templates");
    await user.click(screen.getByTestId("bring-in-submit"));
    await screen.findByTestId("bring-in-conflicts");
    await user.click(screen.getByTestId("merge-conflict-0-theirs"));
    await user.click(screen.getByTestId("bring-in-resolve"));
    const card = screen.getByTestId("bring-in-conflicts");
    await waitFor(() => expect(card.textContent).toContain("Something broke."));
    expect(bodies[0]?.clientId).toBeUndefined();
  });
});
