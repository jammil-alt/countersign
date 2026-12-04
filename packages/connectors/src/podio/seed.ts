// Test data for Podio (docs/test-data-plan.md): items in apps, as Podio's item API takes them, in a
// simulated Podio workspace (Lane B).
//
// Podio has no fake that keeps state (`testing.ts` answers from fixtures), so the simulator here is
// a small one that answers exactly the endpoints the connector calls: the refresh, the
// organizations, a space's apps, an app, the item filter, get, create (with its external id),
// update, comments and tasks. Podio apps are built by each client, so the simulator brings two:
// "Jobs" and "Customers", as Ridgeline might have built them.
//
// What the connector READS is spaces, apps and items (its tools; it has no sync, NOTES.md), so the
// one kind is `item`. Comments and tasks are only written by it: the simulator keeps them.
//
// No vendor lane (Lane A): Podio has no sandbox or test environment at all, only real workspaces
// (NOTES.md), so nothing can prove a connection is to a safe one. `vendor` is left out.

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
import { PODIO_CONNECTOR_ID } from "./index";

// ── The simulated workspace ──────────────────────────────────────────────────────────────────────

/** The apps a simulated Podio has, by the name a scenario gives them. */
export const PODIO_SIM_APPS = { jobs: 31_000_001, customers: 31_000_002 } as const;
const SPACE_ID = 7_100_001;
const ORG_ID = 600_001;
const USER_ID = 9_000_001;
const FOREVER = "2099-01-01T00:00:00.000Z";

interface AppField {
  field_id: number;
  external_id: string;
  type: string;
  label: string;
  status: "active";
  config: { required: boolean; settings: JsonObject | null };
}
interface App {
  app_id: number;
  space_id: number;
  status: "active";
  config: { name: string; item_name: string };
  fields: AppField[];
}

const field = (
  field_id: number,
  external_id: string,
  type: string,
  label: string,
  required = false,
  settings: JsonObject | null = null,
): AppField => ({
  field_id,
  external_id,
  type,
  label,
  status: "active",
  config: { required, settings },
});

const JOB_STATUS = ["Bid", "Active", "On hold", "Complete"];

const APPS: readonly App[] = [
  {
    app_id: PODIO_SIM_APPS.jobs,
    space_id: SPACE_ID,
    status: "active",
    config: { name: "Jobs", item_name: "Job" },
    fields: [
      field(1, "title", "text", "Job name", true),
      field(2, "customer", "text", "Customer"),
      field(3, "status", "category", "Status", false, {
        multiple: false,
        options: JOB_STATUS.map((text, i) => ({ id: i + 1, text, status: "active" })),
      }),
      field(4, "budget", "money", "Budget", false, { allowed_currencies: ["USD"] }),
      field(5, "start-date", "date", "Start date"),
      field(6, "notes", "text", "Notes"),
    ],
  },
  {
    app_id: PODIO_SIM_APPS.customers,
    space_id: SPACE_ID,
    status: "active",
    config: { name: "Customers", item_name: "Customer" },
    fields: [
      field(11, "title", "text", "Customer", true),
      field(12, "email", "email", "Email"),
      field(13, "phone", "phone", "Phone"),
      field(14, "notes", "text", "Notes"),
    ],
  },
];

interface Item {
  item_id: number;
  app_item_id: number;
  app_id: number;
  external_id: string | null;
  title: string;
  created_on: string;
  revision: number;
  /** Podio's read form: `{field_id, external_id, type, label, values: [...]}`. */
  fields: JsonObject[];
}
interface PodioState {
  v: 1;
  seq: number;
  clock: string;
  items: Item[];
  comments: { comment_id: number; item_id: number; value: string }[];
  tasks: JsonObject[];
}

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

/**
 * An item to seed, as Podio's `POST /item/app/{app_id}/` takes it: `fields` by external id, each
 * in Podio's write form (a category as option ids, money as `{value, currency}`, a date as
 * `{start_date}`, an email as `[{type, value}]`). `title` is the app's title field.
 */
