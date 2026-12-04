// Test data for OneDrive (docs/test-data-plan.md S6): invoice-like files in the Mezonas app folder,
// as Graph lists them, for the connector's `drive.file.list`.
//
// Lane B is the connector's own fake OneDrive (./fake.ts) in its `simulated` mode: its drive is the
// state, and a seeded file is put under the app folder (folders made as needed), so the list tool
// reads it back as Graph would answer. There is no Lane A (`vendor` is left out): Microsoft offers
// no sandbox tenant a connection can be proven to be on (a developer tenant looks like any other
// work account from its token), and a client's own OneDrive is never ours to write into.
//
// Files are text. The simulated fetch passes only text bodies (seed.ts), so a file an agent uploads
// through `drive.file.upload` is stored in the simulator with its name and folder but no bytes.

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
import {
  answerFromFake,
  simulatedMicrosoftAddress,
  simulatedMicrosoftCredentials,
} from "../microsoft/seed";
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
import { fakeOnedrive } from "./fake";
import { ONEDRIVE_CONNECTOR_ID, ONEDRIVE_GRAPH_SCOPE, onedriveName } from "./index";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const safe = (s: string) => onedriveName(s) === s;

/** A file to put in the app folder: `folder` is the path under it (`Bills/2026/12`). */
export const OnedriveFileData = z.strictObject({
  folder: z
    .string()
    .min(1)
    .max(200)
    .refine((p) => p.split("/").every((s) => s !== "" && s !== ".." && safe(s)), {
      message: "folder names OneDrive accepts, joined by /",
    }),
  name: z.string().min(1).max(200).refine(safe, { message: "a file name OneDrive accepts" }),
  text: z.string().max(20_000),
  mimeType: z.string().min(1).max(100).optional(),
});
type FileData = z.infer<typeof OnedriveFileData>;

// DECISION: the reference goes at the front of the file name, the field OneDrive shows and
// searches; it also makes the name unique between two sets of the same scenario.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const data = OnedriveFileData.parse(draft.data);
  return { ...data, name: `${reference} ${data.name}` } as JsonObject;
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

function invoiceText(
  ctx: { business: { name: string }; random: () => number },
  vendor: string,
  number: string,
  date: string,
): string {
  const lines = Array.from({ length: between(ctx.random, 1, 3) }, (_, i) => {
    const qty = between(ctx.random, 1, 40);
    const unit = dec(`${between(ctx.random, 4, 180)}.${pad(between(ctx.random, 0, 99))}`);
    return { text: `Line ${i + 1}`, qty, unit, total: unit.times(qty) };
  });
  const total = lines.reduce((sum, l) => sum.plus(l.total), dec("0"));
  return [
    `INVOICE ${number}`,
    `From: ${vendor}`,
    `Bill to: ${ctx.business.name}`,
    `Date: ${date}`,
    ...lines.map((l) => `${l.text}  ${l.qty} x ${l.unit.toFixed(2)} = ${l.total.toFixed(2)}`),
    `Total due: ${total.toFixed(2)} USD`,
    "",
  ].join("\n");
}

const dayBefore = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

const invoiceFiles: SeedScenario = {
  name: "onedrive.invoice_files",
  title: "Vendor invoices in one folder",
  description:
    "Invoice files from Ridgeline's vendors in one folder of the app folder, dated over the last days.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(6),
    seed: z.number().int().default(1),
    folder: z
      .string()
      .min(1)
      .max(200)
      .refine((p) => p.split("/").every((s) => s !== "" && s !== ".." && safe(s)))
      .default("Bills/Incoming"),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    return Array.from({ length: Number(params.count) }, (): SeedDraft => {
      const vendor = pick(ctx.random, ctx.business.vendors).name;
      const date = dayBefore(ctx.today, between(ctx.random, 0, 28));
      const number = `INV-${between(ctx.random, 1000, 9999)}`;
      const data: FileData = {
        folder: String(params.folder),
        name: `${vendor} ${number}.txt`.replace(/[^A-Za-z0-9 ._-]/g, "-"),
        text: invoiceText(ctx, vendor, number, date),
        mimeType: "text/plain",
      };
      return { kind: "file", data: data as JsonObject };
    });
  },
};

