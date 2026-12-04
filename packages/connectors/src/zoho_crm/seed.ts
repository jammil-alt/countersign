// Test data for Zoho CRM (docs/test-data-plan.md): accounts, contacts, leads and deals as Zoho's
// v8 JSON has them, in a simulated Zoho (Lane B).
//
// Zoho has no fake that keeps state (`testing.ts` answers from fixtures), so the simulator here is
// a small one that answers exactly the endpoints the connector calls: the refresh, `/org`, search,
// get, create and update, notes and tasks, the sync's list and deleted-records calls, field
// metadata and the watch. Its state is plain JSON: records by module, deletions, notes, tasks.
//
// What the connector READS is Leads, Contacts, Accounts and Deals (its tools and sync); notes and
// tasks are only ever written by it, so there is no activity kind to seed (the owner's D5: the
// connector's abilities stay as they are). A note or task an agent writes lands in the simulator
// and is kept, but is never read back by the connector.
//
// No vendor lane (Lane A): Zoho's Developer Edition org ("Mezonas Dev", NOTES.md) is a real
// sandbox-like org, but nothing proves a connection is to it: its API host (`developer.zohoapis.*`)
// has never been seen in a token's `api_domain` (UNCHECKED), and an org id isn't a guard. Until a
// run shows it, `vendor` is left out, so Lane A refuses and Zoho runs on Lane B only.

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
import { formDecode, parseUrl } from "../http";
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
import { ZOHO_CRM_CONNECTOR_ID, ZOHO_SCOPES } from "./index";
import { ZOHO_SYNC_FIELDS, ZOHO_SYNCED_MODULES, type ZohoSyncedModule } from "./sync";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const Day = z.iso.date();
const Text = z.string().min(1).max(255);
/** The record's place in the same set (1-based): the simulator turns it into Zoho's lookup. */
const Place = z.number().int().min(1);

/** An account (a company), in Zoho's field names. */
export const ZohoAccountData = z.strictObject({
  Account_Name: Z(200),
  Phone: Text.optional(),
  Website: Text.optional(),
  Account_Type: Text.optional(),
  Industry: Text.optional(),
  Description: z.string().max(32_000).optional(),
});

/** A contact; `account` is the place of its account in the same set. */
export const ZohoContactData = z.strictObject({
  First_Name: Text.optional(),
  Last_Name: Z(80),
  Email: Text.optional(),
  Phone: Text.optional(),
  Title: Text.optional(),
  Description: z.string().max(32_000).optional(),
  account: Place.optional(),
});

/** A lead. */
export const ZohoLeadData = z.strictObject({
  First_Name: Text.optional(),
  Last_Name: Z(80),
  Company: Text.optional(),
  Email: Text.optional(),
  Phone: Text.optional(),
  Lead_Status: Text.optional(),
  Lead_Source: Text.optional(),
  Description: z.string().max(32_000).optional(),
});

/** A deal; `account` and `contact` are the places of its account and contact in the same set. */
export const ZohoDealData = z.strictObject({
  Deal_Name: Z(120),
  Stage: Text,
  /** Zoho's currency JSON is a number. */
  Amount: z.number().finite().optional(),
  Closing_Date: Day.optional(),
  Pipeline: Text.optional(),
  Type: Text.optional(),
  Lead_Source: Text.optional(),
  Probability: z.number().int().min(0).max(100).optional(),
  Description: z.string().max(32_000).optional(),
  account: Place.optional(),
  contact: Place.optional(),
});

/** A non-empty string of at most `max` characters. */
function Z(max: number) {
  return z.string().min(1).max(max);
}

type AccountData = z.infer<typeof ZohoAccountData>;
type ContactData = z.infer<typeof ZohoContactData>;
type LeadData = z.infer<typeof ZohoLeadData>;
type DealData = z.infer<typeof ZohoDealData>;

export const ZOHO_SEED_KINDS = {
  Accounts: ZohoAccountData,
  Contacts: ZohoContactData,
  Leads: ZohoLeadData,
  Deals: ZohoDealData,
} as unknown as Readonly<Record<string, z.ZodType<JsonObject>>>;

const schemaOf = (kind: string): z.ZodType<JsonObject> => {
  const s = ZOHO_SEED_KINDS[kind];
  if (!s) throw new Error(`Zoho CRM has no seed kind ${kind}`);
  return s;
};

