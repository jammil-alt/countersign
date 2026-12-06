// Test data for Bing Webmaster Tools (docs/test-data-plan.md S7): the same search rows as Google's
// (../gsc/seed.ts: a day, a query, a page, figures), put in a simulated Bing.
//
// Lane B answers `GetQueryStats` (by day and query) and `GetPageStats` (by day and page) from the
// rows, through the fake's own grouping (./fake.ts `bingStats`), with Bing's dates and its
// `{ d: [...] }` envelope; the connector's sync leaves the last two days out, as it does for real.
//
// There is no Lane A (`vendor` is left out, `isSandbox` is never asked): Bing Webmaster has no
// sandbox, its API key is a person's and reads only, and nothing can be written into a site's
// figures. A real site is never seeded.

import type { JsonObject } from "@countersign/core";
import type { z } from "zod";
import {
  markRow,
  removeRows,
  rowsOf,
  SearchRowData,
  searchMonthScenario,
  seedRows,
} from "../gsc/seed";
import { formDecode, parseUrl } from "../http";
import type { SeedDriver, SimulatedAnswer, SimulatedRequest, Simulator } from "../seed";
import { bingStats, type FakeBingRow } from "./fake";
import { BING_API, BING_WEBMASTER_CONNECTOR_ID } from "./index";

/** The site every simulated connection reads: Ridgeline's. */
export const SIM_BING_SITE = "https://ridgeline.example.com/";

const json = (status: number, body: unknown): SimulatedAnswer => ({ status, body });

const simulator: Simulator = {
  // The token is the API key, which the connector puts in every URL's query string.
  credentials: (token) => ({ siteUrl: SIM_BING_SITE, apiKey: token }),
  account: (connectionId) => ({
    externalAccountId: `sim-${connectionId}@simulated.mezonas.example`,
    config: { siteUrl: SIM_BING_SITE },
  }),
  initial: () => ({ rows: [] }),

  handle(state: JsonObject, req: SimulatedRequest): SimulatedAnswer {
    const u = parseUrl(req.url);
    if (req.method !== "GET" || !u || !req.url.startsWith(`${BING_API}/`)) return json(404, {});
    const method = u.pathname.slice(u.pathname.lastIndexOf("/") + 1);
    const q = formDecode(req.url.slice(req.url.indexOf("?") + 1));
    if (method !== "GetQueryStats" && method !== "GetPageStats") return json(404, {});
    if (!q.apikey) return json(401, { ErrorCode: 3, Message: "InvalidApiKey" });
    // UNCHECKED: Bing's answer for a site the key's user can't see; an error object, no `d`.
    if (q.siteUrl !== SIM_BING_SITE) return json(200, { ErrorCode: 14, Message: "NotAuthorized" });
    return json(200, { d: bingStats(rowsOf(state) as FakeBingRow[], method) });
  },

  seed: seedRows,
  remove: removeRows,
};

export const bingWebmasterSeedDriver: SeedDriver = {
  connector: BING_WEBMASTER_CONNECTOR_ID,
  scenarios: [searchMonthScenario(BING_WEBMASTER_CONNECTOR_ID, "Bing Webmaster")],
  kinds: { search_row: SearchRowData as unknown as z.ZodType<JsonObject> },
  mark: markRow,
  simulator,
};