const monthlyBills: SeedScenario = {
  name: "onedrive.monthly_bills",
  title: "Invoices filed by month",
  description:
    "Invoice files in Bills/{yyyy}/{MM} folders, as `drive.file.upload` files them, over the last months.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(9),
    seed: z.number().int().default(1),
    months: z.number().int().min(1).max(12).default(3),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const [year, month] = ctx.today.split("-").map(Number) as [number, number];
    return Array.from({ length: Number(params.count) }, (_, i): SeedDraft => {
      const back = i % Number(params.months);
      const at = new Date(Date.UTC(year, month - 1 - back, 1));
      const yyyy = String(at.getUTCFullYear());
      const mm = pad(at.getUTCMonth() + 1);
      const vendor = pick(ctx.random, ctx.business.vendors).name;
      const number = `INV-${between(ctx.random, 1000, 9999)}`;
      const data: FileData = {
        folder: `Bills/${yyyy}/${mm}`,
        name: `${vendor} ${number}.txt`.replace(/[^A-Za-z0-9 ._-]/g, "-"),
        text: invoiceText(ctx, vendor, number, `${yyyy}-${mm}-${pad(between(ctx.random, 1, 28))}`),
        mimeType: "text/plain",
      };
      return { kind: "file", data: data as JsonObject };
    });
  },
};

// ── Lane B: the simulated OneDrive ───────────────────────────────────────────────────────────────

/** The app folder's id in every simulated drive: the fake makes it first. */
const APP_ROOT_ID = fakeOnedrive({ simulated: true }).ensureAppRoot();

function loaded(state: JsonObject) {
  const drive = fakeOnedrive({ simulated: true });
  drive.restore(state as unknown as Parameters<typeof drive.restore>[0]);
  return drive;
}

const simulator: Simulator = {
  credentials: (token) =>
    simulatedMicrosoftCredentials(token, `https://graph.microsoft.com/${ONEDRIVE_GRAPH_SCOPE}`),
  account: (connectionId) => ({
    externalAccountId: simulatedMicrosoftAddress(connectionId),
    // What a sign-in leaves on the connection (onedrive/index.ts `handleCallback`).
    config: {
      address: simulatedMicrosoftAddress(connectionId),
      folderId: APP_ROOT_ID,
      folderName: "Mezonas",
      folderUrl: `https://onedrive.example/${APP_ROOT_ID}`,
      scopes: [ONEDRIVE_GRAPH_SCOPE],
    },
  }),
  // A new OneDrive: the drive's root and an empty app folder, as Microsoft makes it on first use.
  initial() {
    const drive = fakeOnedrive({ simulated: true });
    drive.ensureAppRoot();
    return drive.snapshot() as unknown as JsonObject;
  },

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const drive = loaded(state);
    return answerFromFake(drive, () => drive.snapshot(), req);
  },

  seed(state, records: readonly SeedRecord[]) {
    const drive = loaded(state);
    const made: SeedMade[] = records.map((r) => {
      const data = r.data as unknown as FileData;
      const id = drive.putFile(
        data.folder.split("/"),
        data.name,
        data.text,
        data.mimeType ?? "text/plain",
      );
      return { kind: "file", id };
    });
    return { state: drive.snapshot() as unknown as JsonObject, made };
  },

  remove(state, made) {
    const drive = loaded(state);
    // Only a file that is there and still carries its set's reference is taken out; the folders
    // it made stay (they are as Graph leaves them).
    const outcomes: SeedOutcome[] = made.map((m) => {
      const item = drive.items.get(m.id);
      if (!item || item.folder || !m.reference) return "left";
      if (!hasSeedReference({ name: item.name }, m.reference)) return "left";
      drive.removeItem(m.id);
      return "removed";
    });
    return { state: drive.snapshot() as unknown as JsonObject, outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

export const onedriveSeedDriver: SeedDriver = {
  connector: ONEDRIVE_CONNECTOR_ID,
  scenarios: [invoiceFiles, monthlyBills],
  kinds: { file: OnedriveFileData as unknown as z.ZodType<JsonObject> },
  mark,
  simulator,
};