// DECISION: the reference goes at the end of the record's name, in the field Zoho shows in every
// list and the connector's sync reads (an account's Account_Name, a deal's Deal_Name, a contact's
// Last_Name, a lead's Company), not in Description: the sync's field list leaves Description out,
// so a reference there would not reach an agent reading the synced copy. Searching Zoho by word
// or by `Account_Name:starts_with` finds it either way. Names then read "Alder Homes MZ-SEED-…",
// which a person sees at once; matching on a name sees the suffix, as a real duplicate would.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const data = schemaOf(draft.kind).parse(draft.data) as Record<string, unknown>;
  const tag = (name: string) => ({ [name]: `${String(data[name])} ${reference}` });
  switch (draft.kind) {
    case "Accounts":
      return { ...data, ...tag("Account_Name") } as JsonObject;
    case "Contacts":
      return { ...data, ...tag("Last_Name") } as JsonObject;
    case "Deals":
      return { ...data, ...tag("Deal_Name") } as JsonObject;
    case "Leads":
      return {
        ...data,
        ...(typeof data.Company === "string" ? tag("Company") : tag("Last_Name")),
      } as JsonObject;
    default:
      throw new Error(`Zoho CRM has no seed kind ${draft.kind}`);
  }
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const STAGES = [
  "Qualification",
  "Needs Analysis",
  "Value Proposition",
  "Identify Decision Makers",
  "Proposal/Price Quote",
  "Negotiation/Review",
  "Closed Won",
  "Closed Lost",
] as const;
const PROBABILITY: Record<(typeof STAGES)[number], number> = {
  Qualification: 10,
  "Needs Analysis": 20,
  "Value Proposition": 40,
  "Identify Decision Makers": 60,
  "Proposal/Price Quote": 75,
  "Negotiation/Review": 90,
  "Closed Won": 100,
  "Closed Lost": 0,
};
const PROJECTS = [
  "Kitchen remodel",
  "Second-storey addition",
  "New build",
  "Roof replacement",
  "Deck and porch",
  "Basement finish",
  "Garage conversion",
];
const FIRST = ["Ana", "Ben", "Cara", "Dev", "Elena", "Frank", "Grace", "Hugo", "Iris", "Jon"];
const LAST = ["Lee", "Okafor", "Brandt", "Silva", "Nguyen", "Hart", "Moreau", "Patel", "Reyes"];
const LEAD_COMPANIES = [
  "Maple Court Partners",
  "Northgate Dental",
  "Harbor View HOA",
  "Pine Street Bakery",
  "Lakeshore Medical Group",
  "Granite Peak Storage",
];
const LEAD_STATUS = ["Not Contacted", "Attempted to Contact", "Contacted", "Qualified"];
const LEAD_SOURCE = ["Web Download", "Referral", "Trade Show", "Cold Call", "Advertisement"];

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const phone = (r: () => number) => `+1 555 01${between(r, 10, 99)}`;
const dayAfter = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** Zoho's number for dollars and cents, from decimal text (no float arithmetic on money). */
const amountOf = (dollars: number, cents: number) =>
  Number(dec(`${dollars}.${String(cents).padStart(2, "0")}`).toFixed(2));

