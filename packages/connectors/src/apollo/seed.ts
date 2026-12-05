// Test data for Apollo (docs/test-data-plan.md): companies, their executives and staff, and their
// open job postings, as Apollo's JSON has them, in Lane B only (the fake Apollo, ./fake.ts).
//
// The scenario is the lead research agent's: companies of several sizes and places, each with an
// executive, some with an executive assistant or office manager on staff and some hiring one, so
// a search finds executives and the research can tell which have admin support.
//
// DECISION: no Lane A. Apollo has no sandbox; its data is Apollo's own, and nothing can be put in.

import type { JsonObject } from "@countersign/core";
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
import {
  apolloAnswer,
  emptyApollo,
  type FakeApolloCompany,
  type FakeApolloJob,
  type FakeApolloPerson,
  type FakeApolloState,
} from "./fake";
import { APOLLO_CONNECTOR_ID } from "./index";

const Text = z.string().min(1).max(500);
const Id = z.string().regex(/^[a-f0-9]{24}$/);

export const ApolloCompanyData = z.strictObject({
  id: Id,
  name: Text,
  primary_domain: Text,
  website_url: Text.optional(),
  industry: Text.optional(),
  estimated_num_employees: z.number().int().min(1).optional(),
  city: Text.optional(),
  state: Text.optional(),
  country: Text.optional(),
  founded_year: z.number().int().optional(),
  short_description: z.string().max(2000).optional(),
});

export const ApolloPersonData = z.strictObject({
  id: Id,
  organization_id: Id,
  first_name: Text,
  last_name: Text,
  title: Text,
  seniority: Text.optional(),
  email: z.email().optional(),
  email_status: Text.optional(),
  city: Text.optional(),
  state: Text.optional(),
  country: Text.optional(),
});

export const ApolloJobData = z.strictObject({
  id: Id,
  organization_id: Id,
  title: Text,
  url: Text.optional(),
  city: Text.optional(),
  state: Text.optional(),
  country: Text.optional(),
  posted_at: Text.optional(),
});

type Kind = "company" | "person" | "job";
const SCHEMA: Record<Kind, z.ZodType<JsonObject>> = {
  company: ApolloCompanyData as unknown as z.ZodType<JsonObject>,
  person: ApolloPersonData as unknown as z.ZodType<JsonObject>,
  job: ApolloJobData as unknown as z.ZodType<JsonObject>,
};
const NAME_FIELD: Record<Kind, string> = { company: "name", person: "last_name", job: "title" };

// DECISION: the reference goes at the end of what Apollo shows as the record's name (a company's
// name, a person's last name, a posting's title), so it shows in every answer the tools give.
function mark(draft: SeedDraft, reference: string): JsonObject {
  const kind = draft.kind as Kind;
  const schema = SCHEMA[kind];
  if (!schema) throw new Error(`Apollo test data has no kind ${draft.kind}`);
  const data = schema.parse(draft.data) as Record<string, unknown>;
  const field = NAME_FIELD[kind];
  return { ...data, [field]: `${String(data[field])} ${reference}` } as JsonObject;
}

// ── The scenario ─────────────────────────────────────────────────────────────────────────────────

const COMPANIES = [
  { name: "Harbor Point Properties", industry: "real estate" },
  { name: "Stone Creek Partners", industry: "financial services" },
  { name: "Maple Ridge Homes", industry: "construction" },
  { name: "Fir Street Legal", industry: "law practice" },
  { name: "Northgate Dental Group", industry: "medical practice" },
  { name: "Cascade Freight", industry: "logistics & supply chain" },
  { name: "Bluewater Insurance Agency", industry: "insurance" },
  { name: "Summit Wealth Advisors", industry: "financial services" },
];
const PLACES = [
  { city: "Dallas", state: "Texas" },
  { city: "Austin", state: "Texas" },
  { city: "Portland", state: "Oregon" },
  { city: "Denver", state: "Colorado" },
];
const EXECS = [
  { title: "Chief Executive Officer", seniority: "c_suite" },
  { title: "Founder and President", seniority: "founder" },
  { title: "Owner", seniority: "owner" },
  { title: "Managing Partner", seniority: "partner" },
  { title: "Chief Operating Officer", seniority: "c_suite" },
];
const ADMIN_TITLES = [
  "Executive Assistant to the CEO",
  "Office Manager",
  "Administrative Assistant",
];
const FIRST = [
  "Alex",
  "Blair",
  "Casey",
  "Dana",
  "Eli",
  "Harper",
  "Jules",
  "Morgan",
  "Reese",
  "Taylor",
];
const LAST = ["Ames", "Brandt", "Cole", "Diaz", "Ellis", "Fong", "Grant", "Hale", "Ito", "Joyce"];
const SIZES = [8, 25, 60, 140, 320];

const hex24 = (random: () => number) =>
  Array.from({ length: 24 }, () => "0123456789abcdef"[Math.floor(random() * 16)]).join("");
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 30);

