// Zoho CRM's seed driver (docs/test-data-plan.md): scenarios are the same for the same inputs and
// every record carries its reference; the simulated Zoho answers the connector's own tools and
// sync from what was seeded, takes the connector's writes, and reports cleanup as deletions. No
// live Zoho call.

import { DEFAULT_PERMISSIONS, type JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { runReadTool } from "../invoke";
import { noopLogger } from "../logger";
import {
  hasSeedReference,
  type SampleBusiness,
  type SeedDraft,
  type SeedRecord,
  type SimulatedStore,
  type SimulatedTarget,
  seededRandom,
  seedReference,
  simulatedFetch,
  simulatedToken,
} from "../seed";
import {
  BOOK_FILINGS_PER_MONTH,
  BOOK_MONTHS,
  BOOK_PARTS,
  bookOutcome,
  dealerBook,
} from "./dealer-book";
import { createZohoCrmConnector, ZOHO_CRM_CONNECTOR_ID, ZOHO_TOOLS } from "./index";
import { DEALER_CUSTOMERS, zohoCrmSeedDriver } from "./seed";
import type { ZohoSyncPage } from "./sync";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000003";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [{ name: "Cascade Lumber" }],
  customers: [{ name: "Alder Homes" }, { name: "Birch Family Trust" }, { name: "Cedar Row LLC" }],
  items: [],
  people: [],
};

const sim = (() => {
  if (!zohoCrmSeedDriver.simulator) throw new Error("no simulator");
  return zohoCrmSeedDriver.simulator;
})();

const scenario = (name: string) => {
  const s = zohoCrmSeedDriver.scenarios.find((x) => x.name === name);
  if (!s) throw new Error(`no scenario ${name}`);
  return s;
};

function build(name: string, over: JsonObject = {}, seed = 1): SeedDraft[] {
  const s = scenario(name);
  const params = s.params.parse({ ...over, seed });
  return s.build(params, { business, random: seededRandom(seed), today: TODAY });
}

function records(drafts: SeedDraft[], ref = "4f2a"): SeedRecord[] {
  return drafts.map((d, i) => {
    const reference = seedReference(ref, i + 1);
    return { kind: d.kind, data: zohoCrmSeedDriver.mark(d, reference), n: i + 1, reference };
  });
}

class MemoryStore implements SimulatedStore {
  state: JsonObject | null = null;
  version = 0;
  async load(_t: SimulatedTarget) {
    return this.state ? { state: this.state, version: String(this.version) } : null;
  }
  async save(_t: SimulatedTarget, state: JsonObject, version: string | null) {
    if ((version ? Number(version) : 0) !== this.version) return false;
    this.state = state;
    this.version += 1;
    return true;
  }
}