const dealsPipeline: SeedScenario = {
  name: "zoho_crm.deals_pipeline",
  title: "Clients, their contacts and deals",
  description:
    "Ridgeline's customers as accounts, one contact each, and deals spread over the stages with amounts and closing dates. Deals are listed under their account and contact.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(8),
    seed: z.number().int().default(1),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const deals = Number(params.count);
    const customers = ctx.business.customers;
    const accountCount = Math.min(customers.length, Math.max(1, Math.ceil(deals / 2)));
    const drafts: SeedDraft[] = [];
    const placeOf: { account: number; contact: number; name: string }[] = [];
    for (let i = 0; i < accountCount; i++) {
      const c = customers[i] as (typeof customers)[number];
      drafts.push({
        kind: "Accounts",
        data: {
          Account_Name: c.name,
          Phone: phone(ctx.random),
          Website: `https://www.${slug(c.name)}.example`,
          Account_Type: "Customer",
          Industry: "Real Estate",
        } satisfies AccountData as JsonObject,
      });
      const account = drafts.length;
      const first = pick(ctx.random, FIRST);
      const last = pick(ctx.random, LAST);
      drafts.push({
        kind: "Contacts",
        data: {
          First_Name: first,
          Last_Name: last,
          Email: c.email ?? `${first.toLowerCase()}.${last.toLowerCase()}@${slug(c.name)}.example`,
          Phone: phone(ctx.random),
          Title: pick(ctx.random, ["Owner", "Project manager", "Office manager"]),
          account,
        } satisfies ContactData as JsonObject,
      });
      placeOf.push({ account, contact: drafts.length, name: c.name });
    }
    for (let i = 0; i < deals; i++) {
      const at = placeOf[i % placeOf.length] as (typeof placeOf)[number];
      const stage = pick(ctx.random, STAGES);
      const closed = stage === "Closed Won" || stage === "Closed Lost";
      drafts.push({
        kind: "Deals",
        data: {
          Deal_Name: `${at.name} - ${pick(ctx.random, PROJECTS)}`,
          Stage: stage,
          Amount: amountOf(between(ctx.random, 4_000, 380_000), between(ctx.random, 0, 99)),
          Closing_Date: dayAfter(
            ctx.today,
            closed ? -between(ctx.random, 1, 60) : between(ctx.random, 7, 120),
          ),
          Pipeline: "Standard (Standard)",
          Type: pick(ctx.random, ["New Business", "Existing Business"]),
          Lead_Source: pick(ctx.random, LEAD_SOURCE),
          Probability: PROBABILITY[stage],
          account: at.account,
          contact: at.contact,
        } satisfies DealData as JsonObject,
      });
    }
    return drafts;
  },
};

const leads: SeedScenario = {
  name: "zoho_crm.leads",
  title: "New leads",
  description: "Inbound leads with a company, an email, a phone, a status and a source.",
  params: z.object({
    count: z.number().int().min(1).max(200).default(10),
    seed: z.number().int().default(1),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    return Array.from({ length: Number(params.count) }, () => {
      const first = pick(ctx.random, FIRST);
      const last = pick(ctx.random, LAST);
      const company = pick(ctx.random, LEAD_COMPANIES);
      return {
        kind: "Leads",
        data: {
          First_Name: first,
          Last_Name: last,
          Company: company,
          Email: `${first.toLowerCase()}.${last.toLowerCase()}@${slug(company)}.example`,
          Phone: phone(ctx.random),
          Lead_Status: pick(ctx.random, LEAD_STATUS),
          Lead_Source: pick(ctx.random, LEAD_SOURCE),
        } satisfies LeadData as JsonObject,
      };
    });
  },
};

// ── Lane B: the simulated Zoho ───────────────────────────────────────────────────────────────────

type Rec = Record<string, unknown> & { id: string };
interface ZohoState {
  v: 1;
  seq: number;
  /** The newest time given to a change: each change is later than the last, as Zoho's are. */
  clock: string;
  org: { id: string; company_name: string };
  records: Record<ZohoSyncedModule, Rec[]>;
  deleted: Record<ZohoSyncedModule, { id: string; deleted_time: string }[]>;
  notes: { id: string; module: string; recordId: string; title: string | null; content: string }[];
  tasks: JsonObject[];
}

const FOREVER = "2099-01-01T00:00:00.000Z";
const ACCOUNTS_SERVER = "https://accounts.zoho.com";
// A Developer Edition's host: a simulated Zoho is never a production org (NOTES.md, UNCHECKED).
const API_DOMAIN = "https://developer.zohoapis.com";
const OWNER = { id: "5725767000000091001", name: "Mezonas Test", email: "test@ridgeline.example" };

const emptyByModule = <T>(): Record<ZohoSyncedModule, T[]> => ({
  Leads: [],
  Contacts: [],
  Accounts: [],
  Deals: [],
});

const isModule = (m: string | undefined): m is ZohoSyncedModule =>
  (ZOHO_SYNCED_MODULES as readonly string[]).includes(m ?? "");

/** Zoho's time format: no milliseconds, an offset. */
const zohoTime = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "+00:00");

/** The next change's time: `now`, or a second after the last change if that is not later. */
function stamp(s: ZohoState, now: Date): string {
  const next = Math.max(now.getTime(), Date.parse(s.clock) + 1000);
  s.clock = zohoTime(new Date(next));
  return s.clock;
}

const nextId = (s: ZohoState) => `5725767000000${String(500_000 + ++s.seq)}`;

const clone = (state: JsonObject) => JSON.parse(JSON.stringify(state)) as ZohoState;
const asJson = (s: ZohoState) => s as unknown as JsonObject;

