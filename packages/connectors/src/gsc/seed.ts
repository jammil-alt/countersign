// Test data for Google Search Console (docs/test-data-plan.md S7): a measured site's search figures
// as Search Analytics has them, one row for a day, a query and a page, put in the simulator. Bing
// Webmaster's driver (../bing_webmaster/seed.ts) uses the same rows and scenario, so what is shared
// is exported from here.
//
// Lane B is the simulated Search Console: its state is the list of rows, and the connector's own
// sync (`search.read`) reads them back through Google's token endpoint and `searchAnalytics/query`,
// answered by the fake's own grouping (./fake.ts `searchAnalytics`), final days only.
//
// There is no Lane A (`vendor` is left out, `isSandbox` is never asked): the figures are Google's
// own measurement of a real site, there is no Search Console sandbox, and the connection is read
// only (nothing can be written into a property). A real property is never seeded.

import type { JsonObject } from "@countersign/core";
import { z } from "zod";
import { decodeJwt } from "../gchat/jwt";
import { GOOGLE_TOKEN_URL } from "../gmail/index";
import { formDecode } from "../http";
import { toBase64 } from "../runtime";
import {
  between,
  hasSeedReference,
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
import { type FakeGscRow, searchAnalytics } from "./fake";
import { GSC_API, GSC_CONNECTOR_ID, GSC_SCOPE } from "./index";
import { addDays, dayOf } from "./records";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const Day = z.iso.date();

/**
 * One row of search figures, as Search Analytics keys it: a day, the query and the page it
 * landed on, with that day's impressions, clicks and average position (1 is the top).
 */
export const SearchRowData = z
  .strictObject({
    day: Day,
    query: z.string().min(1).max(400),
    page: z
      .string()
      .regex(/^https?:\/\//i)
      .max(1800),
    impressions: z.number().int().min(0),
    clicks: z.number().int().min(0),
    position: z.number().min(1).max(9999),
  })
  .refine((r) => r.clicks <= r.impressions, "clicks can't be more than impressions");
export type SearchRowData = z.infer<typeof SearchRowData>;

/** The id a seeded row has in the simulator: the reference makes it unique and findable. */
export const seedRowId = (reference: string) => `mzseed-${reference}`;

// DECISION: the reference goes at the end of the row's query (`kitchen remodel cost MZ-SEED-4f2a-0003`),
// the field a person reads in Search Console's and Bing's query lists and can search. A page's path
// can't carry it: a page's days are many rows, and a reference in the path would make each row its
// own page. So the page-by-day figures (both vendors) are a seeded set's too but show no reference;
// they are found through the query rows.
export function markRow(draft: SeedDraft, reference: string): JsonObject {
  const data = SearchRowData.parse(draft.data);
  return { ...data, query: `${data.query} ${reference}` } as JsonObject;
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

/** Ridgeline's topics: a query and the page it lands on. The first two carry the stories. */
const TOPICS: readonly { query: string; path: string }[] = [
  { query: "kitchen remodel cost", path: "/services/kitchen-remodels" },
  { query: "bathroom remodel contractor", path: "/services/bathroom-remodels" },
  { query: "deck builder near me", path: "/services/decks" },
  { query: "home addition permit", path: "/guides/home-addition-permits" },
  { query: "basement finishing cost", path: "/services/basement-finishing" },
  { query: "custom home builder", path: "/services/custom-homes" },
  { query: "roof replacement estimate", path: "/services/roofing" },
  { query: "{brand}", path: "/" },
  { query: "general contractor reviews", path: "/about" },
  { query: "garage conversion ideas", path: "/guides/garage-conversions" },
  { query: "window replacement cost", path: "/services/windows" },
  { query: "siding repair", path: "/services/siding" },
];

/** The last day Google calls final, as the simulator answers: two days back (Bing leaves two too). */
export const lastSeededDay = (today: string) => addDays(today, -3);

/** What share of impressions click, by position: a made-up curve, not Google's. */
const ctrAt = (position: number) => Math.min(0.35, 0.32 / position ** 1.2);

/**
 * `<connector>.search_month`: `pairs` query and page pairs over the last `days` final days. The
 * first is a query close to page one (position about 13 coming up to about 10.5), the second a page
 * losing ground (position about 4 sliding to about 8.5, clicks halving or worse), the rest steady.
 */
export function searchMonthScenario(connector: string, vendor: string): SeedScenario {
  return {
    name: `${connector}.search_month`,
    title: "A month of search figures",
    description: `${vendor} figures for Ridgeline's site by day: a query close to page one and a page losing ground, among steadier ones.`,
    params: z.object({
      count: z.number().int().min(2).max(TOPICS.length).default(6),
      seed: z.number().int().default(1),
      days: z.number().int().min(7).max(28).default(14),
    }) as unknown as z.ZodType<JsonObject>,
    build(params, ctx) {
      const pairs = Number(params.count);
      const days = Number(params.days);
      const last = lastSeededDay(ctx.today);
      const site = `https://${ctx.business.domain}`;
      const drafts: SeedDraft[] = [];
      for (let p = 0; p < pairs; p++) {
        const topic = TOPICS[p] as (typeof TOPICS)[number];
        const query = topic.query.replace("{brand}", ctx.business.name.toLowerCase());
        const page = `${site}${topic.path}`;
        const rising = p === 0;
        const losing = p === 1;
        // Where its average position starts and ends over the window.
        const from = rising ? 13 : losing ? 4 : between(ctx.random, 2, 30);
        const to = rising ? 10.5 : losing ? 8.5 : from + (ctx.random() - 0.5) * 2;
        const base = losing ? 320 : rising ? 150 : between(ctx.random, 20, 250);
        for (let d = 0; d < days; d++) {
          const t = days > 1 ? d / (days - 1) : 0;
          const position = Math.max(
            1,
            Math.round((from + (to - from) * t + (ctx.random() - 0.5) * 0.6) * 100) / 100,
          );
          const impressions = Math.max(1, Math.round(base * (0.8 + ctx.random() * 0.4)));
          const clicks = Math.min(impressions, Math.round(impressions * ctrAt(position)));
          const data: SearchRowData = {
            day: addDays(last, d - (days - 1)),
            query,
            page,
            impressions,
            clicks,
            position,
          };
          drafts.push({ kind: "search_row", data: data as unknown as JsonObject });
        }
      }
      return drafts;
    },
  };
}

// ── Lane B: the simulated vendor, shared with Bing ───────────────────────────────────────────────

/** One seeded row in a simulated vendor's state. */
export interface SimSearchRow extends FakeGscRow {
  id: string;
}

export const rowsOf = (state: JsonObject): SimSearchRow[] =>
  (state.rows as SimSearchRow[] | undefined) ?? [];

/** Puts the rows in: ids in order. */
export function seedRows(
  state: JsonObject,
  records: readonly SeedRecord[],
): { state: JsonObject; made: SeedMade[] } {
  const rows = [...rowsOf(state)];
  const made: SeedMade[] = [];
  for (const r of records) {
    const data = r.data as unknown as SearchRowData;
    const id = seedRowId(r.reference);
    rows.push({
      id,
      day: data.day,
      query: data.query,
      url: data.page,
      impressions: data.impressions,
      clicks: data.clicks,
      position: data.position,
    });
    made.push({ kind: "search_row", id });
  }
  return { state: { rows } as unknown as JsonObject, made };
}

/** Takes the set's rows out, each only if it is there and still has this set's reference. */
export function removeRows(
  state: JsonObject,
  made: readonly SeedMade[],
): { state: JsonObject; outcomes: SeedOutcome[] } {
  const rows = [...rowsOf(state)];
  const outcomes = made.map((m): SeedOutcome => {
    const i = rows.findIndex((r) => r.id === m.id);
    const row = rows[i];
    if (!row || !m.reference || !hasSeedReference(row, m.reference)) return "left";
    rows.splice(i, 1);
    return "removed";
  });
  return { state: { rows } as unknown as JsonObject, outcomes };
}

/** The simulated token inside some text (`mzsim.<connector>.<tenant>.<connection>.<mac>`). */
export const SIMULATED_TOKEN = /mzsim\.[a-z][a-z0-9_]*\.[0-9a-f-]{36}\.[0-9a-f-]{36}\.[0-9a-f]{32}/;

/** The connection id a simulated token names. */
export const connectionOfToken = (token: string) => token.split(".")[3] ?? "unknown";

// ── Lane B: the simulated Search Console ─────────────────────────────────────────────────────────

/** The property every simulated connection reads: Ridgeline's domain. */
export const SIM_GSC_PROPERTY = "sc-domain:ridgeline.example.com";

// The connector signs its token request with the key in the connection's credentials, so a
// simulated connection needs a private key that parses. A fresh pair is made for each connection
// (never committed); the simulator never checks the signature, and nothing here opens a real account.
interface KeySubtle {
  generateKey(
    algorithm: { name: string; hash: string; modulusLength: number; publicExponent: Uint8Array },
    extractable: boolean,
    usages: string[],
  ): Promise<{ privateKey: { readonly type: string } }>;
  exportKey(format: "pkcs8", key: { readonly type: string }): Promise<ArrayBuffer>;
}

async function newPrivateKeyPem(): Promise<string> {
  const subtle = (globalThis as unknown as { crypto: { subtle: KeySubtle } }).crypto.subtle;
  const { privateKey } = await subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      hash: "SHA-256",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
    },
    true,
    ["sign", "verify"],
  );
  const b64 = toBase64(new Uint8Array(await subtle.exportKey("pkcs8", privateKey)));
  const lines = b64.match(/.{1,64}/g) ?? [];
  return `-----BEGIN PRIVATE KEY-----\n${lines.join("\n")}\n-----END PRIVATE KEY-----\n`;
}

const json = (status: number, body?: unknown): SimulatedAnswer => ({ status, body });

const simulator: Simulator = {
  // DECISION: the token is the service account's `client_email` (the token request's `iss`, which
  // the simulated fetch reads from the signed assertion), and the simulator hands it back as the
  // access token, so every later call carries it in its Authorization header.
  credentials: async (token) => ({
    property: SIM_GSC_PROPERTY,
    serviceAccountKey: JSON.stringify({
      type: "service_account",
      project_id: "mezonas-simulated",
      private_key_id: "simulated-gsc-key",
      private_key: await newPrivateKeyPem(),
      client_email: `${token}@simulated.iam.gserviceaccount.com`,
      token_uri: GOOGLE_TOKEN_URL,
    }),
  }),
  account: (connectionId) => ({
    externalAccountId: `sim-${connectionId}@simulated.iam.gserviceaccount.com`,
    config: { property: SIM_GSC_PROPERTY },
  }),
  initial: () => ({ rows: [] }),

  handle(state: JsonObject, req: SimulatedRequest): SimulatedAnswer {
    if (req.url === GOOGLE_TOKEN_URL && req.method === "POST") {
      const form = formDecode(req.body ?? "");
      const claims = decodeJwt(form.assertion ?? "")?.claims ?? {};
      const token = SIMULATED_TOKEN.exec(String(claims.iss ?? ""))?.[0];
      if (
        form.grant_type !== "urn:ietf:params:oauth:grant-type:jwt-bearer" ||
        !token ||
        claims.scope !== GSC_SCOPE ||
        claims.aud !== GOOGLE_TOKEN_URL
      ) {
        return json(400, { error: "invalid_grant", error_description: "Invalid JWT." });
      }
      return json(200, { access_token: token, expires_in: 3599, token_type: "Bearer" });
    }
    if (req.url.startsWith(`${GSC_API}/`) && req.url.endsWith("/searchAnalytics/query")) {
      if (!SIMULATED_TOKEN.test(req.headers.authorization ?? "")) {
        return json(401, { error: { code: 401, status: "UNAUTHENTICATED" } });
      }
      const rest = req.url.slice(`${GSC_API}/`.length);
      const property = decodeURIComponent(rest.slice(0, rest.indexOf("/searchAnalytics/query")));
      if (property !== SIM_GSC_PROPERTY) {
        return json(403, {
          error: { code: 403, message: "User does not have sufficient permission for site." },
        });
      }
      const body = JSON.parse(req.body ?? "{}") as Parameters<typeof searchAnalytics>[1];
      const rows = searchAnalytics(rowsOf(state), body, addDays(dayOf(req.now), -2));
      // Google leaves `rows` out when there are none.
      return json(200, rows.length ? { rows, responseAggregationType: "byPage" } : {});
    }
    return json(404, { error: { code: 404, message: "Not found" } });
  },

  seed: seedRows,
  remove: removeRows,
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

export const gscSeedDriver: SeedDriver = {
  connector: GSC_CONNECTOR_ID,
  scenarios: [searchMonthScenario(GSC_CONNECTOR_ID, "Search Console")],
  kinds: { search_row: SearchRowData as unknown as z.ZodType<JsonObject> },
  mark: markRow,
  simulator,
  // No `vendor`: see the head of this file.
};
