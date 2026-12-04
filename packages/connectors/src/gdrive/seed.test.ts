// Google Drive's seed driver (docs/test-data-plan.md S6): scenarios are the same for the same inputs
// and every record carries its reference; the simulated Drive is the connector's own fake, so the
// connector's list tool reads what was seeded, and cleanup takes out only what carries the set's
// reference. There is no vendor lane to test: Google has no sandbox the connection can prove.

import type { JsonObject } from "@countersign/core";
import { describe, expect, it } from "vitest";
import type { ConnectionContext } from "../connector";
import { memoryCredentials } from "../credentials-accessor";
import type { FetchLike } from "../http";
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
import { createGdriveConnector, type DriveFetch, GDRIVE_CONNECTOR_ID, GDRIVE_TOOLS } from "./index";
import { gdriveSeedDriver, SIMULATED_DRIVE_ROOT, seedFileId } from "./seed";

const TENANT = "0192f7a0-0000-7000-8000-0000000000aa";
const CONNECTION = "0192f7a0-0000-7000-8000-000000000003";
const OTHER_CONNECTION = "0192f7a0-0000-7000-8000-000000000004";
const SECRET = "state-secret-".repeat(4);
const TODAY = "2026-12-04";
const NOW = new Date(`${TODAY}T15:00:00.000Z`);

const business: SampleBusiness = {
  name: "Ridgeline Builders",
  domain: "ridgeline.example",
  vendors: [{ name: "Cascade Lumber" }, { name: "Summit Electric Supply" }],
  customers: [{ name: "Alder Homes" }, { name: "Birch Family Trust" }],
  items: [],
  people: [],
};

