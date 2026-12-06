// Production holds the line (docs/environments-plan.md §2): where the session says `flowLock`, the
// Builder, builds board, Loop designer and shared skill editor are off, and what stays is the
// agent's settings. With the flag unset the screens are there as before.

import { render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { ApiProvider } from "../api/useApi";
import { SessionProvider, useSessionState } from "../session/session";
import { fakeApi, OPERATOR_SESSION } from "../test/fixtures";
import { opsRoutes } from "./routes";

function SignedIn({ children }: { children: ReactNode }) {
  const { state } = useSessionState();
  return state.status === "signed_in" ? children : null;
}

const LAB = { published: [], drafts: [], clientOnly: [] };

function renderAt(path: string, flowLock: boolean, more: Parameters<typeof fakeApi>[0] = {}) {
  const api = fakeApi({
    "GET /api/session": () =>
      flowLock ? { ...OPERATOR_SESSION, flowLock: true } : OPERATOR_SESSION,
    "GET /api/ops/lab": () => LAB,
    "GET /api/ops/templates": () => ({ templates: [] }),
    "GET /api/ops/builds": () => ({ builds: [] }),
    "GET /api/ops/lab/drafts/clear": () => ({ drafts: 0, builds: 0, templates: 0, agents: 0 }),
    ...more,
  });
  render(
    <MemoryRouter initialEntries={[path]}>
      <ApiProvider client={api.client}>
        <SessionProvider>
          <SignedIn>
            <Routes>
              <Route path="/ops">{opsRoutes}</Route>
            </Routes>
          </SignedIn>
        </SessionProvider>
      </ApiProvider>
    </MemoryRouter>,
  );
  return api;
}

describe("the screens production turns off", () => {
  const OFF = [
    "/ops/builds/00000000-0000-4000-8000-00000000b001",
    "/ops/lab/loops/new",
    "/ops/lab/loops/00000000-0000-4000-8000-00000000c001",
    "/ops/lab/check/00000000-0000-4000-8000-00000000b001",
    "/ops/skills/new",
    "/ops/templates/new",
  ];

  for (const path of OFF) {
    it(`answers ${path} as an address nothing has`, async () => {
      renderAt(path, true);
      expect(await screen.findByTestId("page-not-found")).toBeInTheDocument();
    });
  }

  it("leaves them there when the flag is unset", async () => {
    renderAt("/ops/lab/loops/new", false);
    // The Loop designer opens (its page loads from the fake API's empty answers).
    await waitFor(() => expect(document.body.textContent?.length ?? 0).toBeGreaterThan(0));
    expect(screen.queryByTestId("page-not-found")).toBeNull();
  });
});

describe("the Agent lab", () => {
  it("has no New, New Loop or builds when the line is held, and asks for no builds", async () => {
    const api = renderAt("/ops/lab", true);
    await screen.findByTestId("ops-lab");
    expect(screen.queryByTestId("lab-new")).toBeNull();
    expect(screen.queryByTestId("lab-new-loop")).toBeNull();
    expect(screen.getByTestId("lab-scorecard")).toBeInTheDocument();
    expect(api.calls).not.toContain("GET /api/ops/builds");
  });

  it("has them when the flag is unset", async () => {
    const api = renderAt("/ops/lab", false);
    await screen.findByTestId("ops-lab");
    expect(await screen.findByTestId("lab-new")).toBeInTheDocument();
    expect(screen.getByTestId("lab-new-loop")).toBeInTheDocument();
    expect(api.calls).toContain("GET /api/ops/builds");
  });
});
