// Owner, 2026-11-29: a client agent's business area, in its Settings. It shows the area it is in
// and who watches it, and saving sends the chosen area (or null for its default).
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders } from "../../App";
import type { AgentSummary } from "../../api/routes";
import { fakeApi, OPERATOR_SESSION } from "../../test/fixtures";
import { AreaPart } from "./AreaPart";

const CLIENT = "00000000-0000-4000-8000-00000000c001";
const AGENT = "00000000-0000-4000-8000-0000000000d1";

const owner = (area: string, name: string, areaSet: boolean) => ({
  id: `00000000-0000-4000-8000-0000000000a${area.length}`,
  tenantId: CLIENT,
  area,
  name,
  avatar: null,
  version: 1,
  versionId: "00000000-0000-4000-8000-0000000000c1",
  model: null,
  notes: "",
  oversight: null,
  processes: [{ agentId: AGENT, name: "Receipt coding", areaSet }],
  memory: [],
});

describe("an agent's business area", () => {
  it("shows the owner that watches it, and saves the area chosen", async () => {
    let area = "general";
    let set = false;
    let sent: unknown = null;
    const api = fakeApi({
      "GET /api/session": () => OPERATOR_SESSION,
      [`GET /api/ops/clients/${CLIENT}/owners`]: () => ({
        owners: [owner(area, area === "general" ? "Arlo" : "Bea", set)],
      }),
      [`PATCH /api/ops/agents/${AGENT}/area`]: ({ init }) => {
        sent = JSON.parse(String(init.body));
        area = "bookkeeping";
        set = true;
        return { agentId: AGENT, area };
      },
    });
    render(
      <MemoryRouter>
        <AppProviders client={api.client}>
          <AreaPart agent={{ id: AGENT, tenantId: CLIENT, kind: "client" } as AgentSummary} />
        </AppProviders>
      </MemoryRouter>,
    );
    expect(await screen.findByTestId("agent-area-now")).toHaveTextContent(
      "Now in General, watched by Arlo (from its template or pack).",
    );
    await userEvent.selectOptions(screen.getByTestId("agent-area-select"), "bookkeeping");
    await userEvent.click(screen.getByTestId("agent-area-save"));
    await waitFor(() =>
      expect(screen.getByTestId("agent-area-now")).toHaveTextContent(
        "Now in Bookkeeping, watched by Bea.",
      ),
    );
    expect(sent).toEqual({ area: "bookkeeping" });
  });
});
