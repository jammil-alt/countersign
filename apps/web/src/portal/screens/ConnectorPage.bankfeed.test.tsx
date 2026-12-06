// The bank feed's page (B-5, owner 2026-12-04): a tool connected more than once. "Connect another"
// asks for a new connection (`?add=1`), and Sign in again names its own connection, so neither
// reopens the newest bank in Plaid's update mode.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders, AppRoutes } from "../../App";
import { connectionPage, connectorCard, connectorPageView } from "../../test/connectors";
import { CLIENT_SESSION, fakeApi } from "../../test/fixtures";

const BANK = connectorCard({
  connector: "bankfeed",
  name: "Bank and card feeds",
  multiple: true,
  group: "money",
});
const ID = "00000000-0000-4000-8000-0000000000b1";

function setup() {
  const asked: string[] = [];
  const api = fakeApi({
    "GET /api/session": () => CLIENT_SESSION,
    "GET /api/access": () => ({
      items: [],
      setup: [],
      browserSites: [],
      canEdit: true,
      people: [],
    }),
    "GET /api/portal/connectors/bankfeed": () =>
      connectorPageView(BANK, [
        connectionPage({ id: ID, accountName: "First Platypus Bank", connectedByYou: true }),
      ]),
    "POST /api/connections/bankfeed/authorize": ({ url }) => {
      asked.push(url.search);
      throw new Error("stop here");
    },
  });
  render(
    <MemoryRouter initialEntries={["/connectors/bankfeed"]}>
      <AppProviders client={api.client}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
  return asked;
}

describe("the bank feed's page", () => {
  it("asks for a new connection from Connect another", async () => {
    const asked = setup();
    const page = await screen.findByTestId("portal-connector");
    const button = await within(page).findByTestId("connector-connect");
    expect(button).toHaveTextContent("Connect another");
    await userEvent.click(button);
    await waitFor(() => expect(asked).toEqual(["?add=1"]));
  });

  it("names the connection from Sign in again", async () => {
    const asked = setup();
    await userEvent.click(await screen.findByTestId("portal-connection-connect"));
    await waitFor(() => expect(asked).toEqual([`?connection=${ID}`]));
  });
});
