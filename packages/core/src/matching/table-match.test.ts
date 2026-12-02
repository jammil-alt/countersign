import { describe, expect, it } from "vitest";
import { aliasGroups, matchTable, tableRows } from "./table-match";

// An asset list as a Google Sheet reads it: a header row, then cells.
const SHEET = [
  ["Asset ID", "Client ID", "Serial", "Address", "Manufacturer", "Model", "Asset Tag", "Ownership"],
  ["A-1", "C-200", "", "7264 Cypress Parkway, Houston, TX 77073", "Hyosung", "MX8800", "", "Owned"],
  [
    "A-2",
    "C-200",
    "",
    "7264 Cypress Pkwy, Houston, TX 77073",
    "Hyosung",
    "MoniMax 7600",
    "",
    "Leased",
  ],
  [
    "A-3",
    "C-310",
    "SN-9981",
    "9392 W Liberty Pkwy, Oakland, CA 94644",
    "Diebold Nixdorf",
    "DN Series 250V",
    "",
    "Owned",
  ],
  ["A-4", "C-310", "", "4686 Lamar Rd, Oakland, CA 94640", "Genmega", "G2500", "KS-1", "Leased"],
  ["A-5", "C-310", "", "4686 Lamar Rd, Oakland, CA 94640", "Genmega", "G2500", "KS-2", "Leased"],
  ["", "", "", "", "", "", "", ""],
];
const KEYS = {
  serial: { item: "serial", table: "Serial" },
  address: { item: "site", table: ["Address"] },
  model: { item: "model", table: "Model" },
  tag: { item: "assetTag", table: "asset tag" },
  aliases: aliasGroups("DN250V = DN Series 250V; MX7600 = MoniMax 7600"),
};
const wo = (
  n: string,
  site: Record<string, string>,
  model: string,
  more: Record<string, string> = {},
) => ({
  number: n,
  site,
  model,
  ...more,
});
const HOUSTON = { street: "7264 Cypress Pkwy", city: "Houston", state: "TX", zip: "77073" };
const OAKLAND = { street: "9392 West Liberty Parkway", city: "Oakland", state: "CA", zip: "94644" };
const LAMAR = { street: "4686 Lamar Road", city: "Oakland", state: "CA", zip: "94640" };

describe("matching to a table", () => {
  it("reads a sheet's grid by its header row, skipping blank rows", () => {
    const rows = tableRows(SHEET);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ "Asset ID": "A-1", Model: "MX8800" });
  });

  it("matches by serial, else by the site's address and the model, aliases and all", () => {
    const r = matchTable(
      [
        wo("WO-1", HOUSTON, "MX-8800"),
        wo("WO-2", HOUSTON, "MoniMax 7600"),
        wo("WO-3", OAKLAND, "DN250V"),
        wo("WO-4", { ...OAKLAND, street: "1 Elsewhere" }, "X", { serial: "sn9981" }),
      ],
      SHEET,
      KEYS,
    );
    expect(r.unmatched).toEqual([]);
    expect(r.matched.map((m) => [m.item.number, m.row["Asset ID"], m.by])).toEqual([
      ["WO-1", "A-1", "address_model"],
      ["WO-2", "A-2", "address_model"],
      ["WO-3", "A-3", "address_model"],
      ["WO-4", "A-3", "serial"],
    ]);
  });

  it("tells two of a model at one site apart by asset tag, else asks a person", () => {
    const r = matchTable(
      [wo("WO-5", LAMAR, "G-2500", { assetTag: "ks-2" }), wo("WO-6", LAMAR, "G2500")],
      SHEET,
      KEYS,
    );
    expect(r.matched.map((m) => [m.item.number, m.row["Asset ID"], m.by])).toEqual([
      ["WO-5", "A-5", "address_model_tag"],
    ]);
    expect(r.unmatched[0]).toMatchObject({
      reason: "2 rows at the site are model G2500, and the item names no asset tag",
    });
    expect(r.unmatched[0]?.candidates.map((c) => c.rowNo)).toEqual([4, 5]);
  });

  it("names why an item found no row, with the rows a person would look at", () => {
    const r = matchTable(
      [wo("WO-7", HOUSTON, "SS84"), wo("WO-8", { ...HOUSTON, street: "9 Nowhere St" }, "SS84")],
      SHEET,
      KEYS,
    );
    expect(r.unmatched.map((u) => u.reason)).toEqual([
      "the site has 2 rows, none of model SS84",
      "no row is at 9 Nowhere St",
    ]);
    expect(r.unmatched[0]?.candidates).toHaveLength(2);
  });

  // Owner's answer key (2026-12-02): a serial typed with two neighbouring characters swapped is
  // the same ATM; a site printed with its city only is no address to match by.
  it("matches a serial with two neighbouring characters swapped, and no further", () => {
    const city = { street: "", city: "Oakland", state: "CA", zip: "" };
    const r = matchTable(
      [
        wo("WO-9", city, "", { serial: "SN-9918" }),
        wo("WO-10", city, "", { serial: "SN-9918X" }),
        wo("WO-11", city, "", { serial: "SN-8991" }),
      ],
      SHEET,
      KEYS,
    );
    expect(r.matched.map((m) => [m.item.number, m.row["Asset ID"], m.by])).toEqual([
      ["WO-9", "A-3", "serial_transposed"],
    ]);
    expect(r.unmatched.map((u) => [u.item.number, u.reason])).toEqual([
      ["WO-10", "no row has serial sn9918x, and the item has no address"],
      ["WO-11", "no row has serial sn8991, and the item has no address"],
    ]);
  });
});