const executives: SeedScenario = {
  name: "apollo.executives",
  title: "Executives, some with admin support",
  description:
    "Companies of several sizes and places, each with an executive; about a third have an executive assistant or office manager on staff, and about a third are hiring one.",
  params: z.object({
    count: z.number().int().min(1).max(40).default(8),
    seed: z.number().int().default(1),
  }) as unknown as z.ZodType<JsonObject>,
  build(params, ctx) {
    const drafts: SeedDraft[] = [];
    for (let i = 0; i < Number(params.count); i++) {
      const base = COMPANIES[i % COMPANIES.length] ?? pick(ctx.random, COMPANIES);
      const name = i < COMPANIES.length ? base.name : `${base.name} ${i + 1}`;
      const domain = `${slug(name)}.example`;
      const place = pick(ctx.random, PLACES);
      const companyId = hex24(ctx.random);
      drafts.push({
        kind: "company",
        data: {
          id: companyId,
          name,
          primary_domain: domain,
          website_url: `https://www.${domain}`,
          industry: base.industry,
          estimated_num_employees: pick(ctx.random, SIZES),
          city: place.city,
          state: place.state,
          country: "United States",
          founded_year: between(ctx.random, 1985, 2020),
        },
      });
      const exec = pick(ctx.random, EXECS);
      const first = pick(ctx.random, FIRST);
      const last = pick(ctx.random, LAST);
      drafts.push({
        kind: "person",
        data: {
          id: hex24(ctx.random),
          organization_id: companyId,
          first_name: first,
          last_name: last,
          title: exec.title,
          seniority: exec.seniority,
          email: `${first}.${last}@${domain}`.toLowerCase(),
          email_status: "verified",
          ...place,
          country: "United States",
        },
      });
      // A third with an assistant on staff, a third hiring one, a third with neither.
      const admin = i % 3;
      if (admin === 0) {
        const a = { first: pick(ctx.random, FIRST), last: pick(ctx.random, LAST) };
        drafts.push({
          kind: "person",
          data: {
            id: hex24(ctx.random),
            organization_id: companyId,
            first_name: a.first,
            last_name: a.last,
            title: pick(ctx.random, ADMIN_TITLES),
            seniority: "entry",
            ...place,
            country: "United States",
          },
        });
      } else if (admin === 1) {
        drafts.push({
          kind: "job",
          data: {
            id: hex24(ctx.random),
            organization_id: companyId,
            title: pick(ctx.random, ADMIN_TITLES),
            url: `https://www.${domain}/careers`,
            ...place,
            country: "United States",
            posted_at: `${ctx.today}T00:00:00.000+00:00`,
          },
        });
      }
    }
    return drafts;
  },
};

// ── Lane B: the simulated Apollo ─────────────────────────────────────────────────────────────────

const asState = (s: JsonObject): FakeApolloState => ({
  ...emptyApollo(),
  ...(s as Partial<FakeApolloState>),
});

const LIST: Record<Kind, "companies" | "people" | "jobs"> = {
  company: "companies",
  person: "people",
  job: "jobs",
};

const simulator: Simulator = {
  credentials: (token) => ({ apiKey: token }),
  account: (connectionId) => ({
    externalAccountId: `sim-${connectionId}@simulated.mezonas.example`,
    config: {},
  }),
  initial: () => emptyApollo() as unknown as JsonObject,

  // Every Apollo tool reads, so the simulator answers without saving: saving the credit count
  // made parallel reads (a For each at 10) race on the stored state and answer 409, which real
  // Apollo never does. The in-memory fake still counts credits for the tests.
  handle(state: JsonObject, req: SimulatedRequest): SimulatedAnswer {
    const a = apolloAnswer(asState(state), req);
    return { status: a.status, body: a.body };
  },

  seed(state, records: readonly SeedRecord[]) {
    const s = asState(state);
    const made: SeedMade[] = [];
    for (const r of records) {
      const kind = r.kind as Kind;
      const list = LIST[kind];
      if (!list) throw new Error(`Apollo test data has no kind ${r.kind}`);
      const row = r.data as unknown as { id: string };
      if (kind === "company") s.companies.push(row as unknown as FakeApolloCompany);
      else if (kind === "person") s.people.push(row as unknown as FakeApolloPerson);
      else s.jobs.push(row as unknown as FakeApolloJob);
      made.push({ kind, id: row.id });
    }
    return { state: s as unknown as JsonObject, made };
  },

  remove(state, made) {
    const s = asState(state);
    const outcomes = made.map((m): SeedOutcome => {
      const list = s[LIST[m.kind as Kind]] as { id: string }[] | undefined;
      if (!list) return "left";
      const at = list.findIndex((x) => x.id === m.id);
      const row = list[at];
      if (!row) return "removed";
      if (!m.reference || !hasSeedReference(row, m.reference)) return "left";
      list.splice(at, 1);
      return "removed";
    });
    return { state: s as unknown as JsonObject, outcomes };
  },
};

export const apolloSeedDriver: SeedDriver = {
  connector: APOLLO_CONNECTOR_ID,
  scenarios: [executives],
  kinds: SCHEMA,
  mark,
  simulator,
};