const scenario = (name: string) => {
  const s = gdriveSeedDriver.scenarios.find((x) => x.name === name);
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
    return { kind: d.kind, data: gdriveSeedDriver.mark(d, reference), n: i + 1, reference };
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
async function simulatedDrive(connectionId = CONNECTION) {
  const sim = gdriveSeedDriver.simulator;
  if (!sim) throw new Error("no simulator");
  const store = new MemoryStore();
  const target = { connector: GDRIVE_CONNECTOR_ID, tenantId: TENANT, connectionId };
  const token = await simulatedToken(SECRET, target);
  const fetch = simulatedFetch({
    real: async () => {
      throw new Error("the real Google was called");
    },
    secret: SECRET,
    store,
    simulators: { [GDRIVE_CONNECTOR_ID]: sim },
  });
  const connector = createGdriveConnector({
    clientId: "id",
    clientSecret: "secret",
    fetch: fetch as unknown as DriveFetch,
  });
  const account = sim.account(connectionId);
  const credentials = memoryCredentials(await sim.credentials(token));
  const ctx: ConnectionContext = {
    tenantId: TENANT,
    connection: {
      id: connectionId,
      tenantId: TENANT,
      connector: GDRIVE_CONNECTOR_ID,
      status: "connected",
      externalAccountId: account.externalAccountId,
      config: account.config,
      permissions: {},
    },
    credentials,
    logger: noopLogger,
    now: () => NOW,
  };
  const save = async (state: JsonObject) => {
    expect(await store.save(target, state, store.state ? String(store.version) : null)).toBe(true);
  };
  await save(sim.initial());
  return { sim, store, connector, ctx, credentials, save, fetch: fetch as FetchLike };
}

async function listed(c: Awaited<ReturnType<typeof simulatedDrive>>) {
  const r = await runReadTool(c.connector, GDRIVE_TOOLS.list, { path: "", limit: 100 }, c.ctx);
  return (r.output as { files: { name: string; folder: boolean; size: number | null }[] }).files;
}

describe("gdrive seed: scenarios", () => {
  it("give the same files for the same seed, and others for another", () => {
    expect(build("gdrive.invoice_files", { count: 8 })).toEqual(
      build("gdrive.invoice_files", { count: 8 }),
    );
    expect(build("gdrive.invoice_files", { count: 8 })).not.toEqual(
      build("gdrive.invoice_files", { count: 8 }, 2),
    );
    expect(build("gdrive.project_documents", { count: 4 })).toEqual(
      build("gdrive.project_documents", { count: 4 }),
    );
  });

  it("make invoice PDFs from the vendors, half of them in a folder of the same set", () => {
    const drafts = build("gdrive.invoice_files", { count: 6 });
    expect(drafts.filter((d) => d.kind === "folder")).toHaveLength(1);
    const files = records(drafts).filter((r) => r.kind === "file");
    expect(files).toHaveLength(6);
    expect(files.filter((f) => (f.data as { folder?: number }).folder === 1)).toHaveLength(3);
    expect(
      files.every((f) =>
        /^(Cascade Lumber|Summit Electric Supply) invoice \d{4} MZ-SEED-4f2a-\d{4}\.pdf$/.test(
          String((f.data as { name: string }).name),
        ),
      ),
    ).toBe(true);
    expect(build("gdrive.invoice_files", { count: 3 }).some((d) => d.kind === "folder")).toBe(
      false,
    );
    for (const count of [1, 2, 3, 4, 7]) {
      expect(
        build("gdrive.invoice_files", { count }).filter((d) => d.kind === "file"),
      ).toHaveLength(count);
    }
  });

  it("put the reference in every record's name, and refuse a record that doesn't fit", () => {
    for (const name of ["gdrive.invoice_files", "gdrive.project_documents"]) {
      for (const r of records(build(name, { count: 6 }))) {
        expect(hasSeedReference((r.data as { name: string }).name, r.reference)).toBe(true);
      }
    }
    const file = gdriveSeedDriver.kinds.file;
    expect(file?.safeParse({ name: "a.pdf" }).success).toBe(true);
    expect(file?.safeParse({ name: "" }).success).toBe(false);
    expect(file?.safeParse({ name: "a.pdf", parents: ["elsewhere"] }).success).toBe(false);
  });

  it("give two sets of one scenario different names", () => {
    const a = records(build("gdrive.invoice_files", { count: 5 }), "aaaa");
    const b = records(build("gdrive.invoice_files", { count: 5 }), "bbbb");
    const names = [...a, ...b].map((r) => (r.data as { name: string }).name);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe("gdrive seed: the simulated Drive (Lane B)", () => {
  it("stores the credentials and account a sign-in would, one per connection", async () => {
    const a = await simulatedDrive();
    const b = await simulatedDrive(OTHER_CONNECTION);
    const creds = (await a.ctx.credentials.get()) as { accessToken: string; address: string };
    expect(creds.accessToken).toMatch(/^mzsim\.gdrive\./);
    expect(a.ctx.connection.externalAccountId).toBe(creds.address);
    expect(a.ctx.connection.externalAccountId).not.toBe(b.ctx.connection.externalAccountId);
    expect(a.ctx.connection.externalAccountId).toContain(CONNECTION);
    expect(a.ctx.connection.config).toMatchObject({ folderId: SIMULATED_DRIVE_ROOT });
  });

  it("lists seeded files through the connector's own tool, with their sizes", async () => {
    const c = await simulatedDrive();
    expect(await listed(c)).toEqual([]);
    const recs = records(build("gdrive.invoice_files", { count: 6 }));
    const seeded = await c.sim.seed(c.store.state as JsonObject, recs);
    expect(seeded.made.map((m) => m.id)).toEqual(recs.map((r) => seedFileId(r.reference)));
    await c.save(seeded.state);

    const files = await listed(c);
    // The folder, and the three files outside it.
    expect(files.filter((f) => f.folder).map((f) => f.name)).toEqual([
      "Invoices to file MZ-SEED-4f2a-0001",
    ]);
    const outside = files.filter((f) => !f.folder);
    expect(outside).toHaveLength(3);
    expect(outside.every((f) => f.name.includes("MZ-SEED-4f2a-") && (f.size ?? 0) > 0)).toBe(true);
    // The folder's files are under it.
    const inside = await runReadTool(
      c.connector,
      GDRIVE_TOOLS.list,
      { path: "Invoices to file MZ-SEED-4f2a-0001", limit: 100 },
      c.ctx,
    );
    expect((inside.output as { files: unknown[] }).files).toHaveLength(3);
  });

  it("answers a token refresh from the simulator, so an expired token still reads", async () => {
    const c = await simulatedDrive();
    await c.credentials.set({
      ...(c.credentials.current() ?? {}),
      expiresAt: "2026-12-04T14:00:00.000Z",
    });
    expect(await listed(c)).toEqual([]);
    expect(c.credentials.current()).toMatchObject({
      accessToken: expect.stringMatching(/^mzsim\./),
    });
  });

  it("refuses an upload (no bytes reach the simulator), and doesn't save state for a read", async () => {
    const c = await simulatedDrive();
    const version = c.store.version;
    await listed(c);
    expect(c.store.version).toBe(version);
    const start = await c.fetch(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${((await c.ctx.credentials.get()) as { accessToken: string }).accessToken}`,
        },
        body: JSON.stringify({ name: "x.pdf", parents: [SIMULATED_DRIVE_ROOT] }),
      },
    );
    expect(start.status).toBe(501);
  });

  it("removes exactly the set's files, leaves another set's, and a second cleanup is a no-op", async () => {
    const c = await simulatedDrive();
    const a = await c.sim.seed(
      c.store.state as JsonObject,
      records(build("gdrive.invoice_files", { count: 5 }), "aaaa"),
    );
    const b = await c.sim.seed(
      a.state,
      records(build("gdrive.project_documents", { count: 3 }), "bbbb"),
    );
    await c.save(b.state);
    expect(await listed(c)).toHaveLength(1 + 3 + 3);

    const made = a.made.map((m, i) => ({ ...m, reference: seedReference("aaaa", i + 1) }));
    const cleaned = await c.sim.remove(b.state, made);
    expect(cleaned.outcomes).toEqual(made.map(() => "removed"));
    await c.save(cleaned.state);
    const left = await listed(c);
    expect(left).toHaveLength(3);
    expect(left.every((f) => f.name.includes("MZ-SEED-bbbb-"))).toBe(true);

    const again = await c.sim.remove(cleaned.state, made);
    expect(again.outcomes).toEqual(made.map(() => "left"));
    expect(again.state).toEqual(cleaned.state);
  });

  it("leaves a file that no longer carries the reference, or has none given", async () => {
    const c = await simulatedDrive();
    const recs = records(build("gdrive.project_documents", { count: 2 }));
    const seeded = await c.sim.seed(c.store.state as JsonObject, recs);
    const first = recs[0];
    const second = recs[1];
    if (!first || !second) throw new Error("no records");
    const out = await c.sim.remove(seeded.state, [
      { ...(seeded.made[0] as { kind: string; id: string }), reference: "MZ-SEED-zzzz-0001" },
      { ...(seeded.made[1] as { kind: string; id: string }) },
    ]);
    expect(out.outcomes).toEqual(["left", "left"]);
    expect(out.state).toEqual(seeded.state);
  });

  it("refuses a file that names a folder outside its set", async () => {
    const c = await simulatedDrive();
    const recs = records([
      { kind: "file", data: { name: "a.pdf", mimeType: "application/pdf", folder: 7 } },
    ]);
    expect(() => c.sim.seed(c.store.state as JsonObject, recs)).toThrow(/isn't in this set/);
  });
});

describe("gdrive seed: the driver", () => {
  it("has no vendor lane: Google has no sandbox a connection can prove", () => {
    expect(gdriveSeedDriver.vendor).toBeUndefined();
    expect(gdriveSeedDriver.connector).toBe("gdrive");
    expect(gdriveSeedDriver.scenarios.map((s) => s.name)).toEqual([
      "gdrive.invoice_files",
      "gdrive.project_documents",
    ]);
  });
});
