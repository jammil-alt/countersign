// Test data for HubSpot (docs/test-data-plan.md S5): contacts, companies and deals as HubSpot's CRM
// v3 JSON has them (`{properties: {...}}`), put in Lane B only.
//
// Lane B is the connector's own fake HubSpot (./fake.ts) as the simulated vendor: records are
// created through its `POST /crm/v3/objects/<type>`, so the connector's search and get tools read
// them back as HubSpot would. There is no Lane A: see the note on the driver.

import { dec, type JsonObject } from "@countersign/core";
import { z } from "zod";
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
import { FAKE_HUBSPOT, type FakeHubspotState, fakeHubspot } from "./fake";
import { HUBSPOT_API, HUBSPOT_CONNECTOR_ID, type HubspotCredentials } from "./index";

// ── Records ──────────────────────────────────────────────────────────────────────────────────────

const Text = z.string().min(1).max(500);

/** A contact's properties, in HubSpot's internal names (every value is text in HubSpot). */
export const HubspotContactData = z.strictObject({
  properties: z.strictObject({
    firstname: Text,
    lastname: Text,
    email: z.email().max(200),
    phone: Text.optional(),
    company: Text.optional(),
    jobtitle: Text.optional(),
    lifecyclestage: Text.optional(),
  }),
});

export const HubspotCompanyData = z.strictObject({
  properties: z.strictObject({
    name: Text,
    domain: Text.optional(),
    phone: Text.optional(),
    city: Text.optional(),
    state: Text.optional(),
    country: Text.optional(),
    industry: Text.optional(),
    description: z.string().max(5000).optional(),
  }),
});

export const HubspotDealData = z.strictObject({
  properties: z.strictObject({
    dealname: Text,
    /** Text, as HubSpot keeps it: a decimal, never a float. */
    amount: z.string().regex(/^\d{1,12}(\.\d{1,2})?$/),
    dealstage: Text,
    pipeline: Text.default("default"),
    closedate: z.iso.datetime({ offset: true }).optional(),
    description: z.string().max(5000).optional(),
  }),
});

type Kind = "contact" | "company" | "deal";
const OBJECT_TYPE: Record<Kind, string> = {
  contact: "contacts",
  company: "companies",
  deal: "deals",
};
const typeOf = (kind: string): string => {
  const t = OBJECT_TYPE[kind as Kind];
  if (!t) throw new Error(`HubSpot test data has no kind ${kind}`);
  return t;
};

// DECISION: the reference goes at the end of the property HubSpot shows as the record's name and
// searches by default (a contact's last name, a company's name, a deal's name), so it appears in
// every list and search and in what the connector's tools return. A person typing a name in
// HubSpot's search finds it, and the clean part of the name stays first.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const nameField = { contact: "lastname", company: "name", deal: "dealname" }[draft.kind as Kind];
  const schema = {
    contact: HubspotContactData,
    company: HubspotCompanyData,
    deal: HubspotDealData,
  }[draft.kind as Kind];
  if (!nameField || !schema) throw new Error(`HubSpot test data has no kind ${draft.kind}`);
  const { properties } = schema.parse(draft.data);
  const named = properties as Record<string, string | undefined>;
  // HubSpot keeps one contact per email: a `+` tag with the reference keeps each set's apart.
  const email = named.email?.includes("@")
    ? { email: named.email.replace("@", `+${reference.toLowerCase()}@`) }
    : {};
  return {
    properties: { ...properties, [nameField]: `${named[nameField]} ${reference}`, ...email },
  } as JsonObject;
}

// ── Scenarios ────────────────────────────────────────────────────────────────────────────────────

const FIRST = [
  "Alex",
  "Blair",
  "Casey",
  "Dana",
  "Eli",
  "Frankie",
  "Gray",
  "Harper",
  "Jules",
  "Kai",
];
const LAST = ["Ames", "Brandt", "Cole", "Diaz", "Ellis", "Fong", "Grant", "Hale", "Ito", "Joyce"];
const TITLES = ["Owner", "Project manager", "Purchasing", "Office manager", "Superintendent"];
const PLACES = [
  { city: "Portland", state: "OR" },
  { city: "Salem", state: "OR" },
  { city: "Vancouver", state: "WA" },
  { city: "Boise", state: "ID" },
];
const EXTRA_COMPANIES = [
  "Fir Street Developers",
  "Harbor Point Properties",
  "Maple Ridge Homes",
  "Stone Creek Partners",
  "Northgate Remodeling",
];
const PROJECTS = [
  "kitchen remodel",
  "new build framing",
  "deck and railing",
  "tenant improvement",
  "roof replacement",
  "foundation repair",
];
const STAGES = [
  "appointmentscheduled",
  "qualifiedtobuy",
  "presentationscheduled",
  "decisionmakerboughtin",
  "contractsent",
  "closedwon",
  "closedlost",
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 30);

