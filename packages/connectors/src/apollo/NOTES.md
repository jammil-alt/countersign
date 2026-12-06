# Apollo connector (read only): notes

Written 2026-12-05 for the lead research agent (Jammil). Built from Apollo's API reference
(docs.apollo.io, read that day) without an Apollo account: the connector and its fake
(`fake.ts`) follow the reference's shapes. Check every item under "To verify" with a real key
before a client relies on it, and fix the connector and the fake where they differ.

## What the connector does

- `auth: api_key`. The client admin makes a key in Apollo (Settings, Integrations, API) and enters
  it in the portal; it is kept write-only in the client's vault and sent only in the `x-api-key`
  header, never in a URL.
- Not a processor of ours: it is the client's own Apollo account, as HubSpot is the client's own
  CRM. What we send is the agent's search filters and the names it looks up.
- `apollo.people.search`: `POST /api/v1/mixed_people/api_search`, filters as query parameters
  (`person_titles[]`, `person_seniorities[]`, `person_locations[]`, `organization_locations[]`,
  `organization_industries[]`, `organization_num_employees_ranges[]`, `q_organization_job_titles[]`,
  `q_organization_domains_list[]`, `q_keywords`, `page`, `per_page`). 0 credits. Apollo answers
  the first name, the last name hidden, the title and the company's name only.
- `apollo.person.enrich`: `POST /api/v1/people/match` by id, LinkedIn address, or name with the
  company or domain. 1 credit when data is found. Always `reveal_personal_emails=false` and
  `reveal_phone_number=false`: phones cost 8 more credits and answer later by webhook.
- `apollo.company.enrich`: `GET /api/v1/organizations/enrich?domain=`. 1 credit.
- `apollo.company.job_postings`: `GET /api/v1/organizations/{id}/job_postings`. 1 credit a page.
- Sources are `apollo:person:<id>`, `apollo:company:<id>`, `apollo:job:<id>`.
- Errors in plain words: no key, 401 (key refused), 403 (key or plan may not call it), 422
  (filters refused), 429 (rate limit or out of credits).

## To verify

- That the free plan, with a work email, reaches all four endpoints, and whether it offers a master
  key.
- That `mixed_people/api_search` takes its filters as query parameters on a POST (as the reference
  declares them), and its answer: `total_entries`, `people[].last_name_obfuscated`,
  `has_direct_phone` ("Yes" or "Maybe: ...").
- `people/match`'s `match_confidence`: at the top level or on `person`; the connector reads both.
- `organizations/enrich`'s answer for an unknown domain (we expect `{}` with 200).
- What a 429 for "out of credits" looks like, as against the rate limit.
- `annual_revenue` as a whole number of US dollars.
- Apollo's terms on keeping what enrichment returns, before anything is stored beyond a run.
