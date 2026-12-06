// A fake Apollo for tests and the simulated connection (./seed.ts): people, companies and job
// postings in Apollo's own JSON, answering the four calls the connector makes in the shapes
// Apollo's API reference shows (UNCHECKED against a live account: ./NOTES.md). Search filters are
// matched loosely (words contained, case ignored), as Apollo's "similar titles" do.

import type { FetchLike, HttpRequestInit, HttpResponseLike } from "../http";
import { parseUrl } from "../http";
import { utf8 } from "../runtime";
import { APOLLO_API } from "./index";

export interface FakeApolloCompany {
  id: string;
  name: string;
  primary_domain: string;
  website_url?: string;
  linkedin_url?: string;
  industry?: string;
  estimated_num_employees?: number;
  annual_revenue?: number;
  city?: string;
  state?: string;
  country?: string;
  founded_year?: number;
  short_description?: string;
  keywords?: string[];
  technology_names?: string[];
}

export interface FakeApolloPerson {
  id: string;
  first_name: string;
  last_name: string;
  title: string;
  seniority?: string;
  headline?: string;
  linkedin_url?: string;
  email?: string;
  email_status?: string;
  city?: string;
  state?: string;
  country?: string;
  organization_id: string;
  employment_history?: {
    organization_name: string;
    title: string;
    start_date?: string;
    end_date?: string | null;
    current: boolean;
  }[];
}

export interface FakeApolloJob {
  id: string;
  organization_id: string;
  title: string;
  url?: string;
  city?: string | null;
  state?: string | null;
  country?: string;
  posted_at?: string;
  last_seen_at?: string;
}

export interface FakeApolloState {
  people: FakeApolloPerson[];
  companies: FakeApolloCompany[];
  jobs: FakeApolloJob[];
  /** Credits spent, as Apollo would charge them (1 per enrichment found, 1 per job page). */
  credits: number;
}

export const emptyApollo = (): FakeApolloState => ({
  people: [],
  companies: [],
  jobs: [],
  credits: 0,
});

const has = (hay: string | undefined, needle: string) =>
  (hay ?? "").toLowerCase().includes(needle.trim().toLowerCase());
const anyOf = (list: string[] | undefined, test: (v: string) => boolean) =>
  !list || list.length === 0 || list.some(test);

/** Apollo's query string: `key[]` repeated for arrays. */
function readQuery(url: string): {
  path: string;
  one: Record<string, string>;
  many: Record<string, string[]>;
} {
  const u = parseUrl(url);
  const path = u ? u.pathname.replace(/^\/api\/v1/, "") : "";
  const at = url.indexOf("?");
  const one: Record<string, string> = {};
  const many: Record<string, string[]> = {};
  if (at >= 0) {
    for (const pair of url.slice(at + 1).split("&")) {
      if (!pair) continue;
      const [k, v = ""] = pair.split("=");
      const key = decodeURIComponent((k ?? "").replace(/\+/g, " "));
      const value = decodeURIComponent(v.replace(/\+/g, " "));
      if (key.endsWith("[]")) {
        const name = key.slice(0, -2);
        many[name] = [...(many[name] ?? []), value];
      } else one[key] = value;
    }
  }
  return { path, one, many };
}

const companyOf = (s: FakeApolloState, id: string) => s.companies.find((c) => c.id === id);

function inRange(n: number | undefined, ranges: string[] | undefined): boolean {
  if (!ranges || ranges.length === 0) return true;
  if (n === undefined) return false;
  return ranges.some((r) => {
    const [lo, hi] = r.split(",").map(Number);
    return lo !== undefined && hi !== undefined && n >= lo && n <= hi;
  });
}

function placeOf(x: { city?: string | null; state?: string | null; country?: string | null }) {
  return [x.city, x.state, x.country].filter(Boolean).join(", ");
}

export interface FakeApolloAnswer {
  status: number;
  body: unknown;
  /** Set when the call spent credits. */
  state?: FakeApolloState;
}