/** The string a lookup or text field shows. */
function shown(v: unknown): string {
  if (v && typeof v === "object") return String((v as { name?: unknown }).name ?? "");
  return v === null || v === undefined ? "" : String(v);
}

/** Lookup fields as Zoho answers them: `{id, name}`, the name read from the record named. */
function lookupsOf(s: ZohoState, module: ZohoSyncedModule, fields: Record<string, unknown>) {
  const table: Record<string, ZohoSyncedModule> =
    module === "Deals" || module === "Contacts"
      ? { Account_Name: "Accounts", Contact_Name: "Contacts" }
      : {};
  for (const [field, target] of Object.entries(table)) {
    const v = fields[field] as { id?: unknown } | undefined;
    if (!v || typeof v !== "object" || v.id === undefined) continue;
    const hit = s.records[target].find((r) => r.id === String(v.id));
    fields[field] = { id: String(v.id), name: hit ? nameOf(target, hit) : "" };
  }
}

function nameOf(module: ZohoSyncedModule, r: Rec): string {
  switch (module) {
    case "Accounts":
      return shown(r.Account_Name);
    case "Deals":
      return shown(r.Deal_Name);
    default:
      return shown(r.Full_Name) || shown(r.Last_Name);
  }
}

/** A new record as Zoho keeps it: its fields, id, owner and times. */
function made(s: ZohoState, module: ZohoSyncedModule, fields: Record<string, unknown>, at: string) {
  const f = { ...fields };
  lookupsOf(s, module, f);
  if (module === "Contacts" || module === "Leads") {
    f.Full_Name = [f.First_Name, f.Last_Name].filter(Boolean).join(" ");
  }
  const rec: Rec = {
    ...f,
    id: nextId(s),
    Owner: OWNER,
    Created_Time: at,
    Modified_Time: at,
    Created_By: OWNER,
    Modified_By: OWNER,
    $state: "save",
  };
  s.records[module].push(rec);
  return rec;
}

const MANDATORY: Record<ZohoSyncedModule, string> = {
  Leads: "Last_Name",
  Contacts: "Last_Name",
  Accounts: "Account_Name",
  Deals: "Deal_Name",
};

const body = (status: number, b?: unknown, state?: ZohoState): SimulatedAnswer => ({
  status,
  ...(b === undefined ? {} : { body: b }),
  ...(state ? { state: asJson(state) } : {}),
});

const written = (code: string, message: string, details: Record<string, unknown>) => ({
  data: [{ code, status: code === "SUCCESS" ? "success" : "error", message, details }],
});
const refused = (code: string, message: string, field?: string) =>
  body(
    202,
    written(code, message, field ? { api_name: field } : {}),
    // an error answer changes nothing
  );

/**
 * The `(Field:op:value)` groups of a criteria string, in one pass (a value may escape `\` `(` `)`
 * with a backslash); a malformed group is skipped.
 */
function parseCriteria(criteria: string): { field: string; op: string; value: string }[] {
  const out: { field: string; op: string; value: string }[] = [];
  let i = 0;
  while (i < criteria.length) {
    const open = criteria.indexOf("(", i);
    if (open < 0) break;
    let j = open + 1;
    let inner = "";
    let closed = false;
    for (; j < criteria.length; j++) {
      const ch = criteria[j] as string;
      if (ch === "\\" && j + 1 < criteria.length) {
        inner += ch + criteria[++j];
        continue;
      }
      if (ch === "(") break;
      if (ch === ")") {
        closed = true;
        break;
      }
      inner += ch;
    }
    i = closed ? j + 1 : j;
    if (!closed) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*):(equals|starts_with):/.exec(inner);
    if (!m) continue;
    const raw = inner.slice(m[0].length);
    let value = "";
    for (let k = 0; k < raw.length; k++) value += raw[k] === "\\" ? (raw[++k] ?? "") : raw[k];
    out.push({ field: m[1] as string, op: m[2] as string, value: value.toLowerCase() });
  }
  return out;
}

/** `(Field:equals:value)and(Field:starts_with:value)`: every condition (or any, with `or`). */
function criteriaMatcher(criteria: string): (r: Rec) => boolean {
  const conditions = parseCriteria(criteria);
  const any = /\)\s*or\s*\(/i.test(criteria);
  const test = (r: Rec, c: (typeof conditions)[number]) => {
    const have = shown(r[c.field]).toLowerCase();
    return c.op === "equals" ? have === c.value : have.startsWith(c.value);
  };
  return (r) =>
    conditions.length > 0 &&
    (any ? conditions.some((c) => test(r, c)) : conditions.every((c) => test(r, c)));
}

