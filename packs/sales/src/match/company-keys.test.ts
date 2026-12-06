// D-U-N-S and street address as exact keys for companies, and phones that don't veto an account
// (owner, 2026-12-04: UCC filings matched to CRM accounts by D-U-N-S, phone, address, then name and
// address, then an executive). Buyers below are as UCC filings print them. No database.

import { describe, expect, it } from "vitest";
import { keysOf } from "../keys/build";
import { normalizeAddress, normalizeCompany, normalizeDuns } from "../keys/normalize";
import { zohoMapper } from "../keys/zoho";
import { compareValues } from "../review";
import { matchOnFrom, rowKeys, rowValues } from "./match";
import { MATCH_THRESHOLD, scorePair } from "./score";

describe("D-U-N-S numbers and addresses in one spelling", () => {
  it("reads a D-U-N-S number as nine digits, its lost leading zeros put back", () => {
    expect(normalizeDuns(7399199)).toBe("007399199");
    expect(normalizeDuns("131221611")).toBe("131221611");
    expect(normalizeDuns("13-122-1611")).toBe("131221611");
    expect(normalizeDuns("000000000")).toBeNull();
    expect(normalizeDuns("1234")).toBeNull();
    expect(normalizeDuns("1234567890")).toBeNull();
    expect(normalizeDuns("D123456")).toBeNull();
  });

  it("reads one street address written several ways as one key", () => {
    const key = "2475 lakeside dr unit 200 88007";
    expect(normalizeAddress("2475 Lakeside Drive, Suite 200", "88007-1234")).toBe(key);
    expect(normalizeAddress("2475 LAKESIDE DR STE 200", 88007)).toBe(key);
    expect(normalizeAddress("2475 Lakeside Dr. #200", "88007")).toBe(key);
    expect(normalizeAddress("4501 E Loop 820 S", 76119)).toBe(
      normalizeAddress("4501 East Loop 820 South", "76119"),
    );
    expect(normalizeAddress("12020 Farm to Market Road 1960 W", "77065")).toBe(
      normalizeAddress("12020 FM 1960 West", "77065"),
    );
    expect(normalizeAddress("P.O. Box 2276", 88007)).toBe("po box 2276 88007");
    expect(normalizeAddress("Post Office Box 2276", "88007")).toBe("po box 2276 88007");
  });

  it("leaves out an address without a house number or a five-digit ZIP", () => {
    expect(normalizeAddress("Hwy 281", "78537")).toBeNull();
    expect(normalizeAddress("3315 N Victoria Rd", "785")).toBeNull();
    expect(normalizeAddress("3315 N Victoria Rd", undefined)).toBeNull();
    expect(normalizeAddress("3315 N Victoria Rd", "06103")).toBe("3315 n victoria rd 06103");
  });

  it("reads a company's short forms and initials as the whole words", () => {
    const pairs = [
      ["Smith & Aguirre Const Co", "Smith & Aguirre Construction Co."],
      ["Eberle Matl Inc", "Eberle Materials, Inc."],
      ["C I Const Svc Inc", "CI Construction Services"],
      ["Williams Bros Const Co", "Williams Brothers Construction"],
    ];
    for (const [filed, crm] of pairs) expect(normalizeCompany(filed)).toBe(normalizeCompany(crm));
    expect(normalizeCompany("C I Const Svc Inc")).toBe("ci construction services");
  });

  it("reads a Zoho account's billing address and its D-U-N-S field", () => {
    const mapped = zohoMapper.map("Accounts", {
      Account_Name: "Smith & Aguirre Construction Co.",
      Phone: "(575) 527-2500",
      Billing_Street: "2475 Lakeside Drive",
      Billing_City: "Las Cruces",
      Billing_State: "NM",
      Billing_Code: "88007",
      DUNS_Number: "007399199",
    });
    expect(keysOf(mapped?.fields ?? {})).toEqual({
      phone: "+15755272500",
      duns: "007399199",
      address: "2475 lakeside dr 88007",
      company: "smith and aguirre construction",
    });
    expect(mapped?.display).toMatchObject({
      duns: "007399199",
      address: "2475 Lakeside Drive, Las Cruces, NM",
      zip: "88007",
    });
  });

  it("reads a contact's mailing address and a lead's address", () => {
    const contact = zohoMapper.map("Contacts", {
      First_Name: "Greg",
      Last_Name: "Aguirre",
      Mailing_Street: "PO Box 2276",
      Mailing_Zip: "88007",
    });
    expect(keysOf(contact?.fields ?? {})).toMatchObject({ address: "po box 2276 88007" });
    const lead = zohoMapper.map("Leads", {
      Company: "Eberle Materials",
      Last_Name: "Eberle",
      Street: "3315 N Victoria Rd",
      Zip_Code: "78537",
    });
    expect(keysOf(lead?.fields ?? {})).toMatchObject({ address: "3315 n victoria rd 78537" });
  });
});