/** Apollo's answer to one call, from the state. */
export function apolloAnswer(
  state: FakeApolloState,
  req: { url: string; method: string; headers: Record<string, string> },
): FakeApolloAnswer {
  if (!req.url.startsWith(`${APOLLO_API}/`)) return { status: 404, body: {} };
  if (!req.headers["x-api-key"]) {
    return { status: 401, body: { error: "Invalid access credentials." } };
  }
  const { path, one, many } = readQuery(req.url);

  if (req.method === "POST" && path === "/mixed_people/api_search") {
    const hits = state.people.filter((p) => {
      const c = companyOf(state, p.organization_id);
      const jobs = state.jobs.filter((j) => j.organization_id === p.organization_id);
      return (
        anyOf(many.person_titles, (t) => has(p.title, t)) &&
        anyOf(many.person_seniorities, (s) => p.seniority === s) &&
        anyOf(many.person_locations, (l) => has(placeOf(p), l)) &&
        anyOf(many.organization_locations, (l) => has(c ? placeOf(c) : "", l)) &&
        anyOf(
          many.organization_industries,
          (i) => (c?.industry ?? "").toLowerCase() === i.toLowerCase(),
        ) &&
        inRange(c?.estimated_num_employees, many.organization_num_employees_ranges) &&
        anyOf(many.q_organization_job_titles, (t) => jobs.some((j) => has(j.title, t))) &&
        anyOf(many.q_organization_domains_list, (d) => c?.primary_domain === d) &&
        (!one.q_keywords ||
          has(`${p.first_name} ${p.last_name} ${p.title} ${c?.name ?? ""}`, one.q_keywords))
      );
    });
    const page = Number(one.page ?? 1);
    const per = Number(one.per_page ?? 10);
    return {
      status: 200,
      body: {
        total_entries: hits.length,
        people: hits.slice((page - 1) * per, page * per).map((p) => {
          const c = companyOf(state, p.organization_id);
          return {
            id: p.id,
            first_name: p.first_name,
            last_name_obfuscated: `${p.last_name.slice(0, 2)}***${p.last_name.slice(-1)}`,
            title: p.title,
            last_refreshed_at: "2026-11-30T00:00:00.000+00:00",
            has_email: Boolean(p.email),
            has_city: Boolean(p.city),
            has_state: Boolean(p.state),
            has_country: Boolean(p.country),
            has_direct_phone: "Maybe: please request direct dial via people/bulk_match",
            organization: {
              name: c?.name ?? null,
              has_industry: Boolean(c?.industry),
              has_employee_count: c?.estimated_num_employees !== undefined,
            },
          };
        }),
      },
    };
  }

  if (req.method === "POST" && path === "/people/match") {
    const p = state.people.find((x) => {
      if (one.id) return x.id === one.id;
      if (one.linkedin_url) return x.linkedin_url === one.linkedin_url;
      const c = companyOf(state, x.organization_id);
      return (
        x.first_name.toLowerCase() === (one.first_name ?? "").toLowerCase() &&
        x.last_name.toLowerCase() === (one.last_name ?? "").toLowerCase() &&
        (c?.primary_domain === one.domain ||
          (one.organization_name !== undefined && has(c?.name, one.organization_name)))
      );
    });
    if (!p) return { status: 200, body: { person: null } };
    const c = companyOf(state, p.organization_id);
    return {
      status: 200,
      state: { ...state, credits: state.credits + 1 },
      body: {
        person: {
          ...p,
          name: `${p.first_name} ${p.last_name}`,
          // Never revealed: the connector asks for neither.
          personal_emails: one.reveal_personal_emails === "true" ? ["private@example.com"] : [],
          organization: c ?? null,
          match_confidence: "high",
        },
      },
    };
  }

  if (req.method === "GET" && path === "/organizations/enrich") {
    const c = state.companies.find((x) => x.primary_domain === one.domain);
    if (!c) return { status: 200, body: {} };
    return {
      status: 200,
      state: { ...state, credits: state.credits + 1 },
      body: { organization: c },
    };
  }

  const jobs = /^\/organizations\/([A-Za-z0-9]+)\/job_postings$/.exec(path);
  if (req.method === "GET" && jobs) {
    const page = Number(one.page ?? 1);
    const per = Number(one.per_page ?? 10);
    const list = state.jobs
      .filter((j) => j.organization_id === jobs[1])
      .slice((page - 1) * per, page * per)
      .map(({ organization_id: _o, ...j }) => j);
    return {
      status: 200,
      state: { ...state, credits: state.credits + 1 },
      body: { organization_job_postings: list },
    };
  }

  return { status: 404, body: { error: "Not found" } };
}

function response(status: number, body: unknown): HttpResponseLike {
  const text = JSON.stringify(body);
  return {
    status,
    ok: status >= 200 && status < 300,
    headers: { get: (n) => (n.toLowerCase() === "content-type" ? "application/json" : null) },
    text: async () => text,
    arrayBuffer: async () => utf8(text).slice().buffer as ArrayBuffer,
  };
}

/** A fake Apollo as a fetch, with its state open to a test, and the calls it saw. */
export function fakeApollo(initial: Partial<FakeApolloState> = {}): {
  fetch: FetchLike;
  state: FakeApolloState;
  calls: { url: string; method: string; headers: Record<string, string> }[];
} {
  const out = {
    state: { ...emptyApollo(), ...initial },
    calls: [] as { url: string; method: string; headers: Record<string, string> }[],
    fetch: (async (url: string, init?: HttpRequestInit) => {
      const headers = Object.fromEntries(
        Object.entries(init?.headers ?? {}).map(([k, v]) => [k.toLowerCase(), String(v)]),
      );
      const req = { url, method: (init?.method ?? "GET").toUpperCase(), headers };
      out.calls.push(req);
      const a = apolloAnswer(out.state, req);
      if (a.state) out.state = a.state;
      return response(a.status, a.body);
    }) as FetchLike,
  };
  return out;
}
