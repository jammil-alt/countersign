// OneDrive's seed driver (docs/test-data-plan.md S6): scenarios are the same for the same inputs and
// every file carries its reference; the simulated OneDrive is the connector's own fake, so
// `drive.file.list` returns what was seeded, under the app folder and its month folders, and cleanup
// takes it out again.

import type { JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import { runReadTool } from "../invoke";
import { noopLogger } from "../logger";
import { MICROSOFT_TOKEN_URL } from "../microsoft/identity";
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
import { createOnedriveConnector, ONEDRIVE_CONNECTOR_ID, ONEDRIVE_TOOLS } from "./index";
import { onedriveSeedDriver } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000004";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [{ name: "Cascade Lumber" }, { name: "Summit Concrete" }],
  customers: [{ name: "Alder Homes" }],
  items: [],
  people: [],
};

const scenario = (name: string) => {
  const s = onedriveSeedDriver.scenarios.find((x) => x.name === name);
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
    return { kind: d.kind, data: onedriveSeedDriver.mark(d, reference), n: i + 1, reference };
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

async function simulatedOnedrive(connectionId = CONNECTION) {
  const sim = onedriveSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = { connector: ONEDRIVE_CONNECTOR_ID, tenantId: TENANT, connectionId };
  const token = await simulatedToken(SECRET, target);
  const calls: string[] = [];
  const fetch = simulatedFetch({
    real: async (url) => {
      calls.push(url);
      throw new Error("the real Microsoft was called");
    },
    secret: SECRET,
    store,
    simulators: { [ONEDRIVE_CONNECTOR_ID]: sim },
    now: () => NOW,
  });
  const connector = createOnedriveConnector({ clientId: "id", clientSecret: "secret", fetch });
  const account = sim.account(connectionId);
  const credentials = await sim.credentials(token);
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: connectionId,
      tenantId: TENANT,
      connector: ONEDRIVE_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: {},
    },
    credentials: memoryCredentials(credentials),
    logger: noopLogger,
    now: () => NOW,
  };
  const state = async () => (await store.load(target))?.state ?? sim.initial();
  const save = async (next: JsonObject) => {
    expect(await store.save(target, next, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  return { sim, store, connector, ctx, state, save, fetch, token, calls, credentials };
}

async function list(c: Awaited<ReturnType<typeof simulatedOnedrive>>, path = "") {
  const out = await runReadTool(c.connector, ONEDRIVE_TOOLS.list, { path, limit: 100 }, c.ctx);
  return (
    out as unknown as {
      output: { path: string; folderId: string | null; files: { name: string; folder: boolean }[] };
    }
  ).output;
}

describe("onedrive seed: scenarios", () => {
  it("give the same files for the same seed, and others for another", () => {
    const a = build("onedrive.invoice_files", { count: 4 });
    expect(a).toEqual(build("onedrive.invoice_files", { count: 4 }));
    expect(a).not.toEqual(build("onedrive.invoice_files", { count: 4 }, 2));
    expect(build("onedrive.monthly_bills", { count: 5 })).toEqual(
      build("onedrive.monthly_bills", { count: 5 }),
    );
  });

  it("make invoices from Ridgeline's vendors, and month folders for the monthly scenario", () => {
    const drafts = build("onedrive.monthly_bills", { count: 6, months: 3 });
    const folders = drafts.map((d) => (d.data as { folder: string }).folder);
    expect(new Set(folders)).toEqual(new Set(["Bills/2026/12", "Bills/2026/11", "Bills/2026/10"]));
    for (const d of drafts) {
      const text = (d.data as { text: string }).text;
      expect(text).toMatch(/^INVOICE INV-\d{4}\nFrom: (Cascade Lumber|Summit Concrete)\n/);
      expect(text).toMatch(/Total due: \d+\.\d{2} USD/);
    }
  });

  it("put the reference at the front of every file name, and refuse a name OneDrive wouldn't take", () => {
    for (const name of ["onedrive.invoice_files", "onedrive.monthly_bills"]) {
      for (const r of records(build(name, { count: 4 }))) {
        expect(hasSeedReference(r.data, r.reference)).toBe(true);
        expect((r.data as { name: string }).name.startsWith(`${r.reference} `)).toBe(true);
      }
    }
    const kind = onedriveSeedDriver.kinds.file;
    const ok = { folder: "Bills/2026/12", name: "a.txt", text: "x" };
    expect(kind?.safeParse(ok).success).toBe(true);
    expect(kind?.safeParse({ ...ok, name: "a:b.txt" }).success).toBe(false);
    expect(kind?.safeParse({ ...ok, folder: "Bills/../x" }).success).toBe(false);
    expect(kind?.safeParse({ ...ok, extra: 1 }).success).toBe(false);
  });
});

describe("onedrive seed: the simulated OneDrive (Lane B)", () => {
  it("stores the credentials and account a sign-in would, one account a connection", async () => {
    const c = await simulatedOnedrive();
    const creds = (await c.ctx.credentials.get()) as { accessToken: string; refreshToken: string };
    expect(creds.accessToken).toMatch(/^mzsim\.onedrive\./);
    expect(creds.refreshToken).toBe(creds.accessToken);
    const other = onedriveSeedDriver.simulator?.account("0192f7a0-0000-7000-8000-000000000005");
    expect(other?.externalAccountId).not.toBe(c.ctx.connection.externalAccountId);
    expect(c.ctx.connection.externalAccountId).toContain(CONNECTION);
  });

  it("answers a token refresh with the same token, never sending it to Microsoft", async () => {
    const c = await simulatedOnedrive();
    const res = await c.fetch(MICROSOFT_TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: `grant_type=refresh_token&refresh_token=${c.token}&client_id=id&client_secret=secret`,
    });
    expect(res.status).toBe(200);
    expect(JSON.parse(await res.text())).toMatchObject({ access_token: c.token });
    expect(c.calls).toEqual([]);
  });

  it("starts with an empty app folder, then lists seeded files as Graph would", async () => {
    const c = await simulatedOnedrive();
    expect((await list(c)).files).toEqual([]);
    const recs = records(build("onedrive.invoice_files", { count: 3 }));
    const seeded = await c.sim.seed(await c.state(), recs);
    expect(seeded.made.map((m) => m.kind)).toEqual(["file", "file", "file"]);
    await c.save(seeded.state);

    const there = await list(c, "Bills/Incoming");
    expect(there.files).toHaveLength(3);
    expect(there.files.every((f) => f.name.startsWith("MZ-SEED-4f2a-"))).toBe(true);
    // The folder is under the app folder: the root lists it, as a folder.
    expect((await list(c)).files).toEqual([
      expect.objectContaining({ name: "Bills", folder: true }),
    ]);
  });

  it("files the monthly scenario under Bills/{yyyy}/{MM}", async () => {
    const c = await simulatedOnedrive();
    const recs = records(build("onedrive.monthly_bills", { count: 6, months: 2 }));
    await c.save((await c.sim.seed(await c.state(), recs)).state);
    expect((await list(c, "Bills/2026/12")).files).toHaveLength(3);
    expect((await list(c, "Bills/{yyyy}/{MM}")).files).toHaveLength(3);
    expect((await list(c, "Bills/2026/11")).files).toHaveLength(3);
  });

  it("removes exactly the set's files and leaves the others; twice is a no-op", async () => {
    const c = await simulatedOnedrive();
    const recsA = records(build("onedrive.invoice_files", { count: 2 }), "aaaa");
    const a = await c.sim.seed(await c.state(), recsA);
    const b = await c.sim.seed(
      a.state,
      records(build("onedrive.invoice_files", { count: 2, folder: "Bills/Other" }), "bbbb"),
    );
    await c.save(b.state);

    // A ledger entry whose file doesn't carry its reference (a renamed file) is left alone.
    const wrong = a.made.map((m) => ({ ...m, reference: "MZ-SEED-zzzz-0001" }));
    const kept = await c.sim.remove(b.state, wrong);
    expect(kept.outcomes).toEqual(["left", "left"]);
    expect(kept.state).toEqual(b.state);
    // And so is one with no reference at all.
    expect((await c.sim.remove(b.state, a.made)).outcomes).toEqual(["left", "left"]);

    const madeA = a.made.map((m, i) => ({ ...m, reference: recsA[i]?.reference ?? "" }));
    const cleaned = await c.sim.remove(b.state, madeA);
    expect(cleaned.outcomes).toEqual(["removed", "removed"]);
    await c.save(cleaned.state);
    expect((await list(c, "Bills/Incoming")).files).toEqual([]);
    expect((await list(c, "Bills/Other")).files).toHaveLength(2);
    const again = await c.sim.remove(cleaned.state, madeA);
    expect(again.outcomes).toEqual(["left", "left"]);
    expect(again.state).toEqual(cleaned.state);
  });

  it("saves no state for a read", async () => {
    const c = await simulatedOnedrive();
    const before = c.store.version;
    await list(c);
    expect(c.store.version).toBe(before);
  });

  it("refuses a forged token, and has no vendor lane", async () => {
    const c = await simulatedOnedrive();
    const forged = memoryCredentials({
      accessToken: `${c.token.slice(0, -4)}0000`,
      expiresAt: "2099-01-01T00:00:00.000Z",
    });
    await expect(
      runReadTool(
        c.connector,
        ONEDRIVE_TOOLS.list,
        { path: "" },
        { ...c.ctx, credentials: forged },
      ),
    ).rejects.toThrow();
    expect(onedriveSeedDriver.vendor).toBeUndefined();
  });
});