describe("a UCC filing's buyer against the client's accounts", () => {
  // As the filing prints the buyer.
  const filing = rowKeys(
    rowValues(
      {
        BUYCOMP1: "Smith & Aguirre Const Co",
        BUYADR1: "2475 Lakeside Dr",
        BUYZIP: 88007,
        BUYPHONE: 5755272500,
        BUYDUNS: 7399199,
        BUYC1FIRST: "Greg",
        BUYC1LAST: "Aguirre",
      },
      {
        company: "BUYCOMP1",
        street: "BUYADR1",
        zip: "BUYZIP",
        phone: "BUYPHONE",
        duns: "BUYDUNS",
      },
    ),
  );
  const account = (fields: Parameters<typeof keysOf>[0]) => keysOf(fields);

  it("reads the filing's keys", () => {
    expect(filing).toEqual({
      phone: "+15755272500",
      duns: "007399199",
      address: "2475 lakeside dr 88007",
      company: "smith and aguirre construction",
    });
  });

  it("matches on the D-U-N-S number, whatever else the account says", () => {
    const s = scorePair(
      filing,
      account({
        company: "Smith and Aguirre Construction",
        duns: "007399199",
        phone: "575 555 0100",
      }),
      { kind: "company" },
    );
    expect(s).toMatchObject({ key: "duns", vetoed: null });
    expect(s.score).toBeGreaterThanOrEqual(MATCH_THRESHOLD);
  });

  it("never vetoes an account for a different phone: a company has many numbers", () => {
    const s = scorePair(
      filing,
      account({ company: "Smith & Aguirre Const Co", phone: "575-555-0100" }),
      { kind: "company" },
    );
    // Not ruled out: the same name goes on to the model, as a name alone always does.
    expect(s.vetoed).toBeNull();
    expect(s.score).toBeGreaterThanOrEqual(0.8);
    // A person's different phone still rules the pair out.
    const person = scorePair(
      keysOf({ name: "Greg Aguirre", phone: "575-527-2500" }),
      keysOf({ name: "Greg Aguirre", phone: "575-555-0100" }),
      { kind: "person" },
    );
    expect(person.vetoed).toBe("phone");
  });

  it("matches the same street address when the name agrees, and asks when it doesn't say", () => {
    const named = scorePair(
      filing,
      account({
        company: "Smith & Aguirre Const Co.",
        street: "2475 Lakeside Drive",
        zip: "88007",
      }),
      { kind: "company" },
    );
    expect(named.key).toBe("address");
    expect(named.score).toBeGreaterThanOrEqual(MATCH_THRESHOLD);
    // An account at the same address with no name to compare: a lead, not a match.
    const nameless = scorePair(
      { address: "2475 lakeside dr 88007" },
      account({ company: "Smith & Aguirre", street: "2475 Lakeside Drive", zip: "88007" }),
      { kind: "company" },
    );
    expect(nameless.score).toBeLessThan(MATCH_THRESHOLD);
    expect(nameless.score).toBeGreaterThanOrEqual(0.7);
  });

  it("never matches another company at the same address", () => {
    const s = scorePair(
      filing,
      account({ company: "Rio Grande Paving", street: "2475 Lakeside Dr", zip: "88007" }),
      { kind: "company" },
    );
    expect(s.score).toBeLessThan(0.5);
  });

  it("asks a person about the same name in another city", () => {
    const s = scorePair(
      { company: filing.company as string },
      account({ company: "Smith & Aguirre Const Co", street: "910 Main St", zip: "79901" }),
      { kind: "company" },
    );
    expect(s.key).toBeNull();
    expect(s.score).toBeLessThan(MATCH_THRESHOLD + 0.001);
  });

  it("names the new keys in match_on and on the card", () => {
    expect(matchOnFrom({ match_on: "D-U-N-S, phone, address, company" })).toEqual([
      "phone",
      "duns",
      "address",
      "company",
    ]);
    const compared = compareValues(
      { duns: "7399199", street: "2475 Lakeside Dr", zip: "88007" },
      { duns: "007399199", address: "2475 Lakeside Drive, Las Cruces, NM", zip: "88007" },
    );
    expect(compared).toEqual([
      { field: "duns", sheet: "7399199", record: "007399199", differs: false },
      {
        field: "address",
        sheet: "2475 Lakeside Dr 88007",
        record: "2475 Lakeside Drive, Las Cruces, NM 88007",
        differs: false,
      },
    ]);
  });
});