export const PodioItemData = z.strictObject({
  app_id: z.number().int().positive(),
  external_id: z.string().min(1).max(200).optional(),
  fields: z
    .record(z.string().regex(/^[a-z0-9][a-z0-9-]*$/), z.unknown())
    .refine((f) => typeof f.title === "string" && f.title.length > 0, "the item needs a title"),
});
type ItemData = z.infer<typeof PodioItemData>;

export const PODIO_SEED_KINDS = { item: PodioItemData } as unknown as Readonly<
  Record<string, z.ZodType<JsonObject>>
>;

// DECISION: the reference goes at the end of the item's title (the field Podio shows in every
// list and search) and is the item's `external_id` too, which Podio's API finds an item by
// (`/item/app/{app}/external_id/{ref}`) and nothing else in Podio uses of ours.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const data = PodioItemData.parse(draft.data);
  return {
    ...data,
    external_id: reference,
    fields: { ...data.fields, title: `${String(data.fields.title)} ${reference}` },
  } as JsonObject;
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const PROJECTS = [
  "Kitchen remodel",
  "Second-storey addition",
  "New build",
  "Roof replacement",
  "Deck and porch",
  "Basement finish",
];
const NOTES = [
  "Permit submitted.",
  "Waiting on the owner's selections.",
  "Framing starts after the inspection.",
  "Change order pending.",
];

const dayAfter = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** Podio's money value as decimal text (no float arithmetic on money). */
const moneyOf = (dollars: number, cents: number) =>
  dec(`${dollars}.${String(cents).padStart(2, "0")}`).toFixed(2);

const jobs: SeedScenario = {
  name: "podio.jobs",
  title: "Jobs",
  description:
    "Items in the Jobs app: a job per Ridgeline customer with a status, a budget, a start date and a note.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(8),
    seed: z.number().int().default(1),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    return Array.from({ length: Number(params.count) }, (_, i) => {
      const customer = ctx.business.customers[i % ctx.business.customers.length];
      const name = customer?.name ?? ctx.business.name;
      return {
        kind: "item",
        data: {
          app_id: PODIO_SIM_APPS.jobs,
          fields: {
            title: `${name} - ${pick(ctx.random, PROJECTS)}`,
            customer: name,
            status: [between(ctx.random, 1, JOB_STATUS.length)],
            budget: {
              value: moneyOf(between(ctx.random, 4_000, 380_000), between(ctx.random, 0, 99)),
              currency: "USD",
            },
            "start-date": { start_date: dayAfter(ctx.today, between(ctx.random, -30, 90)) },
            notes: pick(ctx.random, NOTES),
          },
        } satisfies ItemData as JsonObject,
      };
    });
  },
};

