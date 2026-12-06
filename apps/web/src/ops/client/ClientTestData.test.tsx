// The client page's Data › Test data (docs/test-data-plan.md): a scenario's form drawn from its
// JSON Schema, many rows pasted from a sheet at once, the set it made, and a set cleaned up.
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { AppProviders, AppRoutes } from "../../App";
import { fakeApi, OPERATOR_SESSION, SANDBOX_DETAIL } from "../../test/fixtures";
import { parsePasted, rowColumns } from "./ClientTestData";

const SLOW = 20_000;
const CLIENT = SANDBOX_DETAIL.client.id;
const QBO = "0190f0c8-0000-7000-8000-0000000000c1";
const SET = "0190f0c8-0000-7000-8000-0000000000d1";

const BILL_ROWS = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      title: "Rows",
      minItems: 1,
      maxItems: 200,
      items: {
        type: "object",
        properties: {
          vendor: { type: "string", title: "Vendor" },
          amount: { type: "string", title: "Amount" },
          description: { type: "string", title: "Description" },
          due: { type: "string", title: "Due date" },
        },
        required: ["vendor", "amount"],
      },
    },
  },
  required: ["rows"],
};

const CATALOG = {
  connectors: [
    {
      connector: "qbo",
      name: "QuickBooks Online",
      simulated: true,
      vendor: true,
      kinds: ["vendor", "bill"],
      scenarios: [
        {
          name: "qbo.ap_bills",
          title: "Bills to pay",
          description: "A series of vendor invoices.",
          params: {
            type: "object",
            properties: {
              count: { type: "integer", default: 5, minimum: 1, maximum: 50 },
              seed: { type: "integer", default: 1 },
            },
          },
        },
        {
          name: "qbo.bill_rows",
          title: "Your own bills",
          description: "Bills you type or paste.",
          params: BILL_ROWS,
        },
      ],
    },
  ],
  connections: [{ id: QBO, connector: "qbo", status: "connected", lane: "vendor" }],
};

const set = (status: "applied" | "cleaned") => ({
  id: SET,
  ref: "9a17",
  connectionId: QBO,
  connector: "qbo",
  lane: "vendor",
  scenario: "qbo.bill_rows",
  params: {},
  status,
  keep: false,
  items: [
    { n: 1, kind: "vendor", id: "200", reference: "MZ-SEED-9a17-0001" },
    { n: 2, kind: "bill", id: "178", reference: "MZ-SEED-9a17-0002" },
    { n: 3, kind: "bill", id: "179", reference: "MZ-SEED-9a17-0003" },
  ],
  notes: [],
  createdAt: "2026-12-04T15:00:00.000Z",
  cleanedAt: null,
});

function setup() {
  const applied: unknown[] = [];
  const cleaned: unknown[] = [];
  let sets: unknown[] = [];
  const api = fakeApi({
    "GET /api/session": () => OPERATOR_SESSION,
    [`GET /api/ops/clients/${CLIENT}`]: () => SANDBOX_DETAIL,
    "GET /api/ops/clients": () => ({ clients: [] }),
    [`GET /api/ops/clients/${CLIENT}/seed`]: () => CATALOG,
    [`GET /api/ops/clients/${CLIENT}/seed/sets`]: () => ({ sets }),
    [`POST /api/ops/clients/${CLIENT}/seed/sets`]: ({ init }) => {
      applied.push(JSON.parse(String(init.body)));
      sets = [set("applied")];
      return set("applied");
    },
    [`POST /api/ops/clients/${CLIENT}/seed/cleanup`]: ({ init }) => {
      cleaned.push(JSON.parse(String(init.body)));
      sets = [set("cleaned")];
      return { sets, disconnected: [] };
    },
  });
  render(
    <MemoryRouter initialEntries={[`/ops/clients/${CLIENT}/test-data`]}>
      <AppProviders client={api.client}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
  return { applied, cleaned };
}

describe("rows pasted from a sheet", () => {
  const columns = rowColumns(BILL_ROWS.properties.rows) ?? [];

  it("are the columns of an array of rows, and nothing for other parameters", () => {
    expect(columns.map((c) => [c.key, c.label, c.required])).toEqual([
      ["vendor", "Vendor", true],
      ["amount", "Amount", true],
      ["description", "Description", false],
      ["due", "Due date", false],
    ]);
    expect(rowColumns({ type: "integer" })).toBeNull();
  });

  it("split by tabs, skip a header row, and tidy amounts and dates", () => {
    const text =
      "Vendor\tAmount\tDescription\tDue date\nLone Star Lumber\t$1,999.99\tFraming\t1/3/2027\n\nGulf Glass\t768.01\t\t\n";
    expect(parsePasted(text, columns)).toEqual([
      { vendor: "Lone Star Lumber", amount: "1999.99", description: "Framing", due: "2027-01-03" },
      { vendor: "Gulf Glass", amount: "768.01", description: "", due: "" },
    ]);
    expect(parsePasted("A,10\nB,20", columns).map((r) => r.amount)).toEqual(["10", "20"]);
  });
});

describe("Data › Test data", () => {
  it(
    "adds many bills pasted at once, lists the set, and cleans it up",
    async () => {
      const user = userEvent.setup();
      const { applied, cleaned } = setup();
      const scenario = await screen.findByTestId("ops-test-data-scenario");
      await user.selectOptions(scenario, "qbo.bill_rows");
      await user.click(screen.getByTestId("ops-test-data-paste-open"));
      await user.click(screen.getByTestId("ops-test-data-paste"));
      await user.paste("Lone Star Lumber\t768.01\tFraming\nGulf Glass\t1,200.00\t\t1/3/2027");
      await user.click(screen.getByTestId("ops-test-data-paste-use"));
      expect(screen.getByTestId("ops-test-data-row-count")).toHaveTextContent("2 of at most 200");
      await user.click(screen.getByTestId("ops-test-data-add-button"));

      await screen.findByTestId("ops-test-data-added");
      expect(applied).toEqual([
        {
          connection: QBO,
          scenario: "qbo.bill_rows",
          params: {
            rows: [
              { vendor: "Lone Star Lumber", amount: "768.01", description: "Framing" },
              { vendor: "Gulf Glass", amount: "1200.00", due: "2027-01-03" },
            ],
          },
          keep: false,
        },
      ]);
      const row = await screen.findByTestId("ops-test-data-set-9a17");
      expect(within(row).getByText("MZ-SEED-9a17")).toBeInTheDocument();

      await user.click(within(row).getByTestId("ops-test-data-cleanup-9a17"));
      await waitFor(() => expect(cleaned).toEqual([{ set: SET }]));
      await waitFor(() =>
        expect(screen.getByTestId("ops-test-data-set-9a17")).toHaveTextContent("Cleaned up"),
      );
    },
    SLOW,
  );

  it(
    "sends a ready-made set's numbers as numbers",
    async () => {
      const user = userEvent.setup();
      const { applied } = setup();
      const count = await screen.findByTestId("ops-test-data-param-count");
      await user.clear(count);
      await user.type(count, "20");
      await user.click(screen.getByTestId("ops-test-data-add-button"));
      await waitFor(() =>
        expect(applied).toEqual([
          { connection: QBO, scenario: "qbo.ap_bills", params: { count: 20 }, keep: false },
        ]),
      );
    },
    SLOW,
  );
});