const dayAfter = (today: string, days: number): string =>
  new Date(Date.parse(`${today}T12:00:00Z`) + days * 86_400_000).toISOString();

const phone = (random: () => number) =>
  `+1 503 555 ${String(between(random, 0, 9999)).padStart(4, "0")}`;

const customersAndContacts: SeedScenario = {
  name: "hubspot.customers_contacts",
  title: "Customers and their contacts",
  description:
    "Companies (Ridgeline's customers first, then others), each with its contacts: a buyer, a project manager, and so on, with their emails at the company's domain.",
  params: z.object({
    count: z.number().int().min(1).max(50).default(5),
    seed: z.number().int().default(1),
    contactsPerCompany: z.number().int().min(1).max(5).default(2),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const names = [...ctx.business.customers.map((c) => c.name), ...EXTRA_COMPANIES];
    const emails = new Set<string>();
    const drafts: SeedDraft[] = [];
    for (let i = 0; i < Number(params.count); i++) {
      const name = names[i] ?? `${pick(ctx.random, LAST)} Builders ${i + 1}`;
      const domain = `${slug(name)}.example`;
      const place = pick(ctx.random, PLACES);
      drafts.push({
        kind: "company",
        data: {
          properties: {
            name,
            domain,
            phone: phone(ctx.random),
            city: place.city,
            state: place.state,
            country: "United States",
            industry: "CONSTRUCTION",
          },
        },
      });
      for (let k = 0; k < Number(params.contactsPerCompany); k++) {
        const first = pick(ctx.random, FIRST);
        const last = pick(ctx.random, LAST);
        let email = `${first}.${last}@${domain}`.toLowerCase();
        for (let n = 2; emails.has(email); n++) {
          email = `${first}.${last}${n}@${domain}`.toLowerCase();
        }
        emails.add(email);
        drafts.push({
          kind: "contact",
          data: {
            properties: {
              firstname: first,
              lastname: last,
              email,
              phone: phone(ctx.random),
              company: name,
              jobtitle: pick(ctx.random, TITLES),
              lifecyclestage: k === 0 ? "customer" : "lead",
            },
          },
        });
      }
    }
    return drafts;
  },
};

const dealsPipeline: SeedScenario = {
  name: "hubspot.deals_pipeline",
  title: "A pipeline of deals",
  description:
    "Deals for Ridgeline's customers across the default pipeline's stages, with amounts as text and close dates in the coming weeks (past for won and lost).",
  params: z.object({
    count: z.number().int().min(1).max(100).default(10),
    seed: z.number().int().default(1),
    days: z.number().int().min(7).max(180).default(60),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    return Array.from({ length: Number(params.count) }, (_, i): SeedDraft => {
      const customer = pick(ctx.random, ctx.business.customers);
      // Cycle the stages, so every one appears once there are enough deals.
      const stage = STAGES[i % STAGES.length] ?? "appointmentscheduled";
      const closed = stage === "closedwon" || stage === "closedlost";
      const offset = between(ctx.random, 1, Number(params.days));
      return {
        kind: "deal",
        data: {
          properties: {
            dealname: `${customer.name} ${pick(ctx.random, PROJECTS)}`,
            amount: dec(String(between(ctx.random, 2, 180) * 500)).toFixed(2),
            dealstage: stage,
            pipeline: "default",
            closedate: dayAfter(ctx.today, closed ? -offset : offset),
          },
        },
      };
    });
  },
};

// ── Lane B: the simulated HubSpot ────────────────────────────────────────────────────────────────

const FOREVER = "2099-01-01T00:00:00.000Z";
const SEEDING_TOKEN = "mzsim.seed";

function loaded(state: JsonObject) {
  const hubspot = fakeHubspot({ simulated: true });
  hubspot.restore(state as unknown as FakeHubspotState);
  return hubspot;
}

const simulator: Simulator = {
  credentials: (token) => {
    const creds: HubspotCredentials = {
      accessToken: token,
      refreshToken: token,
      expiresAt: FOREVER,
      tokenType: "bearer",
      hubId: FAKE_HUBSPOT.hubId,
    };
    return creds as unknown as JsonObject;
  },
  account: () => ({
    externalAccountId: String(FAKE_HUBSPOT.hubId),
    // What a sign-in leaves on the connection (hubspot/index.ts `handleCallback`).
    config: { hubDomain: "ridgeline-simulated.hubspot.com" },
  }),
  // A new HubSpot account starts empty: only what a scenario puts in is there.
  initial: () => ({ nextId: 9000, objects: [] }),

  async handle(state: JsonObject, req: SimulatedRequest): Promise<SimulatedAnswer> {
    const hubspot = loaded(state);
    hubspot.setNow(req.now);
    const before = JSON.stringify(hubspot.snapshot());
    const res = await hubspot.fetch(req.url, {
      method: req.method,
      headers: req.headers,
      ...(req.body !== undefined ? { body: req.body } : {}),
    });
    const text = await res.text();
    const after = hubspot.snapshot();
    return {
      status: res.status,
      body: text ? (JSON.parse(text) as unknown) : undefined,
      ...(JSON.stringify(after) !== before ? { state: after as unknown as JsonObject } : {}),
    };
  },

  async seed(state, records: readonly SeedRecord[]) {
    const hubspot = loaded(state);
    const made: SeedMade[] = [];
    for (const r of records) {
      const res = await hubspot.fetch(`${HUBSPOT_API}/crm/v3/objects/${typeOf(r.kind)}`, {
        method: "POST",
        headers: { authorization: `Bearer ${SEEDING_TOKEN}`, "content-type": "application/json" },
        body: JSON.stringify({ properties: (r.data as { properties: JsonObject }).properties }),
      });
      const body = JSON.parse(await res.text()) as { id?: string; message?: string };
      if (!res.ok || !body.id) {
        throw new Error(
          `the simulated HubSpot refused ${r.reference}: ${body.message ?? res.status}`,
        );
      }
      made.push({ kind: r.kind, id: body.id });
    }
    return { state: hubspot.snapshot() as unknown as JsonObject, made };
  },

  remove(state, made) {
    const hubspot = loaded(state);
    const snap = hubspot.snapshot();
    // Only a record in the set's ledger that still carries its reference is ours to take out; one
    // already gone counts as removed, one without the reference is left.
    const outcomes = made.map((m): SeedOutcome => {
      const at = snap.objects.findIndex((o) => o.type === typeOf(m.kind) && o.id === m.id);
      const row = snap.objects[at];
      if (!row) return "removed";
      if (!m.reference || !hasSeedReference(row.properties, m.reference)) return "left";
      snap.objects.splice(at, 1);
      return "removed";
    });
    // The connector can't delete, but the simulator is ours: a set's records are really removed.
    hubspot.restore(snap);
    return { state: hubspot.snapshot() as unknown as JsonObject, outcomes };
  },
};

// ── The driver ───────────────────────────────────────────────────────────────────────────────────

// DECISION: no `vendor` (Lane A). HubSpot's developer test accounts are real accounts the owner
// opens (docs/test-data-plan.md S0), and nothing on a connection says an account is one: the
// connector records only the hub id and domain (a test account's domain looks like any other),
// and we know of no endpoint it calls that names the portal's type (NOTES.md). Until one is
// proven, HubSpot is simulated only, so a seeded record can never reach a client's real CRM.
export const hubspotSeedDriver: SeedDriver = {
  connector: HUBSPOT_CONNECTOR_ID,
  scenarios: [customersAndContacts, dealsPipeline],
  kinds: {
    contact: HubspotContactData as unknown as z.ZodType<JsonObject>,
    company: HubspotCompanyData as unknown as z.ZodType<JsonObject>,
    deal: HubspotDealData as unknown as z.ZodType<JsonObject>,
  },
  mark,
  simulator,
};