const customers: SeedScenario = {
  name: "podio.customers",
  title: "Customers",
  description: "Items in the Customers app: Ridgeline's customers with an email and a phone.",
  params: z.object({
    count: z.number().int().min(1).max(100).default(5),
    seed: z.number().int().default(1),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    return Array.from({ length: Number(params.count) }, (_, i) => {
      const c = ctx.business.customers[i % ctx.business.customers.length];
      const name = c?.name ?? ctx.business.name;
      return {
        kind: "item",
        data: {
          app_id: PODIO_SIM_APPS.customers,
          fields: {
            title: name,
            email: [{ type: "work", value: c?.email ?? `office@${ctx.business.domain}` }],
            phone: [{ type: "work", value: `+1 555 01${between(ctx.random, 10, 99)}` }],
            notes: pick(ctx.random, NOTES),
          },
        } satisfies ItemData as JsonObject,
      };
    });
  },
};

// ── Lane B: the simulated Podio ──────────────────────────────────────────────────────────────────

const clone = (state: JsonObject) => JSON.parse(JSON.stringify(state)) as PodioState;
const asJson = (s: PodioState) => s as unknown as JsonObject;

/** Podio's time format: `2026-12-04 15:00:00` (UTC). */
const podioTime = (d: Date) => d.toISOString().slice(0, 19).replace("T", " ");

function stamp(s: PodioState, now: Date): string {
  const next = Math.max(now.getTime(), Date.parse(`${s.clock.replace(" ", "T")}Z`) + 1000);
  s.clock = podioTime(new Date(next));
  return s.clock;
}

const appOf = (id: number) => APPS.find((a) => a.app_id === id);

/** One field's write value as Podio keeps it (its read form's `values`), or a problem. */
function valuesOf(f: AppField, value: unknown): unknown[] | string {
  switch (f.type) {
    case "category": {
      const options = (f.config.settings as { options?: { id: number; text: string }[] } | null)
        ?.options;
      const list = Array.isArray(value) ? value : [value];
      const out: unknown[] = [];
      for (const id of list) {
        const o = options?.find((x) => x.id === id);
        if (!o) return `${f.external_id}: ${String(id)} is not one of its choices`;
        out.push({ value: { id: o.id, text: o.text, status: "active", color: "DCEBD8" } });
      }
      return out;
    }
    case "money": {
      const m = value as { value?: unknown; currency?: unknown };
      return [{ value: `${dec(String(m.value)).toFixed(4)}`, currency: String(m.currency) }];
    }
    case "date": {
      const d = value as { start_date?: string; start_utc?: string; end_date?: string };
      const start = d.start_utc ?? `${d.start_date ?? ""} 00:00:00`;
      return [
        {
          start,
          start_date: start.slice(0, 10),
          start_time: null,
          end: d.end_date ? `${d.end_date} 00:00:00` : null,
        },
      ];
    }
    case "email":
    case "phone":
      return (Array.isArray(value) ? value : [value]).map((v) => v as JsonObject);
    default:
      return [{ value }];
  }
}

/** Puts `values` (by external id) on an item, replacing each field it names. */
function setFields(app: App, item: Item, input: Record<string, unknown>): string | null {
  for (const [key, value] of Object.entries(input)) {
    const f = app.fields.find((x) => x.external_id === key);
    if (!f) return `${key}: the app has no such field`;
    const values = valuesOf(f, value);
    if (typeof values === "string") return values;
    item.fields = item.fields.filter((x) => x.external_id !== key);
    item.fields.push({
      field_id: f.field_id,
      external_id: f.external_id,
      type: f.type,
      label: f.label,
      values: values as JsonObject[],
    });
    if (key === "title") item.title = String((values[0] as { value: unknown }).value);
  }
  return null;
}

function newItem(
  s: PodioState,
  app: App,
  input: Record<string, unknown>,
  externalId: string | null,
  at: string,
): Item | string {
  const same = s.items.filter((i) => i.app_id === app.app_id).length;
  const item: Item = {
    item_id: 3_100_000_000 + ++s.seq,
    app_item_id: same + 1,
    app_id: app.app_id,
    external_id: externalId,
    title: "",
    created_on: at,
    revision: 0,
    fields: [],
  };
  const problem = setFields(app, item, input);
  if (problem) return problem;
  s.items.push(item);
  return item;
}

/** An item as Podio's API answers it. */
function itemJson(item: Item, withFields = true): JsonObject {
  return {
    item_id: item.item_id,
    app_item_id: item.app_item_id,
    title: item.title,
    link: `https://podio.com/ridgeline/operations/apps/${item.app_id}/items/${item.app_item_id}`,
    created_on: item.created_on,
    app: { app_id: item.app_id },
    current_revision: { revision: item.revision },
    revision: item.revision,
    ...(item.external_id ? { external_id: item.external_id } : {}),
    ...(withFields ? { fields: item.fields } : {}),
  };
}

const answer = (status: number, body?: unknown, state?: PodioState): SimulatedAnswer => ({
  status,
  ...(body === undefined ? {} : { body }),
  ...(state ? { state: asJson(state) } : {}),
});
const notFound = (what: string) =>
  answer(404, {
    error: "not_found",
    error_description: `Object with id ${what} was not found`,
    error_propagate: false,
  });
const invalid = (message: string) =>
  answer(400, { error: "invalid_value", error_description: message, error_propagate: false });

/** Whether an item passes one of the filter's values for a field (by field id). */
function passes(item: Item, f: AppField, want: unknown): boolean {
  const have = item.fields.find((x) => x.external_id === f.external_id);
  const values = (have?.values ?? []) as { value?: unknown; start_date?: string }[];
  if (f.type === "category") {
    const ids = (Array.isArray(want) ? want : [want]).map(Number);
    return values.some((v) => ids.includes(Number((v.value as { id: number } | undefined)?.id)));
  }
  if (f.type === "date") {
    const range = want as { from?: string; to?: string };
    const day = values[0]?.start_date;
    return (
      day !== undefined && (!range.from || day >= range.from) && (!range.to || day <= range.to)
    );
  }
  const needle = String(want).toLowerCase();
  return values.some((v) => JSON.stringify(v).toLowerCase().includes(needle));
}

const simulator: Simulator = {
  credentials: (token) => ({
    accessToken: token,
    refreshToken: token,
    expiresAt: FOREVER,
    tokenType: "OAuth2",
    userId: USER_ID,
  }),
  account: (connectionId) => ({
    externalAccountId: `user:sim-${connectionId}`,
    // A Podio sign-in leaves the connection's config empty (podio/index.ts `handleCallback`).
    config: {},
  }),
  initial: () =>
    asJson({ v: 1, seq: 0, clock: "2026-01-01 00:00:00", items: [], comments: [], tasks: [] }),

  handle(state, req: SimulatedRequest): SimulatedAnswer {
    const u = parseUrl(req.url);
    if (u?.origin !== "https://api.podio.com") return notFound(req.url);
    const method = req.method;
    const p = u.pathname;

    // A refresh answers the same simulated token again.
    if (p === "/oauth/token" && method === "POST") {
      const form = formDecode(req.body ?? "");
      return form.grant_type === "refresh_token"
        ? answer(200, {
            access_token: form.refresh_token,
            refresh_token: form.refresh_token,
            expires_in: 28_800,
            token_type: "bearer",
            ref: { type: "user", id: USER_ID },
          })
        : answer(400, { error: "invalid_grant", error_description: "not supported" });
    }
    const s = state as unknown as PodioState;
    const json = <T>(): T => JSON.parse(req.body ?? "{}") as T;

    if (p === "/org/" && method === "GET") {
      return answer(200, [
        {
          org_id: ORG_ID,
          name: "Ridgeline Builders",
          spaces: [{ space_id: SPACE_ID, name: "Operations" }],
        },
      ]);
    }
    if (p === `/app/space/${SPACE_ID}/` && method === "GET") return answer(200, APPS);
    const appMatch = /^\/app\/(\d+)$/.exec(p);
    if (appMatch && method === "GET") {
      const app = appOf(Number(appMatch[1]));
      return app ? answer(200, app) : notFound(appMatch[1] as string);
    }

    const filter = /^\/item\/app\/(\d+)\/filter\/$/.exec(p);
    if (filter && method === "POST") {
      const app = appOf(Number(filter[1]));
      if (!app) return notFound(filter[1] as string);
      const b = json<{
        limit?: number;
        offset?: number;
        filters?: Record<string, unknown>;
        sort_by?: string;
        sort_desc?: boolean;
      }>();
      const all = s.items.filter((i) => i.app_id === app.app_id);
      let hit = all;
      for (const [id, want] of Object.entries(b.filters ?? {})) {
        const f = app.fields.find((x) => String(x.field_id) === id);
        if (!f) return invalid(`the app has no field ${id}`);
        hit = hit.filter((i) => passes(i, f, want));
      }
      // Newest first unless told otherwise; `title` sorts by name.
      const dir = b.sort_desc === false ? 1 : -1;
      hit = [...hit].sort((a, c) =>
        b.sort_by === "title"
          ? dir * a.title.localeCompare(c.title)
          : dir * (a.item_id - c.item_id),
      );
      const offset = b.offset ?? 0;
      return answer(200, {
        total: all.length,
        filtered: hit.length,
        items: hit.slice(offset, offset + (b.limit ?? 20)).map((i) => itemJson(i)),
      });
    }

    const byExternal = /^\/item\/app\/(\d+)\/external_id\/(.+)$/.exec(p);
    if (byExternal && method === "GET") {
      const ext = decodeURIComponent(byExternal[2] as string);
      const hit = s.items.find((i) => i.app_id === Number(byExternal[1]) && i.external_id === ext);
      return hit ? answer(200, itemJson(hit)) : notFound(ext);
    }

    const create = /^\/item\/app\/(\d+)\/$/.exec(p);
    if (create && method === "POST") {
      const app = appOf(Number(create[1]));
      if (!app) return notFound(create[1] as string);
      const b = json<{ fields?: Record<string, unknown>; external_id?: string }>();
      if (
        b.external_id &&
        s.items.some((i) => i.app_id === app.app_id && i.external_id === b.external_id)
      ) {
        return invalid("an item with that external id exists");
      }
      const w = clone(state);
      const made = newItem(w, app, b.fields ?? {}, b.external_id ?? null, stamp(w, req.now));
      if (typeof made === "string") return invalid(made);
      return answer(
        200,
        { item_id: made.item_id, title: made.title, link: itemJson(made).link, revision: 0 },
        w,
      );
    }

    const one = /^\/item\/(\d+)$/.exec(p);
    if (one) {
      const id = Number(one[1]);
      const item = s.items.find((i) => i.item_id === id);
      if (!item) return notFound(String(id));
      if (method === "GET") return answer(200, itemJson(item));
      if (method === "PUT") {
        const b = json<{ fields?: Record<string, unknown>; revision?: number }>();
        if (b.revision !== undefined && b.revision !== item.revision) {
          return answer(409, {
            error: "conflict",
            error_description: "the item has changed since it was read",
            error_propagate: false,
          });
        }
        const w = clone(state);
        const mine = w.items.find((i) => i.item_id === id) as Item;
        const problem = setFields(appOf(mine.app_id) as App, mine, b.fields ?? {});
        if (problem) return invalid(problem);
        mine.revision += 1;
        stamp(w, req.now);
        return answer(200, { revision: mine.revision, title: mine.title }, w);
      }
    }

    const comment = /^\/comment\/item\/(\d+)$/.exec(p);
    if (comment && method === "POST") {
      const id = Number(comment[1]);
      if (!s.items.some((i) => i.item_id === id)) return notFound(String(id));
      const w = clone(state);
      const comment_id = 4_100_000_000 + ++w.seq;
      w.comments.push({ comment_id, item_id: id, value: json<{ value?: string }>().value ?? "" });
      stamp(w, req.now);
      return answer(200, { comment_id }, w);
    }
    if (p === "/task/" && method === "POST") {
      const w = clone(state);
      const task_id = 5_100_000_000 + ++w.seq;
      w.tasks.push({ ...json<JsonObject>(), task_id });
      stamp(w, req.now);
      return answer(200, { task_id, link: `https://podio.com/tasks/${task_id}` }, w);
    }
    return notFound(p);
  },

  seed(state, records: readonly SeedRecord[]) {
    const s = clone(state);
    const ids: SeedMade[] = [];
    for (const r of records) {
      const data = PodioItemData.parse(r.data);
      const app = appOf(data.app_id);
      if (!app) throw new Error(`the simulated Podio has no app ${data.app_id}`);
      // DECISION: a seeded item's time is the wall clock (a simulator has no clock of its own at
      // seeding); `stamp` keeps each one later than the one before.
      const made = newItem(
        s,
        app,
        data.fields,
        data.external_id ?? r.reference,
        stamp(s, new Date()),
      );
      if (typeof made === "string") throw new Error(`the item doesn't fit its app: ${made}`);
      ids.push({ kind: "item", id: String(made.item_id) });
    }
    return { state: asJson(s), made: ids };
  },

  remove(state, made) {
    const s = clone(state);
    // One already gone is as removed as it gets. Its comments go with it.
    const outcomes: SeedOutcome[] = made.map((m): SeedOutcome => {
      const item = s.items.find((i) => String(i.item_id) === m.id);
      // Only an item that still carries the set's reference is ours to take out.
      if (item && (!m.reference || !hasSeedReference(item, m.reference))) return "left";
      s.items = s.items.filter((i) => String(i.item_id) !== m.id);
      s.comments = s.comments.filter((c) => String(c.item_id) !== m.id);
      return "removed";
    });
    return { state: asJson(s), outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

/** Podio's seed driver: simulated connections only (see the top of this file for why). */
export const podioSeedDriver: SeedDriver = {
  connector: PODIO_CONNECTOR_ID,
  scenarios: [jobs, customers],
  kinds: PODIO_SEED_KINDS,
  mark,
  simulator,
};
