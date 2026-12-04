// Test data for Google Drive (docs/test-data-plan.md S6): invoice-like files and folders in the
// connection's Mezonas folder, as Drive's file resource has them (name, mimeType, createdTime), put
// in the simulator.
//
// Lane B is the connector's own fake Drive (./fake.ts, `simulated`) as the simulated vendor: its
// state is the files under the connection's folder, so `drive.file.list` returns what was seeded as
// Drive would, and only files "the app made" are visible, as under `drive.file`.
//
// There is no Lane A: Google offers no sandbox account, and nothing on a connection says whether the
// Google account behind it is a test one. A client's Drive looks like any other, so `vendor` is left
// out and `isSandbox` is never asked: a real Drive is never seeded.
//
// File bytes: the simulated fetch carries only text bodies, so `drive.file.upload` (which sends
// bytes) is refused by the simulated Drive (501). A seeded file carries its text as its content
// (so it has a size); the listing tool reads no bytes, and no tool downloads one.

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
import { utf8 } from "../runtime";
import {
  between,
  hasSeedReference,
  pick,
  type SeedDraft,
  type SeedDriver,
  type SeedMade,
  type SeedOutcome,
  type SeedRecord,
  type SeedScenario,
  type SimulatedAnswer,
  type SimulatedRequest,
  type Simulator,
} from "../seed";
import { type FakeDriveState, fakeGoogleDrive, simulatedAddressFor } from "./fake";
import {
  DRIVE_FILE_SCOPE,
  DRIVE_FOLDER_MIME,
  GDRIVE_CONNECTOR_ID,
  GdriveCredentials,
} from "./index";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const Name = z.string().min(1).max(200);

/** A folder under the connection's Mezonas folder. */
export const GdriveFolderData = z.strictObject({
  name: Name,
  createdTime: z.iso.datetime().optional(),
});

/**
 * A file, in Drive's own field names. `folder` is the number of a folder record in the same set (a
 * record never names anything outside its set); left out, the file is in the Mezonas folder itself.
 * `text` is the file's content.
 */
export const GdriveFileData = z.strictObject({
  name: Name,
  mimeType: z.string().min(3).max(100).default("application/pdf"),
  createdTime: z.iso.datetime().optional(),
  folder: z.number().int().min(1).optional(),
  text: z.string().max(20_000).optional(),
});
type FileData = z.infer<typeof GdriveFileData>;

/** The folder every simulated connection has (its config names it); state is per connection. */
export const SIMULATED_DRIVE_ROOT = "1MezonasSimulatedFolder";

/** The id a seeded file or folder has in the simulator: the reference makes it unique. */
export const seedFileId = (reference: string) => `mzseed-${reference}`;

// DECISION: the reference goes in the file's (or folder's) name, before the extension: the name is
// what Drive's listing and search show, and the connector's `drive.file.list` returns.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const data = (draft.kind === "folder" ? GdriveFolderData : GdriveFileData).parse(draft.data);
  const dot = draft.kind === "folder" ? -1 : data.name.lastIndexOf(".");
  const name =
    dot > 0
      ? `${data.name.slice(0, dot)} ${reference}${data.name.slice(dot)}`
      : `${data.name} ${reference}`;
  return { ...data, name } as JsonObject;
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const dayBefore = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

const at = (day: string, random: () => number): string =>
  `${day}T${String(between(random, 7, 17)).padStart(2, "0")}:${String(between(random, 0, 59)).padStart(2, "0")}:00.000Z`;

const money = (random: () => number) =>
  dec(`${between(random, 40, 9000)}.${String(between(random, 0, 99)).padStart(2, "0")}`).toFixed(2);

const invoiceFiles: SeedScenario = {
  name: "gdrive.invoice_files",
  title: "Vendor invoices in the Mezonas folder",
  description:
    "PDF invoices from Ridgeline's vendors, filed in the Mezonas folder; with 4 or more, half of them in an 'Invoices to file' folder.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(8),
    seed: z.number().int().default(1),
    days: z.number().int().min(1).max(180).default(30),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const count = Number(params.count);
    const days = Number(params.days);
    const drafts: SeedDraft[] = [];
    const inFolder = count >= 4 ? Math.floor(count / 2) : 0;
    if (inFolder > 0) {
      drafts.push({
        kind: "folder",
        data: { name: "Invoices to file", createdTime: at(ctx.today, ctx.random) } as JsonObject,
      });
    }
    for (let i = 0; i < count; i++) {
      const vendor = pick(ctx.random, ctx.business.vendors);
      const number = between(ctx.random, 1000, 9999);
      const day = dayBefore(ctx.today, between(ctx.random, 0, days - 1));
      const data: FileData = {
        name: `${vendor.name} invoice ${number}.pdf`,
        mimeType: "application/pdf",
        createdTime: at(day, ctx.random),
        text: `INVOICE ${number}\n${vendor.name}\nBill to: ${ctx.business.name}\nDate: ${day}\nTotal due: ${money(ctx.random)} USD\n`,
        ...(i < inFolder ? { folder: 1 } : {}),
      };
      drafts.push({ kind: "file", data: data as JsonObject });
    }
    return drafts;
  },
};