/** Words anywhere in a record's text (a lookup's name included). */
const hasWord = (r: Rec, word: string) =>
  Object.values(r).some((v) => shown(v).toLowerCase().includes(word.toLowerCase()));

function fieldList(module: ZohoSyncedModule) {
  const picklist: Record<string, string[]> = { Stage: [...STAGES], Lead_Status: LEAD_STATUS };
  return {
    fields: ZOHO_SYNC_FIELDS[module].map((api_name) => ({
      api_name,
      field_label: api_name.replace(/_/g, " "),
      display_label: api_name.replace(/_/g, " "),
      data_type: picklist[api_name]
        ? "picklist"
        : api_name === "Email"
          ? "email"
          : api_name === "Amount"
            ? "currency"
            : api_name === "Closing_Date"
              ? "date"
              : "text",
      custom_field: false,
      read_only: false,
      field_read_only: false,
      system_mandatory: api_name === MANDATORY[module],
      visible: true,
      length: 255,
      view_type: { edit: true },
      pick_list_values: (picklist[api_name] ?? []).map((v) => ({
        actual_value: v,
        display_value: v,
      })),
    })),
  };
}

/** The first record a deal or contact names by its place in the set, as Zoho's lookup. */
function placed(
  s: ZohoState,
  module: ZohoSyncedModule,
  madeSoFar: readonly SeedMade[],
  n: number | undefined,
): { id: string; name: string } | undefined {
  const id = n === undefined ? undefined : madeSoFar[n - 1]?.id;
  const rec = s.records[module].find((r) => r.id === id);
  return rec ? { id: rec.id, name: nameOf(module, rec) } : undefined;
}