/** A simulated connection as the platform wires it: the connector's fetch is the simulated one. */
async function simulatedZoho() {
  const store = new MemoryStore();
  const target = { connector: ZOHO_CRM_CONNECTOR_ID, tenantId: TENANT, connectionId: CONNECTION };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Zoho was called");
    },
    secret: SECRET,
    store,
    simulators: { [ZOHO_CRM_CONNECTOR_ID]: sim },
  });
  const connector = createZohoCrmConnector({ clientId: "id", clientSecret: "secret", fetch });
  const account = sim.account(CONNECTION);
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: CONNECTION,
      tenantId: TENANT,
      connector: ZOHO_CRM_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: DEFAULT_PERMISSIONS,
    },
    credentials: memoryCredentials(await sim.credentials(token)),
    logger: noopLogger,
    // The wall clock: seeding stamps records with it (a simulator has no clock of its own).
    now: () => new Date(),
  };
  const save = async (state: JsonObject) => {
    expect(await store.save(target, state, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  const state = () => store.state as JsonObject;
  /** A raw call to the simulated API, as an agent's write tool makes it. */
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(`https://developer.zohoapis.com/crm/v8${path}`, {
      method,
      headers: { authorization: `Zoho-oauthtoken ${token}`, "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null };
  };
  const seedIn = async (recs: SeedRecord[]) => {
    const out = await sim.seed(state(), recs);
    await save(out.state);
    return out.made;
  };
  const tool = async (id: string, input: unknown) =>
    (await runReadTool(connector, id, input, ctx)).output as Record<string, unknown>;
  return { store, connector, ctx, call, seedIn, tool, save, state };
}

type Z = Awaited<ReturnType<typeof simulatedZoho>>;
type Rec = { id: string; module: string; modifiedTime: string; fields: Record<string, unknown> };
const found = (o: Record<string, unknown>) => o.records as Rec[];

/** Reads every page of the connector's own sync from `stored`, as the platform's poll does. */
async function syncAll(z: Z, stored: unknown = null) {
  const pages: ZohoSyncPage[] = [];
  let cursor = stored;
  for (let i = 0; i < 40; i++) {
    const page = await z.connector.syncPage(z.ctx, cursor);
    pages.push(page);
    cursor = { zoho: page.next };
    if (page.done) break;
  }
  return {
    cursor,
    records: pages.flatMap((p) => p.records),
    deleted: pages.flatMap((p) => p.deleted),
  };
}

describe("zoho_crm seed: scenarios", () => {
  it("give the same records for the same seed, and others for another", () => {
    expect(build("zoho_crm.deals_pipeline", { count: 6 })).toEqual(
      build("zoho_crm.deals_pipeline", { count: 6 }),
    );
    expect(build("zoho_crm.deals_pipeline", { count: 6 })).not.toEqual(
      build("zoho_crm.deals_pipeline", { count: 6 }, 2),
    );
    expect(build("zoho_crm.leads", { count: 4 })).toEqual(build("zoho_crm.leads", { count: 4 }));
  });

  it("make accounts and contacts first, then deals that point at them", () => {
    const drafts = build("zoho_crm.deals_pipeline", { count: 5 });
    expect(drafts.filter((d) => d.kind === "Deals")).toHaveLength(5);
    expect(drafts.filter((d) => d.kind === "Accounts")).toHaveLength(3);
    expect(drafts.filter((d) => d.kind === "Contacts")).toHaveLength(3);
    for (const d of drafts.filter((x) => x.kind === "Deals")) {
      const data = d.data as { account: number; contact: number; Amount: number };
      expect(drafts[data.account - 1]?.kind).toBe("Accounts");
      expect(drafts[data.contact - 1]?.kind).toBe("Contacts");
      // Zoho's currency JSON is a number with at most cents.
      expect(Math.round(data.Amount * 100) / 100).toBe(data.Amount);
    }
  });

  it("put the reference in every record's name, and refuse a record that doesn't fit", () => {
    for (const name of ["zoho_crm.deals_pipeline", "zoho_crm.leads"]) {
      for (const r of records(build(name, { count: 5 }))) {
        expect(hasSeedReference(r.data, r.reference)).toBe(true);
      }
    }
    const deal = records(build("zoho_crm.deals_pipeline", { count: 1 })).find(
      (r) => r.kind === "Deals",
    );
    expect(String(((deal as SeedRecord).data as { Deal_Name: string }).Deal_Name)).toMatch(
      / MZ-SEED-4f2a-\d{4}$/,
    );
    const kinds = zohoCrmSeedDriver.kinds;
    expect(kinds.Deals?.safeParse({ Deal_Name: "X", Stage: "Qualification" }).success).toBe(true);
    expect(kinds.Deals?.safeParse({ Deal_Name: "X" }).success).toBe(false);
    expect(kinds.Deals?.safeParse({ Deal_Name: "X", Stage: "Q", Amount: "5" }).success).toBe(false);
    expect(kinds.Leads?.safeParse({ First_Name: "A" }).success).toBe(false);
  });

  it("give small counts exactly that many", () => {
    for (const count of [1, 2, 7]) {
      expect(build("zoho_crm.leads", { count })).toHaveLength(count);
      const deals = build("zoho_crm.deals_pipeline", { count }).filter((d) => d.kind === "Deals");
      expect(deals).toHaveLength(count);
    }
  });
});

describe("zoho_crm seed: the simulated Zoho (Lane B)", () => {
  it("stores the credentials and account a Zoho sign-in would", async () => {
    const z = await simulatedZoho();
    const creds = (await z.ctx.credentials.get()) as Record<string, string>;
    expect(creds.accessToken).toMatch(/^mzsim\.zoho_crm\./);
    expect(creds.accountsServer).toBe("https://accounts.zoho.com");
    expect(z.ctx.connection.externalAccountId).toBe(`zoho-sim-${CONNECTION}`);
    expect(await z.tool(ZOHO_TOOLS.fields, { module: "Deals" })).toMatchObject({ available: true });
  });

  it("gives seeded records to the connector's search and get tools, with lookups", async () => {
    const z = await simulatedZoho();
    const recs = records(build("zoho_crm.deals_pipeline", { count: 4 }));
    expect(await z.seedIn(recs)).toHaveLength(recs.length);

    const deals = found(await z.tool(ZOHO_TOOLS.search, { module: "Deals", word: "MZ-SEED-4f2a" }));
    expect(deals).toHaveLength(4);
    expect(deals.every((r) => String(r.fields.Deal_Name).includes("MZ-SEED-4f2a-"))).toBe(true);
    const first = deals[0] as Rec;
    expect(first.fields.Account_Name).toMatchObject({
      name: expect.stringContaining("MZ-SEED-4f2a-"),
    });
    expect(first.fields.Contact_Name).toMatchObject({ id: expect.stringMatching(/^\d+$/) });
    expect(first.fields.Owner).toMatchObject({ name: "Mezonas Test" });

    const accounts = found(
      await z.tool(ZOHO_TOOLS.search, {
        module: "Accounts",
        criteria: "(Account_Name:starts_with:Alder)",
      }),
    );
    expect(accounts).toHaveLength(1);
    const got = (await z.tool(ZOHO_TOOLS.get, { module: "Deals", id: first.id })) as {
      record: Rec | null;
    };
    expect(got.record?.id).toBe(first.id);
    expect(found(await z.tool(ZOHO_TOOLS.search, { module: "Leads", word: "nobody" }))).toEqual([]);

    const [contact] = found(await z.tool(ZOHO_TOOLS.search, { module: "Contacts", word: "Alder" }));
    const byEmail = found(
      await z.tool(ZOHO_TOOLS.search, { module: "Contacts", email: String(contact?.fields.Email) }),
    );
    expect(byEmail.map((r) => r.id)).toEqual([contact?.id]);
  });

  it("gives them to the connector's sync as new records, then only what came later", async () => {
    const z = await simulatedZoho();
    await z.seedIn(records(build("zoho_crm.leads", { count: 3 })));
    const first = await syncAll(z);
    const leads = first.records.filter((r) => r.entityType === "Leads");
    expect(leads).toHaveLength(3);
    const company = (r: { payload: unknown }) => String((r.payload as { Company: string }).Company);
    expect(leads.every((r) => company(r).includes("MZ-SEED-4f2a-"))).toBe(true);
    expect(first.deleted).toEqual([]);

    // A set seeded after the first pass is what the next pass reads.
    await z.seedIn(records(build("zoho_crm.leads", { count: 2 }, 2), "bbbb"));
    const second = await syncAll(z, first.cursor);
    // The pass reads a minute back, so it may list the first set again (the same versions).
    const added = second.records.filter((r) => company(r).includes("MZ-SEED-bbbb-"));
    expect(added).toHaveLength(2);
    expect(added.every((r) => company(r).includes("MZ-SEED-bbbb-"))).toBe(true);
  });

  it("takes an agent's writes: create, update, a note and a task, read back by the tools", async () => {
    const z = await simulatedZoho();
    const created = await z.call("POST", "/Leads", {
      data: [{ Last_Name: "Agent", Company: "Made By Agent" }],
    });
    expect(created.status).toBe(201);
    expect(created.json.data[0].status).toBe("success");
    const id = created.json.data[0].details.id as string;
    const bad = await z.call("POST", "/Leads", { data: [{ Company: "No last name" }] });
    expect(bad.json.data[0]).toMatchObject({ status: "error", code: "MANDATORY_NOT_FOUND" });

    const read = async () =>
      ((await z.tool(ZOHO_TOOLS.get, { module: "Leads", id })) as { record: Rec }).record;
    const before = await read();
    const upd = await z.call("PUT", `/Leads/${id}`, { data: [{ Lead_Status: "Contacted" }] });
    expect(upd.json.data[0].status).toBe("success");
    const after = await read();
    expect(after.fields.Lead_Status).toBe("Contacted");
    expect(Date.parse(after.modifiedTime)).toBeGreaterThan(Date.parse(before.modifiedTime));

    const note = await z.call("POST", `/Leads/${id}/Notes`, {
      data: [{ Note_Content: "Called." }],
    });
    expect(note.status).toBe(201);
    expect((await z.call("POST", "/Tasks", { data: [{ Subject: "Follow up" }] })).status).toBe(201);
    const missing = await z.call("PUT", "/Leads/1", { data: [{ Lead_Status: "x" }] });
    expect(missing.json.data[0].status).toBe("error");
  });

  it("removes exactly the set's records: they leave search and the sync reports them deleted", async () => {
    const z = await simulatedZoho();
    const aRecords = records(build("zoho_crm.leads", { count: 3 }), "aaaa");
    // Cleanup hands each made record its reference, as the service does.
    const a = (await z.seedIn(aRecords)).map((m, i) => ({
      ...m,
      reference: aRecords[i]?.reference ?? "",
    }));
    const b = await z.seedIn(records(build("zoho_crm.leads", { count: 2 }, 2), "bbbb"));
    const first = await syncAll(z);
    expect(first.records).toHaveLength(5);
    const note = await z.call("POST", `/Leads/${a[0]?.id}/Notes`, {
      data: [{ Note_Content: "kept until cleanup" }],
    });
    expect(note.status).toBe(201);

    const cleaned = await sim.remove(z.state(), a);
    expect(cleaned.outcomes).toEqual(["removed", "removed", "removed"]);
    await z.save(cleaned.state);
    // The note went with its record, as in Zoho.
    expect(JSON.stringify(cleaned.state)).not.toContain("kept until cleanup");
    const left = found(await z.tool(ZOHO_TOOLS.search, { module: "Leads", word: "MZ-SEED" }));
    expect(left.map((r) => r.id).sort()).toEqual(b.map((m) => m.id).sort());

    const second = await syncAll(z, first.cursor);
    expect(second.deleted.map((d) => d.externalId).sort()).toEqual(a.map((m) => m.id).sort());
    // Cleaning again changes nothing.
    expect((await sim.remove(cleaned.state, a)).state).toEqual(cleaned.state);
    const gone = (await z.tool(ZOHO_TOOLS.get, { module: "Leads", id: a[0]?.id })) as {
      record: Rec | null;
    };
    expect(gone.record).toBeNull();
  });

  it("does not save state for a read, and refuses a forged token", async () => {
    const z = await simulatedZoho();
    await z.seedIn(records(build("zoho_crm.leads", { count: 2 })));
    const version = z.store.version;
    await z.tool(ZOHO_TOOLS.search, { module: "Leads", word: "MZ-SEED" });
    await syncAll(z);
    expect(z.store.version).toBe(version);
    const stored = (await z.ctx.credentials.get()) as Record<string, string>;
    const forged = memoryCredentials({
      ...stored,
      accessToken: `${String(stored.accessToken).slice(0, -4)}0000`,
      refreshToken: `${String(stored.accessToken).slice(0, -4)}0000`,
    } as JsonObject);
    await expect(
      runReadTool(
        z.connector,
        ZOHO_TOOLS.search,
        { module: "Leads", word: "MZ" },
        { ...z.ctx, credentials: forged },
      ),
    ).rejects.toThrow();
  });

  it("answers a token refresh with the same simulated token, so a stale one carries on", async () => {
    const z = await simulatedZoho();
    await z.seedIn(records(build("zoho_crm.leads", { count: 1 })));
    const stored = (await z.ctx.credentials.get()) as Record<string, string>;
    const expired = memoryCredentials({
      ...stored,
      expiresAt: "2026-01-01T00:00:00.000Z",
    } as JsonObject);
    const out = await runReadTool(
      z.connector,
      ZOHO_TOOLS.search,
      { module: "Leads", word: "MZ-SEED" },
      { ...z.ctx, credentials: expired },
    );
    expect((out.output as { records: unknown[] }).records).toHaveLength(1);
    const after = (await expired.get()) as { accessToken: string; expiresAt: string };
    expect(after.accessToken).toBe(stored.accessToken);
    expect(Date.parse(after.expiresAt)).toBeGreaterThan(Date.now());
  });
});

describe("zoho_crm seed: no vendor lane", () => {
  it("leaves out Lane A, because nothing proves a connection is to Zoho's developer org", () => {
    expect(zohoCrmSeedDriver.vendor).toBeUndefined();
  });
});

describe("zoho_crm seed: an equipment dealer's customers (UCC matching)", () => {
  it("keeps names as written and marks the set in each record's description", () => {
    const recs = records(build("zoho_crm.equipment_dealer"));
    for (const r of recs) {
      expect(hasSeedReference(r.data, r.reference)).toBe(true);
      expect(String((r.data as { Description: string }).Description)).toContain(r.reference);
    }
    const names = recs
      .filter((r) => r.kind === "Accounts")
      .map((r) => (r.data as { Account_Name: string }).Account_Name);
    expect(names).toContain("Smith & Aguirre Construction Co.");
    expect(names.every((n) => !n.includes("MZ-SEED"))).toBe(true);
  });

  it("gives each customer only the keys it keeps, leads apart, deals on their accounts", () => {
    const drafts = build("zoho_crm.equipment_dealer");
    expect(build("zoho_crm.equipment_dealer")).toEqual(drafts);
    const accounts = drafts.filter((d) => d.kind === "Accounts").map((d) => d.data);
    const leads = drafts.filter((d) => d.kind === "Leads");
    expect(accounts).toHaveLength(DEALER_CUSTOMERS.filter((c) => !c.leadOnly).length);
    expect(leads).toHaveLength(DEALER_CUSTOMERS.filter((c) => c.leadOnly).length);
    const eberle = accounts.find((a) => a.Account_Name === "Eberle Materials, Inc.");
    expect(eberle).toMatchObject({ DUNS_Number: "556259042" });
    expect(eberle?.Billing_Street).toMatch(/^PO Box \d+$/);
    const ci = accounts.find((a) => a.Account_Name === "CI Construction Services");
    expect(ci).toMatchObject({ Billing_Street: "3003 Boyd Drive", Billing_Code: "88220" });
    expect(ci?.DUNS_Number).toBeUndefined();
    expect(ci?.Phone).not.toBe("575-885-8838");
    for (const d of drafts.filter((x) => x.kind === "Deals")) {
      const data = d.data as { account: number; Stage: string };
      expect(drafts[data.account - 1]?.kind).toBe("Accounts");
      expect(["Closed Won", "Closed Lost"]).toContain(data.Stage);
    }
  });

  it("reaches the sync with addresses, and the D-U-N-S field once the connection asks for it", async () => {
    const z = await simulatedZoho();
    await z.seedIn(records(build("zoho_crm.equipment_dealer", { count: 3 })));
    const { records: synced } = await syncAll(z);
    const smith = synced.find(
      (r) =>
        (r.payload as { Account_Name?: string }).Account_Name ===
        "Smith & Aguirre Construction Co.",
    );
    expect(smith?.payload).toMatchObject({
      Billing_Street: "2475 Lakeside Drive",
      Billing_Code: "88007",
      Phone: "575-527-2500",
    });
    const fields = await z.call("GET", "/settings/fields?module=Accounts");
    expect(
      (fields.json.fields as { api_name: string; custom_field: boolean }[]).find(
        (f) => f.api_name === "DUNS_Number",
      ),
    ).toMatchObject({ custom_field: true });
  });
});

describe("zoho_crm seed: the dealer book in parts (UCC volume tests)", () => {
  it("fits each part in a set, the same every time, deals on their own part's accounts", () => {
    const all = Array.from({ length: BOOK_PARTS }, (_, i) =>
      build("zoho_crm.equipment_dealer_book", { part: i + 1 }),
    );
    expect(build("zoho_crm.equipment_dealer_book", { part: 2 })).toEqual(all[1]);
    for (const drafts of all) {
      expect(drafts.length).toBeGreaterThan(0);
      expect(drafts.length).toBeLessThanOrEqual(500);
      for (const d of drafts.filter((x) => x.kind === "Deals")) {
        expect(drafts[(d.data as { account: number }).account - 1]?.kind).toBe("Accounts");
      }
    }
    const book = dealerBook();
    expect(book.filings).toHaveLength(BOOK_MONTHS.length * BOOK_FILINGS_PER_MONTH);
    const outcomes = new Set(book.filings.map((f) => bookOutcome(book, f)));
    expect([...outcomes].sort()).toEqual(["Lost", "Not in Zoho", "Not involved", "Won"]);
  });
});