const projectDocuments: SeedScenario = {
  name: "gdrive.project_documents",
  title: "Project paperwork",
  description:
    "Permits, lien waivers and change orders for Ridgeline's customers' jobs, as PDFs and one Word file, in the Mezonas folder.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(6),
    seed: z.number().int().default(1),
    days: z.number().int().min(1).max(180).default(60),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const kinds = ["building permit", "lien waiver", "change order"];
    return Array.from({ length: Number(params.count) }, (_, i) => {
      const customer = pick(ctx.random, ctx.business.customers);
      const kind = pick(ctx.random, kinds);
      const day = dayBefore(ctx.today, between(ctx.random, 0, Number(params.days) - 1));
      const word = i === 2;
      const data: FileData = {
        name: `${customer.name} ${kind}${word ? ".docx" : ".pdf"}`,
        mimeType: word
          ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
          : "application/pdf",
        createdTime: at(day, ctx.random),
        text: `${kind.toUpperCase()}\nJob for ${customer.name}\nContractor: ${ctx.business.name}\nDate: ${day}\n`,
      };
      return { kind: "file", data: data as JsonObject };
    });
  },
};

// ── Lane B: the simulated Drive ──────────────────────────────────────────────────────────────────

const connectionOfToken = (token: string) => token.split(".")[3] ?? "unknown";

function loaded(state: JsonObject) {
  const drive = fakeGoogleDrive({ simulated: true });
  drive.restore(state as unknown as FakeDriveState);
  return drive;
}

const simulator: Simulator = {
  credentials: (token) =>
    GdriveCredentials.parse({
      accessToken: token,
      refreshToken: token,
      expiresAt: "2099-01-01T00:00:00.000Z", // a simulated session never needs a refresh
      tokenType: "Bearer",
      scope: DRIVE_FILE_SCOPE,
      address: simulatedAddressFor(connectionOfToken(token)),
    }) as unknown as JsonObject,
  account: (connectionId) => {
    const address = simulatedAddressFor(connectionId);
    return {
      externalAccountId: address,
      // What a sign-in leaves on the connection (gdrive/index.ts `handleCallback`).
      config: {
        address,
        folderId: SIMULATED_DRIVE_ROOT,
        folderName: "Mezonas - Simulated",
        folderUrl: `https://drive.google.com/drive/folders/${SIMULATED_DRIVE_ROOT}`,
        scopes: ["drive.file"],
      },
    };
  },
  initial: () => {
    const drive = fakeGoogleDrive({ simulated: true });
    drive.add({
      id: SIMULATED_DRIVE_ROOT,
      name: "Mezonas - Simulated",
      mimeType: DRIVE_FOLDER_MIME,
      parents: ["root"],
    });
    return drive.snapshot() as unknown as JsonObject;
  },

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const drive = loaded(state);
    const before = JSON.stringify(drive.snapshot());
    const res = await drive.fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(req.body !== undefined ? { body: req.body } : {}),
    });
    const text = await res.text();
    const after = drive.snapshot();
    return {
      status: res.status,
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ...(JSON.stringify(after) !== before ? { state: after as unknown as JsonObject } : {}),
    };
  },

  seed(state, records: readonly SeedRecord[]) {
    const drive = loaded(state);
    const made: SeedMade[] = [];
    for (const r of records) {
      const id = seedFileId(r.reference);
      if (r.kind === "folder") {
        const data = r.data as unknown as z.infer<typeof GdriveFolderData>;
        drive.add({
          id,
          name: data.name,
          mimeType: DRIVE_FOLDER_MIME,
          parents: [SIMULATED_DRIVE_ROOT],
          ...(data.createdTime ? { createdTime: data.createdTime } : {}),
        });
        made.push({ kind: "folder", id });
        continue;
      }
      const data = r.data as unknown as FileData;
      let parent = SIMULATED_DRIVE_ROOT;
      if (data.folder !== undefined) {
        // Only a folder this set made, and only one made before this file.
        const folder = records.find((x) => x.kind === "folder" && x.n === data.folder);
        if (!folder || folder.n >= r.n) {
          throw new Error(`file ${r.n} names folder ${data.folder}, which isn't in this set`);
        }
        parent = seedFileId(folder.reference);
      }
      drive.add({
        id,
        name: data.name,
        mimeType: data.mimeType,
        parents: [parent],
        bytes: utf8(data.text ?? ""),
        ...(data.createdTime ? { createdTime: data.createdTime } : {}),
      });
      made.push({ kind: "file", id });
    }
    return { state: drive.snapshot() as unknown as JsonObject, made };
  },

  remove(state, made) {
    const drive = loaded(state);
    const outcomes: SeedOutcome[] = made.map(() => "left");
    // Files before folders, and a folder only once nothing is left in it.
    const order = made
      .map((m, i) => ({ m, i, folder: drive.files.get(m.id)?.mimeType === DRIVE_FOLDER_MIME }))
      .sort((a, b) => Number(a.folder) - Number(b.folder));
    for (const { m, i, folder } of order) {
      // Read first: ours only if it is there and still has this set's reference in its name.
      const file = drive.files.get(m.id);
      if (!file || !m.reference || !hasSeedReference(file.name, m.reference)) continue;
      if (folder && [...drive.files.values()].some((f) => f.parents.includes(m.id))) continue;
      drive.files.delete(m.id);
      outcomes[i] = "removed";
    }
    return { state: drive.snapshot() as unknown as JsonObject, outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

export const gdriveSeedDriver: SeedDriver = {
  connector: GDRIVE_CONNECTOR_ID,
  scenarios: [invoiceFiles, projectDocuments],
  kinds: {
    file: GdriveFileData as unknown as z.ZodType<JsonObject>,
    folder: GdriveFolderData as unknown as z.ZodType<JsonObject>,
  },
  mark,
  simulator,
};