const simulator: Simulator = {
  credentials: (token) => ({
    accessToken: token,
    refreshToken: token,
    expiresAt: FOREVER,
    tokenType: "Bearer",
    scope: ZOHO_SCOPES.join(","),
    accountsServer: ACCOUNTS_SERVER,
    apiDomain: API_DOMAIN,
  }),
  account: (connectionId) => ({
    externalAccountId: `zoho-sim-${connectionId}`,
    // What a Zoho sign-in leaves on the connection (zoho_crm/index.ts `handleCallback`).
    config: {
      dataCenter: "us",
      apiDomain: API_DOMAIN,
      accountIds: [`zoho-sim-${connectionId}`],
      orgName: "Ridgeline Builders (simulated)",
    },
  }),
  initial: () =>
    asJson({
      v: 1,
      seq: 0,
      clock: "2026-01-01T00:00:00+00:00",
      org: { id: "20087654321", company_name: "Ridgeline Builders (simulated)" },
      records: emptyByModule<Rec>(),
      deleted: emptyByModule<{ id: string; deleted_time: string }>(),
      notes: [],
      tasks: [],
    }),

  handle(state, req: SimulatedRequest): SimulatedAnswer {
    const u = parseUrl(req.url);
    if (!u) return body(400, { code: "INVALID_URL_PATTERN", message: "bad url" });
    const q = formDecode((req.url.split("?")[1] ?? "").split("#")[0] ?? "");
    const method = req.method;

    // The accounts server: a refresh answers the same simulated token again.
    if (u.pathname === "/oauth/v2/token" && method === "POST") {
      const form = formDecode(req.body ?? "");
      return form.grant_type === "refresh_token"
        ? body(200, {
            access_token: form.refresh_token,
            api_domain: API_DOMAIN,
            token_type: "Bearer",
            expires_in: 3600,
          })
        : body(200, { error: "invalid_code" });
    }
    if (u.pathname === "/oauth/v2/token/revoke") return body(200, { status: "success" });

    const path = u.pathname.replace(/^\/crm\/v8/, "");
    if (path === u.pathname)
      return body(404, { code: "INVALID_URL_PATTERN", message: "no such endpoint" });
    const s = state as unknown as ZohoState;
    if (path === "/org") return body(200, { org: [s.org] });
    if (path === "/settings/fields" && method === "GET") {
      return isModule(q.module)
        ? body(200, fieldList(q.module))
        : body(400, {
            code: "INVALID_MODULE",
            message: "the module name given seems to be invalid",
          });
    }
    if (path === "/actions/watch" && method === "POST") {
      return body(200, {
        watch: [
          { code: "SUCCESS", status: "success", message: "Successfully subscribed", details: {} },
        ],
      });
    }

    const parts = path.split("/").filter(Boolean);
    const [module, second, third] = parts;

    if (module === "Tasks" && parts.length === 1 && method === "POST") {
      const w = clone(state);
      const at = stamp(w, req.now);
      const task = (JSON.parse(req.body ?? "{}") as { data?: JsonObject[] }).data?.[0] ?? {};
      const id = nextId(w);
      w.tasks.push({ ...task, id, Created_Time: at });
      return body(
        201,
        written("SUCCESS", "record added", { id, Created_Time: at, Modified_Time: at }),
        w,
      );
    }
    if (!isModule(module)) {
      return body(404, { code: "INVALID_URL_PATTERN", message: "no such endpoint" });
    }

    // GET /{module}: the sync's list (If-Modified-Since, oldest first, paged).
    if (parts.length === 1 && method === "GET") {
      const since = Date.parse(req.headers["if-modified-since"] ?? "1970-01-01T00:00:00Z");
      const page = Number(q.page ?? "1");
      const per = Number(q.per_page ?? "200");
      const all = s.records[module]
        .filter((r) => Date.parse(String(r.Modified_Time)) > since)
        .sort((a, b) => Date.parse(String(a.Modified_Time)) - Date.parse(String(b.Modified_Time)));
      // Only the fields asked for (v8's `fields`), with the id.
      const asked = q.fields ? new Set(["id", ...q.fields.split(",")]) : null;
      const slice = all
        .slice((page - 1) * per, page * per)
        .map((r) =>
          asked ? Object.fromEntries(Object.entries(r).filter(([k]) => asked.has(k))) : r,
        );
      if (slice.length === 0) return body(304);
      return body(200, {
        data: slice,
        info: { page, per_page: per, count: slice.length, more_records: all.length > page * per },
      });
    }
    // POST /{module}: create.
    if (parts.length === 1 && method === "POST") {
      const row = (JSON.parse(req.body ?? "{}") as { data?: Record<string, unknown>[] }).data?.[0];
      if (!row?.[MANDATORY[module]]) {
        return refused("MANDATORY_NOT_FOUND", "required field not found", MANDATORY[module]);
      }
      const w = clone(state);
      const at = stamp(w, req.now);
      const rec = made(w, module, row, at);
      return body(
        201,
        written("SUCCESS", "record added", { id: rec.id, Created_Time: at, Modified_Time: at }),
        w,
      );
    }
    // GET /{module}/search
    if (second === "search" && parts.length === 2 && method === "GET") {
      const match = q.criteria
        ? criteriaMatcher(q.criteria)
        : q.email
          ? (r: Rec) => shown(r.Email).toLowerCase() === q.email?.toLowerCase()
          : q.phone
            ? (r: Rec) =>
                shown(r.Phone)
                  .replace(/\D/g, "")
                  .includes((q.phone ?? "").replace(/\D/g, ""))
            : (r: Rec) => hasWord(r, q.word ?? "\u0000");
      const page = Number(q.page ?? "1");
      const per = Number(q.per_page ?? "200");
      const all = s.records[module].filter(match);
      const slice = all.slice((page - 1) * per, page * per);
      if (slice.length === 0) return body(204);
      return body(200, {
        data: slice,
        info: { page, per_page: per, count: slice.length, more_records: all.length > page * per },
      });
    }
    // GET /{module}/deleted
    if (second === "deleted" && parts.length === 2 && method === "GET") {
      const since = Date.parse(req.headers["if-modified-since"] ?? "1970-01-01T00:00:00Z");
      const page = Number(q.page ?? "1");
      const per = Number(q.per_page ?? "200");
      const all = s.deleted[module].filter((r) => Date.parse(r.deleted_time) > since);
      const slice = all.slice((page - 1) * per, page * per);
      if (slice.length === 0) return body(204);
      return body(200, {
        data: slice.map((r) => ({ ...r, type: "recycle", display_name: "Deleted record" })),
        info: { page, per_page: per, count: slice.length, more_records: all.length > page * per },
      });
    }
    if (!second || !/^\d+$/.test(second)) {
      return body(404, { code: "INVALID_URL_PATTERN", message: "no such endpoint" });
    }
    const existing = s.records[module].find((r) => r.id === second);
    // GET /{module}/{id}
    if (parts.length === 2 && method === "GET") {
      return existing
        ? body(200, { data: [existing] })
        : body(400, { code: "INVALID_DATA", message: "the id given seems to be invalid" });
    }
    // PUT /{module}/{id}: merge the fields, move Modified_Time on.
    if (parts.length === 2 && method === "PUT") {
      if (!existing) return refused("INVALID_DATA", "the id given seems to be invalid", "id");
      const row =
        (JSON.parse(req.body ?? "{}") as { data?: Record<string, unknown>[] }).data?.[0] ?? {};
      const w = clone(state);
      const at = stamp(w, req.now);
      const rec = w.records[module].find((r) => r.id === second) as Rec;
      const merged = { ...row };
      lookupsOf(w, module, merged);
      Object.assign(rec, merged, { Modified_Time: at, Modified_By: OWNER });
      if (module === "Contacts" || module === "Leads") {
        rec.Full_Name = [rec.First_Name, rec.Last_Name].filter(Boolean).join(" ");
      }
      return body(200, written("SUCCESS", "record updated", { id: rec.id, Modified_Time: at }), w);
    }
    // POST /{module}/{id}/Notes
    if (third === "Notes" && parts.length === 3 && method === "POST") {
      if (!existing) return refused("INVALID_DATA", "the id given seems to be invalid", "id");
      const note =
        (JSON.parse(req.body ?? "{}") as { data?: Record<string, string>[] }).data?.[0] ?? {};
      const w = clone(state);
      const at = stamp(w, req.now);
      const id = nextId(w);
      w.notes.push({
        id,
        module,
        recordId: second,
        title: note.Note_Title ?? null,
        content: note.Note_Content ?? "",
      });
      return body(
        201,
        written("SUCCESS", "record added", { id, Created_Time: at, Modified_Time: at }),
        w,
      );
    }
    return body(404, { code: "INVALID_URL_PATTERN", message: "no such endpoint" });
  },

  seed(state, records: readonly SeedRecord[]) {
    const s = clone(state);
    const ids: SeedMade[] = [];
    for (const r of records) {
      const module = r.kind as ZohoSyncedModule;
      if (!isModule(module)) throw new Error(`Zoho CRM has no seed kind ${r.kind}`);
      const { account, contact, ...fields } = r.data as Record<string, unknown> & {
        account?: number;
        contact?: number;
      };
      // DECISION: a seeded record's time is the wall clock, because a simulator has no clock of
      // its own at seeding; `stamp` keeps each one later than the one before, so the sync's
      // `Modified_Time` order is the seeding order.
      const at = stamp(s, new Date());
      const acct = placed(s, "Accounts", ids, account);
      const cont = placed(s, "Contacts", ids, contact);
      const rec = made(
        s,
        module,
        {
          ...fields,
          ...(acct ? { Account_Name: acct } : {}),
          ...(cont ? { Contact_Name: cont } : {}),
        },
        at,
      );
      ids.push({ kind: module, id: rec.id });
    }
    return { state: asJson(s), made: ids };
  },

  remove(state, madeIds) {
    const s = clone(state);
    // As Zoho does: a deleted record goes to the recycle bin, which the deleted list reads, and
    // its notes go with it. One already gone is as removed as it gets.
    const outcomes: SeedOutcome[] = madeIds.map((m): SeedOutcome => {
      const module = m.kind as ZohoSyncedModule;
      const list = s.records[module];
      const at = list?.findIndex((r) => r.id === m.id) ?? -1;
      if (list && at >= 0) {
        // Only a record that still carries the set's reference is ours to take out.
        if (!m.reference || !hasSeedReference(list[at], m.reference)) return "left";
        list.splice(at, 1);
        s.deleted[module].push({ id: m.id, deleted_time: stamp(s, new Date()) });
        s.notes = s.notes.filter((n) => n.recordId !== m.id);
      }
      return "removed";
    });
    return { state: asJson(s), outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

/** Zoho CRM's seed driver: simulated connections only (see the top of this file for why). */
export const zohoCrmSeedDriver: SeedDriver = {
  connector: ZOHO_CRM_CONNECTOR_ID,
  scenarios: [dealsPipeline, leads],
  kinds: ZOHO_SEED_KINDS,
  mark,
  simulator,
};
